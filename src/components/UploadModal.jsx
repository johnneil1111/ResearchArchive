import { useEffect, useState } from 'react'
import * as mammoth from 'mammoth'
import { db, BUCKET } from '../lib/db'
import { hashFile, extractExif, generateVideoThumbnail, ocrImage, terminateOcrWorker, perceptualHash, hammingDistance, guessYearFromText, generateThumbnail, estimateImageQuality } from '../lib/fileTools'

const NEAR_DUPLICATE_THRESHOLD = 6 // out of 64 bits — lower = stricter match

function guessFileType(file) {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/') || /\.(mp4|m4v|mov)$/i.test(file.name)) return 'video'
  if (file.type === 'application/pdf') return 'pdf'
  const name = file.name.toLowerCase()
  if (name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'document'
  if (file.type.startsWith('text/')) return 'text'
  return 'other'
}

export default function UploadModal({ ownerId, projectId, folderId, onDone, onClose }) {
  const [entries, setEntries] = useState([]) // { file, status, hash, phash, duplicateTitle, include }
  const [checking, setChecking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [ocrEnabled, setOcrEnabled] = useState(false)
  const [stageLabel, setStageLabel] = useState('')
  const [error, setError] = useState('')

  useEffect(() => () => { terminateOcrWorker() }, [])

  async function handleFileChange(e) {
    const files = Array.from(e.target.files)
    if (files.length === 0) return
    setChecking(true)
    setError('')

    const withHashes = await Promise.all(files.map(async file => ({
      file,
      hash: await hashFile(file),
      phash: file.type.startsWith('image/') ? await perceptualHash(file).catch(() => null) : null,
    })))

    const hashes = withHashes.map(w => w.hash)
    const { data: exact } = await db
      .from('items').select('title, file_hash')
      .eq('owner_id', ownerId).in('file_hash', hashes)
    const exactMap = new Map((exact || []).map(i => [i.file_hash, i.title]))

    // Only fetch phash rows if we actually have images to compare — this can
    // be a wide scan across the whole archive, so skip it otherwise.
    let existingPhashes = []
    if (withHashes.some(w => w.phash)) {
      const { data } = await db
        .from('items').select('title, phash')
        .eq('owner_id', ownerId).not('phash', 'is', null)
      existingPhashes = data || []
    }

    setEntries(withHashes.map(({ file, hash, phash }) => {
      const exactTitle = exactMap.get(hash)
      if (exactTitle) {
        return { file, hash, phash, status: 'duplicate', duplicateTitle: exactTitle, include: false }
      }
      if (phash) {
        let best = null
        for (const existing of existingPhashes) {
          const dist = hammingDistance(phash, existing.phash)
          if (dist <= NEAR_DUPLICATE_THRESHOLD && (!best || dist < best.dist)) {
            best = { dist, title: existing.title }
          }
        }
        if (best) {
          return { file, hash, phash, status: 'near-duplicate', duplicateTitle: best.title, include: true }
        }
      }
      return { file, hash, phash, status: 'ready', duplicateTitle: null, include: true }
    }))
    setChecking(false)
  }

  function toggleInclude(index) {
    setEntries(prev => prev.map((entry, i) => i === index ? { ...entry, include: !entry.include } : entry))
  }

  async function handleUpload() {
    const toUpload = entries.filter(e => e.include)
    if (toUpload.length === 0) return
    setUploading(true)
    setError('')

    const rows = []
    let done = 0
    for (const entry of entries) {
      if (!entry.include) continue
      const { file, hash, phash } = entry
      const fileType = guessFileType(file)

      let datePrecise = null
      let dateEstimatedYear = null
      let location = null
      let imageQuality = null
      if (fileType === 'image') {
        setStageLabel(`Reading photo details ${done + 1} / ${toUpload.length}…`)
        const exif = await extractExif(file)
        datePrecise = exif.datePrecise || null
        location = exif.location || null
        imageQuality = await estimateImageQuality(file)
      }

      let ocrText = null
      if (ocrEnabled && fileType === 'image') {
        setStageLabel(`Running OCR ${done + 1} / ${toUpload.length}…`)
        try { ocrText = await ocrImage(file) } catch { ocrText = null }
        if (!datePrecise) {
          const guessedYear = guessYearFromText(ocrText)
          if (guessedYear) dateEstimatedYear = guessedYear
        }
      }

      let bodyText = null
      if (fileType === 'document') {
        setStageLabel(`Reading document ${done + 1} / ${toUpload.length}…`)
        try {
          const arrayBuffer = await file.arrayBuffer()
          const result = await mammoth.extractRawText({ arrayBuffer })
          bodyText = result.value?.trim() || null
        } catch {
          bodyText = null // .doc (old binary format) isn't supported — item still gets created, just without extracted text
        }
      }

      setStageLabel(`Uploading ${done + 1} / ${toUpload.length}…`)
      const uid = crypto.randomUUID()
      const path = `${ownerId}/${projectId}/${uid}-${file.name}`
      const { error: uploadErr } = await db.storage.from(BUCKET).upload(path, file)
      if (uploadErr) {
        setError(`Failed to upload ${file.name}: ${uploadErr.message}`)
        setUploading(false)
        return
      }

      // Generate and upload a small thumbnail alongside the original, so the
      // board grid never has to pull the full-resolution file just to show
      // a card. Falls back to the original path if thumbnailing fails for
      // any reason (unsupported format, browser quirk) — nothing is lost,
      // it just means that one item won't get the egress saving.
      let thumbPath = path
      if (fileType === 'video') {
        // A still frame from near the start, so the card shows a picture.
        thumbPath = null
        try {
          const poster = await generateVideoThumbnail(file)
          if (poster) {
            const posterPath = `${ownerId}/${projectId}/thumbs/${uid}-thumb.jpg`
            const { error: thumbErr } = await db.storage.from(BUCKET).upload(posterPath, poster)
            if (!thumbErr) thumbPath = posterPath
          }
        } catch { thumbPath = null }
      }
      if (fileType === 'image') {
        try {
          const thumbBlob = await generateThumbnail(file)
          if (thumbBlob) {
            thumbPath = `${ownerId}/${projectId}/thumbs/${uid}-thumb.jpg`
            const { error: thumbErr } = await db.storage.from(BUCKET).upload(thumbPath, thumbBlob)
            if (thumbErr) thumbPath = path // upload failed — fall back rather than block the whole item
          }
        } catch {
          thumbPath = path
        }
      }

      rows.push({
        owner_id: ownerId,
        project_id: projectId,
        folder_id: folderId || null,
        title: file.name.replace(/\.[^/.]+$/, ''),
        version_type: 'original',
        file_path: path,
        file_type: fileType,
        thumbnail_path: fileType === 'image' || fileType === 'video' ? thumbPath : null,
        file_hash: hash,
        phash: phash || null,
        original_filename: file.name,
        date_precise: datePrecise,
        date_estimated_year: dateEstimatedYear,
        location,
        ocr_text: ocrText,
        body_text: bodyText,
        image_quality: imageQuality,
      })
      done += 1
    }

    setStageLabel('Saving…')
    const { error: insertErr } = await db.from('items').insert(rows)
    setUploading(false)
    setStageLabel('')
    if (insertErr) {
      setError(insertErr.message)
      return
    }
    onDone()
  }

  const exactCount = entries.filter(e => e.status === 'duplicate').length
  const nearCount = entries.filter(e => e.status === 'near-duplicate').length
  const includedCount = entries.filter(e => e.include).length

  return (
    <div className="modal-backdrop" onClick={uploading ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <h3 className="serif">Add items</h3>
        <p style={{ fontSize: 13, color: '#52544B', marginTop: -10 }}>
          Select one file or many. Each becomes a new item titled from its file name.
          Photos get their capture date and GPS location pulled from EXIF data automatically.
          Word documents (.docx) become editable text items — their content is extracted
          automatically and can be edited inside the app afterwards.
        </p>

        <div className="field">
          <label>Files</label>
          <input type="file" multiple onChange={handleFileChange} accept="image/*,video/*,.mp4,.m4v,.mov,application/pdf,text/plain,.doc,.docx" disabled={uploading} />
        </div>

        <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" id="ocr-toggle" checked={ocrEnabled} onChange={e => setOcrEnabled(e.target.checked)} disabled={uploading} style={{ width: 'auto' }} />
          <label htmlFor="ocr-toggle" style={{ textTransform: 'none', fontWeight: 400, fontSize: 13, letterSpacing: 0 }}>
            Run OCR on these images (press cuttings / scanned text — adds a few seconds per image,
            and suggests a year from any date printed in the text)
          </label>
        </div>

        {checking && <p className="mono" style={{ fontSize: 12.5 }}>Checking for duplicates…</p>}

        {entries.length > 0 && !checking && (
          <div style={{ border: '1px solid #D8D2C2', borderRadius: 6, maxHeight: 220, overflowY: 'auto', marginTop: 8 }}>
            {entries.map((entry, i) => (
              <label key={i} style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
                fontSize: 12.5, borderBottom: '1px solid #D8D2C2', cursor: 'pointer',
                background: entry.status === 'duplicate' ? '#F7EFE7' : entry.status === 'near-duplicate' ? '#FBF3E6' : 'transparent',
              }}>
                <input type="checkbox" checked={entry.include} onChange={() => toggleInclude(i)} disabled={uploading} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.file.name}</span>
                {entry.status === 'duplicate' && (
                  <span style={{ color: '#A8432E', fontSize: 11, flexShrink: 0 }}>
                    exact duplicate of “{entry.duplicateTitle || 'existing item'}”
                  </span>
                )}
                {entry.status === 'near-duplicate' && (
                  <span style={{ color: '#B08D3E', fontSize: 11, flexShrink: 0 }}>
                    looks similar to “{entry.duplicateTitle}” — review
                  </span>
                )}
              </label>
            ))}
          </div>
        )}

        {(exactCount > 0 || nearCount > 0) && (
          <p style={{ fontSize: 11.5, color: '#52544B', marginTop: 6 }}>
            {exactCount > 0 && <>{exactCount} exact match(es) unchecked by default. </>}
            {nearCount > 0 && <>{nearCount} visually similar (but not identical) file(s) flagged for review — left checked, since they may be a genuine crop or modified version worth keeping.</>}
          </p>
        )}

        {uploading && <p className="mono" style={{ fontSize: 12.5 }}>{stageLabel}</p>}
        {error && <div className="login-error">{error}</div>}

        <div className="modal-actions">
          <div />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose} disabled={uploading}>Cancel</button>
            <button className="btn" onClick={handleUpload} disabled={uploading || checking || includedCount === 0}>
              {uploading ? 'Working…' : `Upload ${includedCount || ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
