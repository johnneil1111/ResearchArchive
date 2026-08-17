import { useState } from 'react'
import { supabase, BUCKET } from '../lib/supabase'
import { generateThumbnail, estimateImageQuality } from '../lib/fileTools'

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)) }

/**
 * Creates a signed URL and, unlike the shared getSignedUrl() helper, surfaces
 * the actual Supabase error (rate limit, missing object, expired session,
 * etc.) instead of a generic failure — essential for diagnosing a run where
 * many items fail at once.
 */
async function createSignedUrlWithReason(path, expiresIn = 3600) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn)
  if (error) throw new Error(error.message || 'signed URL request failed')
  return data.signedUrl
}

/**
 * One-off migration: finds existing image items missing a real thumbnail
 * and/or a quality estimate, downloads each once, and fills in whichever
 * is missing (so an item that already has a thumbnail but no quality
 * rating — or vice versa — only costs one download, not two).
 *
 * Retries each item up to twice with a short backoff before giving up, and
 * pauses briefly between items — this avoids a single rate-limit blip
 * cascading into hundreds of consecutive failures. Safe to stop partway or
 * re-run later — anything already migrated is skipped.
 */
export default function ThumbnailBackfillModal({ ownerId, onClose }) {
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const [failed, setFailed] = useState([])
  const [finished, setFinished] = useState(false)
  const [recheckQuality, setRecheckQuality] = useState(false)

  async function processOneItem(item) {
    let lastErr
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        if (attempt > 0) await sleep(attempt * 1500) // back off before retrying
        const url = await createSignedUrlWithReason(item.file_path)
        const resp = await fetch(url)
        if (!resp.ok) throw new Error(`download failed (${resp.status})`)
        const blob = await resp.blob()
        const file = new File([blob], 'original.jpg', { type: blob.type })

        const updates = {}

        if (item.needsThumb) {
          const thumbBlob = await generateThumbnail(file)
          if (thumbBlob) {
            const uid = crypto.randomUUID()
            const pathParts = item.file_path.split('/')
            const ownerAndProject = pathParts.slice(0, 2).join('/')
            const thumbPath = `${ownerAndProject}/thumbs/${uid}-thumb.jpg`
            const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(thumbPath, thumbBlob)
            if (uploadErr) throw new Error(uploadErr.message || 'thumbnail upload failed')
            updates.thumbnail_path = thumbPath
          } else {
            setSkipped(s => s + 1)
          }
        }

        if (item.needsQuality) {
          const quality = await estimateImageQuality(file)
          if (quality) updates.image_quality = quality
        }

        if (Object.keys(updates).length === 0) {
          // Nothing to write — most often because quality estimation couldn't
          // read this particular file (an unsupported format for this browser,
          // e.g. some HEIC/TIFF variants). Report it rather than silently
          // counting it as done with nothing actually saved.
          return { ok: false, message: 'could not read image data (unsupported format for this browser)' }
        }

        const { error: updateErr } = await supabase.from('items').update(updates).eq('id', item.id)
        if (updateErr) throw new Error(updateErr.message || 'database update failed')

        return { ok: true }
      } catch (e) {
        lastErr = e
      }
    }
    return { ok: false, message: lastErr?.message || String(lastErr) }
  }

  async function run() {
    setRunning(true)
    setFinished(false)
    setFailed([])
    setDone(0)
    setSkipped(0)

    let toMigrate = []
    let from = 0
    const pageSize = 500
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await supabase
        .from('items')
        .select('id, file_path, thumbnail_path, image_quality')
        .eq('owner_id', ownerId)
        .eq('file_type', 'image')
        .range(from, from + pageSize - 1)
      if (error || !data || data.length === 0) break
      toMigrate = toMigrate.concat(
        data
          .map(i => ({
            ...i,
            needsThumb: !i.thumbnail_path || i.thumbnail_path === i.file_path || !i.thumbnail_path.includes('/thumbs/'),
            needsQuality: recheckQuality ? true : !i.image_quality,
          }))
          .filter(i => i.needsThumb || i.needsQuality)
      )
      if (data.length < pageSize) break
      from += pageSize
    }

    setTotal(toMigrate.length)

    let consecutiveFailures = 0

    for (const item of toMigrate) {
      const result = await processOneItem(item)
      if (result.ok) {
        consecutiveFailures = 0
        setDone(d => d + 1)
      } else {
        consecutiveFailures += 1
        setFailed(f => [...f, { id: item.id, message: result.message }])
        // If failures are running in a row, something systemic is happening
        // (rate limit, expired session) rather than a handful of bad files —
        // pause longer so the rest of the run has a chance to recover instead
        // of burning through hundreds of items with the same failure.
        if (consecutiveFailures >= 5) {
          await sleep(8000)
        }
      }
      await sleep(120) // light pacing between items to avoid tripping a rate limit in the first place
    }

    setRunning(false)
    setFinished(true)
  }

  const failureReasons = [...new Set(failed.map(f => f.message))]

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <h3 className="serif">Generate thumbnails &amp; quality ratings</h3>
        <p style={{ fontSize: 13, color: '#52544B' }}>
          Downloads each existing photo once (only if it's still missing a thumbnail or a quality
          estimate), creates a small thumbnail for the board grid, and estimates a low/medium/high
          quality rating from its resolution. Retries briefly on failure and paces itself to avoid
          tripping a rate limit. Safe to stop partway or re-run later — anything already done is skipped.
        </p>

        {!running && !finished && (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 12 }}>
              <input type="checkbox" checked={recheckQuality} onChange={e => setRecheckQuality(e.target.checked)} />
              Re-check quality on items that already have a rating (use this after a threshold change — otherwise already-rated items are skipped)
            </label>
            <button className="btn" onClick={run}>Start</button>
          </>
        )}

        {(running || finished) && (
          <div style={{ marginTop: 12 }}>
            <p className="mono" style={{ fontSize: 12.5 }}>
              {done} / {total || '…'} done{skipped > 0 ? `, ${skipped} skipped` : ''}
              {failed.length > 0 ? `, ${failed.length} failed` : ''}
            </p>
            {finished && (
              <p style={{ fontSize: 13, marginTop: 8 }}>
                {failed.length === 0
                  ? 'All done.'
                  : 'Finished, with some failures below — re-running will retry only those.'}
              </p>
            )}
            {failureReasons.length > 0 && (
              <div style={{ fontSize: 12, marginTop: 8, marginBottom: 4 }}>
                <strong>Distinct error(s) seen:</strong>
                <ul style={{ margin: '4px 0 0 18px' }}>
                  {failureReasons.map(r => <li key={r}>{r}</li>)}
                </ul>
              </div>
            )}
            {failed.length > 0 && (
              <div style={{ maxHeight: 140, overflowY: 'auto', fontSize: 11.5, marginTop: 8, border: '1px solid #D8D2C2', borderRadius: 6, padding: 8 }}>
                {failed.map(f => <div key={f.id}>{f.id}: {f.message}</div>)}
              </div>
            )}
          </div>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose} disabled={running}>
            {finished ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}

