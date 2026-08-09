import { useEffect, useState } from 'react'
import { supabase, BUCKET } from '../lib/supabase'
import { hashFile, extractExif, ocrImage, terminateOcrWorker } from '../lib/fileTools'

function guessFileType(mime) {
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf') return 'pdf'
  if (mime.startsWith('text/')) return 'text'
  return 'other'
}

export default function UploadModal({ ownerId, projectId, folderId, onDone, onClose }) {
  const [entries, setEntries] = useState([]) // { file, status, hash, duplicateTitle, include }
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
      file, hash: await hashFile(file),
    })))

    const hashes = withHashes.map(w => w.hash)
    const { data: existing } = await supabase
      .from('items')
      .select('title, file_hash')
      .eq('owner_id', ownerId)
      .in('file_hash', hashes)

    const existingMap = new Map((existing || []).map(i => [i.file_hash, i.title]))

    setEntries(withHashes.map(({ file, hash }) => {
      const duplicateTitle = existingMap.get(hash)
      return {
        file, hash,
        status: duplicateTitle ? 'duplicate' : 'ready',
        duplicateTitle,
        include: !duplicateTitle,
      }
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
      const { file, hash } = entry
      const fileType = guessFileType(file.type)

      let datePrecise = null
      let location = null
      if (fileType === 'image') {
        setStageLabel(`Reading photo details ${done + 1} / ${toUpload.length}…`)
        const exif = await extractExif(file)
        datePrecise = exif.datePrecise || null
        location = exif.location || null
      }

      let ocrText = null
      if (ocrEnabled && fileType === 'image') {
        setStageLabel(`Running OCR ${done + 1} / ${toUpload.length}…`)
        try { ocrText = await ocrImage(file) } catch { ocrText = null }
      }

      setStageLabel(`Uploading ${done + 1} / ${toUpload.length}…`)
      const path = `${ownerId}/${projectId}/${crypto.randomUUID()}-${file.name}`
      const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, file)
      if (uploadErr) {
        setError(`Failed to upload ${file.name}: ${uploadErr.message}`)
        setUploading(false)
        return
      }

      rows.push({
        owner_id: ownerId,
        project_id: projectId,
        folder_id: folderId || null,
        title: file.name.replace(/\.[^/.]+$/, ''),
        version_type: 'original',
        file_path: path,
        file_type: fileType,
        thumbnail_path: fileType === 'image' ? path : null,
        file_hash: hash,
        original_filename: file.name,
        date_precise: datePrecise,
        location,
        ocr_text: ocrText,
      })
      done += 1
    }

    setStageLabel('Saving…')
    const { error: insertErr } = await supabase.from('items').insert(rows)
    setUploading(false)
    setStageLabel('')
    if (insertErr) {
      setError(insertErr.message)
      return
    }
    onDone()
  }

  const duplicateCount = entries.filter(e => e.status === 'duplicate').length
  const includedCount = entries.filter(e => e.include).length

  return (
    <div className="modal-backdrop" onClick={uploading ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <h3 className="serif">Add items</h3>
        <p style={{ fontSize: 13, color: '#52544B', marginTop: -10 }}>
          Select one file or many. Each becomes a new item titled from its file name.
          Photos get their capture date and GPS location pulled from EXIF data automatically.
        </p>

        <div className="field">
          <label>Files</label>
          <input type="file" multiple onChange={handleFileChange} accept="image/*,application/pdf,text/plain,.doc,.docx" disabled={uploading} />
        </div>

        <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" id="ocr-toggle" checked={ocrEnabled} onChange={e => setOcrEnabled(e.target.checked)} disabled={uploading} style={{ width: 'auto' }} />
          <label htmlFor="ocr-toggle" style={{ textTransform: 'none', fontWeight: 400, fontSize: 13, letterSpacing: 0 }}>
            Run OCR on these images (press cuttings / scanned text — adds a few seconds per image)
          </label>
        </div>

        {checking && <p className="mono" style={{ fontSize: 12.5 }}>Checking for duplicates…</p>}

        {entries.length > 0 && !checking && (
          <div style={{ border: '1px solid #D8D2C2', borderRadius: 6, maxHeight: 220, overflowY: 'auto', marginTop: 8 }}>
            {entries.map((entry, i) => (
              <label key={i} style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
                fontSize: 12.5, borderBottom: '1px solid #D8D2C2', cursor: 'pointer',
                background: entry.status === 'duplicate' ? '#F7EFE7' : 'transparent',
              }}>
                <input type="checkbox" checked={entry.include} onChange={() => toggleInclude(i)} disabled={uploading} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.file.name}</span>
                {entry.status === 'duplicate' && (
                  <span style={{ color: '#A8432E', fontSize: 11, flexShrink: 0 }}>
                    possible duplicate of “{entry.duplicateTitle || 'existing item'}”
                  </span>
                )}
              </label>
            ))}
          </div>
        )}

        {duplicateCount > 0 && (
          <p style={{ fontSize: 11.5, color: '#52544B', marginTop: 6 }}>
            {duplicateCount} file(s) matched an existing item's contents exactly and are unchecked by default.
            Tick them if you want to upload anyway.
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
