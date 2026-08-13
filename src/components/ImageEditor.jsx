import { useEffect, useMemo, useState } from 'react'
import Cropper from 'react-easy-crop'
import { supabase, BUCKET, getSignedUrl } from '../lib/supabase'
import { getCroppedCanvas, getFullCanvas, applyColourAdjustments, applySharpen, canvasToBlob } from '../lib/imageEditing'
import { shareOrDownloadFile, downloadFile } from '../lib/shareFile'
import { generateThumbnail } from '../lib/fileTools'

const DEFAULT_ADJUST = { brightness: 100, contrast: 100, saturation: 100, warmth: 0, clarify: 0 }

export default function ImageEditor({ item, onClose, onSaved }) {
  const [sourceUrl, setSourceUrl] = useState(null)
  const [loadError, setLoadError] = useState('')

  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState(null)
  const [cropActive, setCropActive] = useState(false)

  const [adjust, setAdjust] = useState(DEFAULT_ADJUST)

  const [working, setWorking] = useState(false)
  const [workingLabel, setWorkingLabel] = useState('')
  const [error, setError] = useState('')
  const [savedNotice, setSavedNotice] = useState('')

  useEffect(() => {
    if (!item.file_path) return
    let objectUrl
    getSignedUrl(item.file_path, 3600)
      .then(url => {
        if (!url) throw new Error('no signed url')
        return fetch(url)
      })
      .then(resp => resp.blob())
      .then(blob => {
        // Use a same-origin blob: URL rather than the Supabase URL directly —
        // reading pixel data back off a cross-origin <img> can otherwise
        // "taint" the canvas and silently block downloading/saving edits.
        objectUrl = URL.createObjectURL(blob)
        setSourceUrl(objectUrl)
      })
      .catch(() => setLoadError('Could not load the original image.'))
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [item.file_path])

  const previewFilterCss = useMemo(
    () => `brightness(${adjust.brightness}%) contrast(${adjust.contrast}%) saturate(${adjust.saturation}%)`,
    [adjust]
  )

  const hasCrop = !!croppedAreaPixels && cropActive
  const hasAdjustments = adjust.brightness !== 100 || adjust.contrast !== 100
    || adjust.saturation !== 100 || adjust.warmth !== 0 || adjust.clarify !== 0
  const hasChanges = hasCrop || hasAdjustments

  function setAdjustField(key, value) {
    setAdjust(prev => ({ ...prev, [key]: value }))
  }

  function resetAll() {
    setAdjust(DEFAULT_ADJUST)
    setCropActive(false)
    setZoom(1)
    setCrop({ x: 0, y: 0 })
  }

  // Renders the final image: crop (if used) → brightness/contrast/saturation/warmth → sharpen.
  async function renderFinal() {
    let canvas = hasCrop
      ? await getCroppedCanvas(sourceUrl, croppedAreaPixels)
      : await getFullCanvas(sourceUrl)

    if (adjust.brightness !== 100 || adjust.contrast !== 100 || adjust.saturation !== 100 || adjust.warmth !== 0) {
      canvas = applyColourAdjustments(canvas, adjust)
    }
    if (adjust.clarify > 0) {
      canvas = applySharpen(canvas, adjust.clarify)
    }
    return canvasToBlob(canvas, 'image/jpeg', 0.92)
  }

  function editedFilename() {
    const base = (item.original_filename || item.title || 'image').replace(/\.[^/.]+$/, '')
    return `${base} (edited).jpg`
  }

  async function handleDownload() {
    setWorking(true)
    setWorkingLabel('Preparing image…')
    setError('')
    try {
      const blob = await renderFinal()
      downloadFile(blob, editedFilename())
    } catch (e) {
      setError(e.message || 'Could not prepare the image.')
    }
    setWorking(false)
    setWorkingLabel('')
  }

  async function handleSend() {
    setWorking(true)
    setWorkingLabel('Preparing image…')
    setError('')
    try {
      const blob = await renderFinal()
      const result = await shareOrDownloadFile(blob, editedFilename(), item.title || 'Research Archive image')
      if (result === 'downloaded') {
        setSavedNotice('Your browser can\u2019t attach files directly, so the image was downloaded instead — attach it from there.')
        setTimeout(() => setSavedNotice(''), 6000)
      }
    } catch (e) {
      setError(e.message || 'Could not prepare the image.')
    }
    setWorking(false)
    setWorkingLabel('')
  }

  async function handleSaveAsVersion() {
    setWorking(true)
    setWorkingLabel('Saving as a new version…')
    setError('')
    try {
      const blob = await renderFinal()
      const filename = editedFilename()
      const file = new File([blob], filename, { type: blob.type })
      const uid = crypto.randomUUID()
      const path = `${item.owner_id}/${item.project_id}/${uid}-${filename}`

      const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, file)
      if (uploadErr) throw uploadErr

      // A thumbnail for the new version too, so the board grid doesn't fall
      // back to loading this full-size file every time it's on screen.
      let thumbPath = path
      try {
        const thumbBlob = await generateThumbnail(file)
        if (thumbBlob) {
          const tPath = `${item.owner_id}/${item.project_id}/thumbs/${uid}-thumb.jpg`
          const { error: thumbErr } = await supabase.storage.from(BUCKET).upload(tPath, thumbBlob)
          if (!thumbErr) thumbPath = tPath
        }
      } catch { /* thumbnail is a nice-to-have here, not required */ }

      const versionType = hasCrop && !hasAdjustments ? 'cropped' : 'modified'

      const { data: inserted, error: insertErr } = await supabase.from('items').insert({
        owner_id: item.owner_id,
        project_id: item.project_id,
        folder_id: item.folder_id,
        title: item.title ? `${item.title} (edited)` : 'Edited image',
        subject: item.subject,
        location: item.location,
        date_precise: item.date_precise,
        date_estimated_year: item.date_estimated_year,
        version_type: versionType,
        parent_item_id: item.id,
        file_path: path,
        file_type: 'image',
        thumbnail_path: thumbPath,
        original_filename: filename,
        tags: item.tags || [],
      }).select().single()
      if (insertErr) throw insertErr

      onSaved?.(inserted)
    } catch (e) {
      setError(e.message || 'Could not save the new version.')
      setWorking(false)
      setWorkingLabel('')
    }
  }

  return (
    <div className="modal-backdrop" onClick={working ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
        <h3 className="serif">Edit image</h3>

        {loadError && <div className="login-error">{loadError}</div>}

        {sourceUrl && (
          <>
            {cropActive ? (
              <div style={{ position: 'relative', width: '100%', height: 320, background: '#1a1a17', borderRadius: 6, overflow: 'hidden' }}>
                <Cropper
                  image={sourceUrl}
                  crop={crop}
                  zoom={zoom}
                  aspect={undefined}
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropComplete={(_, pixels) => setCroppedAreaPixels(pixels)}
                  style={{ mediaStyle: { filter: previewFilterCss } }}
                />
              </div>
            ) : (
              <img
                src={sourceUrl}
                alt=""
                style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 6, background: '#1a1a17', filter: previewFilterCss }}
              />
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 10, marginBottom: 4 }}>
              <button type="button" className="btn-outline btn"
                style={{ fontSize: 12, padding: '6px 10px', ...(cropActive ? { background: 'var(--rust)', color: 'white', borderColor: 'var(--rust)' } : {}) }}
                onClick={() => setCropActive(v => !v)}>
                {cropActive ? 'Cropping — tap to finish' : 'Crop'}
              </button>
              {cropActive && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--slate)' }}>
                  Zoom
                  <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={e => setZoom(parseFloat(e.target.value))} style={{ width: 90 }} />
                </div>
              )}
            </div>

            <div className="field" style={{ marginTop: 10 }}>
              <label>Brightness</label>
              <input type="range" min="50" max="150" value={adjust.brightness} onChange={e => setAdjustField('brightness', parseInt(e.target.value, 10))} />
            </div>
            <div className="field">
              <label>Contrast</label>
              <input type="range" min="50" max="150" value={adjust.contrast} onChange={e => setAdjustField('contrast', parseInt(e.target.value, 10))} />
            </div>
            <div className="field">
              <label>Saturation (colour intensity)</label>
              <input type="range" min="0" max="200" value={adjust.saturation} onChange={e => setAdjustField('saturation', parseInt(e.target.value, 10))} />
            </div>
            <div className="field">
              <label>Warmth ({adjust.warmth > 0 ? 'warmer' : adjust.warmth < 0 ? 'cooler' : 'natural'})</label>
              <input type="range" min="-50" max="50" value={adjust.warmth} onChange={e => setAdjustField('warmth', parseInt(e.target.value, 10))} />
            </div>
            <div className="field">
              <label>Clarify (sharpen)</label>
              <input type="range" min="0" max="100" value={adjust.clarify} onChange={e => setAdjustField('clarify', parseInt(e.target.value, 10))} />
              <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: 2 }}>
                Not previewed live above — applied when you download, send, or save.
              </p>
            </div>

            <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }} onClick={resetAll} disabled={!hasChanges}>
              Reset all edits
            </button>
          </>
        )}

        {error && <div className="login-error" style={{ marginTop: 10 }}>{error}</div>}
        {savedNotice && <p style={{ fontSize: 12.5, color: 'var(--slate)', marginTop: 10 }}>{savedNotice}</p>}
        {working && <p className="mono" style={{ fontSize: 12.5, marginTop: 10 }}>{workingLabel}</p>}

        <div className="modal-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-outline btn" onClick={handleDownload} disabled={working || !sourceUrl}>Download</button>
            <button className="btn-outline btn" onClick={handleSend} disabled={working || !sourceUrl}>Send</button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose} disabled={working}>Close</button>
            <button className="btn" onClick={handleSaveAsVersion} disabled={working || !sourceUrl || !hasChanges}>
              Save as new version
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
