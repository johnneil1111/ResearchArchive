import { useState } from 'react'
import { supabase, BUCKET, getSignedUrl } from '../lib/supabase'
import { generateThumbnail } from '../lib/fileTools'

/**
 * One-off migration: finds existing image items whose thumbnail_path still
 * points at the full-resolution original (from before real thumbnails
 * existed), generates a small JPEG for each, uploads it, and repoints
 * thumbnail_path at it. Safe to run more than once — anything already
 * migrated (thumbnail_path in the thumbs/ folder) is skipped.
 *
 * Run this once after deploying the thumbnail update, then it can be
 * ignored (or removed from the sidebar later) — it does nothing on repeat
 * runs beyond re-checking the small remaining list.
 */
export default function ThumbnailBackfillModal({ ownerId, onClose }) {
  const [running, setRunning] = useState(false)
  const [done, setDone] = useState(0)
  const [total, setTotal] = useState(0)
  const [skipped, setSkipped] = useState(0)
  const [failed, setFailed] = useState([])
  const [finished, setFinished] = useState(false)

  async function run() {
    setRunning(true)
    setFinished(false)
    setFailed([])
    setDone(0)
    setSkipped(0)

    // Page through every image item that hasn't been migrated yet —
    // i.e. thumbnail_path equals file_path, or is missing.
    let toMigrate = []
    let from = 0
    const pageSize = 500
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await supabase
        .from('items')
        .select('id, file_path, thumbnail_path')
        .eq('owner_id', ownerId)
        .eq('file_type', 'image')
        .range(from, from + pageSize - 1)
      if (error || !data || data.length === 0) break
      toMigrate = toMigrate.concat(
        data.filter(i => !i.thumbnail_path || i.thumbnail_path === i.file_path || !i.thumbnail_path.includes('/thumbs/'))
      )
      if (data.length < pageSize) break
      from += pageSize
    }

    setTotal(toMigrate.length)

    let doneCount = 0
    let skippedCount = 0
    const failures = []

    for (const item of toMigrate) {
      try {
        const url = await getSignedUrl(item.file_path)
        if (!url) throw new Error('could not get signed URL')
        const resp = await fetch(url)
        const blob = await resp.blob()
        const file = new File([blob], 'original.jpg', { type: blob.type })

        const thumbBlob = await generateThumbnail(file)
        if (!thumbBlob) { skippedCount += 1; setSkipped(s => s + 1); continue }

        const uid = crypto.randomUUID()
        const pathParts = item.file_path.split('/')
        const ownerAndProject = pathParts.slice(0, 2).join('/') // ownerId/projectId
        const thumbPath = `${ownerAndProject}/thumbs/${uid}-thumb.jpg`

        const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(thumbPath, thumbBlob)
        if (uploadErr) throw uploadErr

        const { error: updateErr } = await supabase.from('items').update({ thumbnail_path: thumbPath }).eq('id', item.id)
        if (updateErr) throw updateErr

        doneCount += 1
        setDone(d => d + 1)
      } catch (e) {
        failures.push({ id: item.id, message: e.message || String(e) })
        setFailed(f => [...f, { id: item.id, message: e.message || String(e) }])
      }
    }

    setRunning(false)
    setFinished(true)
  }

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <h3 className="serif">Generate thumbnails for existing items</h3>
        <p style={{ fontSize: 13, color: '#52544B' }}>
          Downloads each existing photo once, creates a small thumbnail for the board grid,
          and repoints the item at it instead of the full-resolution file. Run this once —
          it's safe to stop partway or re-run later, since already-migrated items are skipped.
          This uses some egress itself (one download per un-migrated photo), so it's worth
          doing in a single sitting rather than repeatedly.
        </p>

        {!running && !finished && (
          <button className="btn" onClick={run}>Start</button>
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
                  ? 'All done — the board should now load thumbnails instead of full-size images.'
                  : 'Finished, with some failures below — you can re-run to retry them.'}
              </p>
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
