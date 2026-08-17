import { useState } from 'react'
import { supabase, BUCKET, getSignedUrl } from '../lib/supabase'
import { generateThumbnail, estimateImageQuality } from '../lib/fileTools'

/**
 * One-off migration: finds existing image items missing a real thumbnail
 * and/or a quality estimate, downloads each once, and fills in whichever
 * is missing (so an item that already has a thumbnail but no quality
 * rating — or vice versa — only costs one download, not two).
 *
 * Safe to run more than once — anything already fully migrated is skipped.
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
            needsQuality: !i.image_quality,
          }))
          .filter(i => i.needsThumb || i.needsQuality)
      )
      if (data.length < pageSize) break
      from += pageSize
    }

    setTotal(toMigrate.length)

    let doneCount = 0
    let skippedCount = 0

    for (const item of toMigrate) {
      try {
        const url = await getSignedUrl(item.file_path)
        if (!url) throw new Error('could not get signed URL')
        const resp = await fetch(url)
        const blob = await resp.blob()
        const file = new File([blob], 'original.jpg', { type: blob.type })

        const updates = {}

        if (item.needsThumb) {
          const thumbBlob = await generateThumbnail(file)
          if (thumbBlob) {
            const uid = crypto.randomUUID()
            const pathParts = item.file_path.split('/')
            const ownerAndProject = pathParts.slice(0, 2).join('/') // ownerId/projectId
            const thumbPath = `${ownerAndProject}/thumbs/${uid}-thumb.jpg`
            const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(thumbPath, thumbBlob)
            if (uploadErr) throw uploadErr
            updates.thumbnail_path = thumbPath
          } else {
            skippedCount += 1
            setSkipped(s => s + 1)
          }
        }

        if (item.needsQuality) {
          const quality = await estimateImageQuality(file)
          if (quality) updates.image_quality = quality
        }

        if (Object.keys(updates).length > 0) {
          const { error: updateErr } = await supabase.from('items').update(updates).eq('id', item.id)
          if (updateErr) throw updateErr
        }

        doneCount += 1
        setDone(d => d + 1)
      } catch (e) {
        setFailed(f => [...f, { id: item.id, message: e.message || String(e) }])
      }
    }

    setRunning(false)
    setFinished(true)
  }

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <h3 className="serif">Generate thumbnails &amp; quality ratings</h3>
        <p style={{ fontSize: 13, color: '#52544B' }}>
          Downloads each existing photo once (only if it's still missing a thumbnail or a quality
          estimate), creates a small thumbnail for the board grid, and estimates a low/medium/high
          quality rating from its resolution. Safe to stop partway or re-run later — anything already
          done is skipped. This uses some egress itself, so it's worth doing in one sitting.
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
                  ? 'All done.'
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
