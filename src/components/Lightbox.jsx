import { useEffect, useRef, useState } from 'react'
import { db, BUCKET, getSignedUrl } from '../lib/db'
import { shareOrDownloadFile, downloadFile } from '../lib/shareFile'
import { isTouchDevice, prepareForGallery, saveToGallery } from '../lib/askAi'
import AskAiModal from './AskAiModal'
import { generateThumbnail, estimateImageQuality } from '../lib/fileTools'

export default function Lightbox({ item, preloadedUrl, onEditMetadata, onEditImage, onSaved, onItemUpdated, onAsk, onClose }) {
  // The lightbox itself always shows the full-resolution original — thumbnail_path
  // is only ever used for the board grid, never here.
  const [url, setUrl] = useState(preloadedUrl || null)
  const [working, setWorking] = useState('') // '' | 'download' | 'send' | 'gallery' | 'replace'
  const [notice, setNotice] = useState('')
  const [natural, setNatural] = useState(null) // the picture's own { w, h }, once loaded
  const [asking, setAsking] = useState(false)
  const replaceInputRef = useRef(null)
  const galleryFileRef = useRef(null) // kept, so a second tap can save at once

  useEffect(() => {
    if (!preloadedUrl && item.file_path) getSignedUrl(item.file_path).then(setUrl)
  }, [item.file_path, preloadedUrl])

  async function handleDownload() {
    if (!url) return
    setWorking('download')
    try {
      const blob = await (await fetch(url)).blob()
      downloadFile(blob, item.original_filename || `${item.title || 'image'}.jpg`)
    } catch {
      setNotice('Could not download the file.')
      setTimeout(() => setNotice(''), 4000)
    }
    setWorking('')
  }

  // Saves the chosen parts of an answer straight into this item.
  async function applyAnswer(values) {
    const { data, error } = await db.from('items').update({
      subject: values.subject,
      title: values.title,
      location: values.location,
      notes: values.notes,
      ocr_text: values.ocr,
      ...(values.date ? { date_precise: values.date.precise, date_estimated_year: values.date.year } : {}),
    }).eq('id', item.id).select().single()
    if (error) throw error
    onItemUpdated?.(data)
    setNotice('The answer has been saved in this entry.')
    setTimeout(() => setNotice(''), 5000)
  }

  async function handleSaveToGallery() {
    if (!url) return
    setWorking('gallery')
    setNotice('')
    try {
      galleryFileRef.current ||= await prepareForGallery(url, item.original_filename || item.title || item.subject)
      const result = await saveToGallery(galleryFileRef.current)
      if (result === 'tap-again') setNotice('The picture is ready. Tap Save to gallery once more.')
      if (result === 'downloaded') setNotice('Saved. Look in your gallery, under Downloads.')
    } catch {
      setNotice('Could not save the picture.')
    }
    setWorking('')
  }

  async function handleSend() {
    if (!url) return
    setWorking('send')
    try {
      const blob = await (await fetch(url)).blob()
      const result = await shareOrDownloadFile(blob, item.original_filename || `${item.title || 'image'}.jpg`, item.title)
      if (result === 'downloaded') {
        setNotice('Your browser can\u2019t attach files directly, so the image was downloaded instead.')
        setTimeout(() => setNotice(''), 5000)
      }
    } catch {
      setNotice('Could not prepare the file to send.')
      setTimeout(() => setNotice(''), 4000)
    }
    setWorking('')
  }

  async function handleReplaceWithEditedFile(file) {
    setWorking('replace')
    setNotice('')
    try {
      const uid = crypto.randomUUID()
      const path = `${item.owner_id}/${item.project_id}/${uid}-${file.name}`
      const { error: uploadErr } = await db.storage.from(BUCKET).upload(path, file)
      if (uploadErr) throw uploadErr

      let thumbPath = path
      try {
        const thumbBlob = await generateThumbnail(file)
        if (thumbBlob) {
          const tPath = `${item.owner_id}/${item.project_id}/thumbs/${uid}-thumb.jpg`
          const { error: thumbErr } = await db.storage.from(BUCKET).upload(tPath, thumbBlob)
          if (!thumbErr) thumbPath = tPath
        }
      } catch { /* thumbnail is a nice-to-have, not required */ }

      const { error: insertErr } = await db.from('items').insert({
        owner_id: item.owner_id,
        project_id: item.project_id,
        folder_id: item.folder_id,
        title: item.title ? `${item.title} (edited)` : 'Edited image',
        subject: item.subject,
        location: item.location,
        date_precise: item.date_precise,
        date_estimated_year: item.date_estimated_year,
        version_type: 'modified',
        parent_item_id: item.id,
        file_path: path,
        file_type: 'image',
        thumbnail_path: thumbPath,
        original_filename: file.name,
        tags: item.tags || [],
        image_quality: await estimateImageQuality(file).catch(() => null),
      })
      if (insertErr) throw insertErr
      onSaved?.()
      onClose()
    } catch (e) {
      setNotice(e.message || 'Could not save the edited file.')
    }
    setWorking('')
  }

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="lightbox"
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(20,20,17,0.94)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        zIndex: 60, padding: '16px 24px',
      }}
    >
      <div className="lightbox-toolbar" style={{
        alignSelf: 'stretch', flexShrink: 0, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end', marginBottom: 12,
      }}>
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); if (onAsk) onAsk(); else setAsking(true) }}
        >
          Ask AI
        </button>
        {item.file_type === 'image' && isTouchDevice() && (
          <button
            className="btn btn-outline"
            style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
            onClick={(e) => { e.stopPropagation(); handleSaveToGallery() }}
            disabled={!url || working === 'gallery'}
          >
            {working === 'gallery' ? 'Saving…' : 'Save to gallery'}
          </button>
        )}
        {item.file_type === 'image' && onEditImage && (
          <button
            className="btn btn-outline"
            style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
            onClick={(e) => { e.stopPropagation(); onEditImage(item) }}
          >
            Edit image
          </button>
        )}
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); handleDownload() }}
          disabled={!url || working === 'download'}
        >
          {working === 'download' ? 'Downloading…' : 'Download'}
        </button>
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); handleSend() }}
          disabled={!url || working === 'send'}
        >
          {working === 'send' ? 'Preparing…' : 'Send'}
        </button>
        {item.file_type !== 'video' && onSaved && (
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); replaceInputRef.current?.click() }}
          disabled={working === 'replace'}
        >
          {working === 'replace' ? 'Saving…' : 'Bring back edited photo'}
        </button>
        )}
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={e => { const f = e.target.files?.[0]; if (f) handleReplaceWithEditedFile(f); e.target.value = '' }}
        />
        {onEditMetadata && (
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); onEditMetadata(item) }}
        >
          Edit metadata
        </button>
        )}
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div className="lightbox-stage">
      {url && item.file_type === 'video' ? (
        <video
          src={url}
          controls
          autoPlay
          playsInline
          onClick={(e) => e.stopPropagation()}
          style={{ background: '#000' }}
        />
      ) : url ? (
        <img
          src={url}
          alt={item.title || ''}
          onClick={(e) => e.stopPropagation()}
          onLoad={(e) => setNatural({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
          // As large as the window allows, but no more than twice its own size,
          // so small clippings are easier to read without turning to mush.
          style={natural ? {
            width: `min(100cqw, ${(100 * natural.w / natural.h).toFixed(3)}cqh, ${natural.w * 2}px)`,
            aspectRatio: `${natural.w} / ${natural.h}`,
          } : undefined}
        />
      ) : (
        <p style={{ color: '#F2EEE4' }}>Loading…</p>
      )}
      </div>

      <p style={{ color: '#D8D2C2', margin: '12px 0 0', fontSize: 13.5, textAlign: 'center', flexShrink: 0 }}>
        {item.subject
          ? <><strong>{item.subject}</strong>{item.title ? ` — ${item.title}` : ''}</>
          : (item.title || 'Untitled item')}
      </p>
      {item.file_type !== 'video' && onSaved && (
        <p style={{ color: '#8C8A7E', margin: '4px 0 0', fontSize: 11.5, textAlign: 'center', flexShrink: 0 }}>
          Download, edit in your photo editor app, then use "Bring back edited photo" to save the result here as a new version.
        </p>
      )}
      {notice && <p style={{ color: '#D8D2C2', marginTop: 4, fontSize: 12.5 }}>{notice}</p>}

      {asking && (
        <AskAiModal
          heading={[item.subject, item.title].filter(Boolean).join(' — ') || 'Untitled item'}
          details={[
            ['Subject', item.subject],
            ['Title', item.title],
            ['Date', item.date_precise || (item.date_estimated_year ? `about ${item.date_estimated_year}` : '')],
            ['Location', item.location],
            ['Notes', item.notes],
            ['Text read from the image', item.ocr_text],
          ]}
          images={item.file_type === 'image' && item.file_path ? [{ path: item.file_path, label: 'This picture' }] : []}
          fields={[
            { key: 'subject', label: 'Subject', hint: 'the main person, place or thing shown', current: item.subject },
            { key: 'title', label: 'Title', hint: 'a short descriptive title', current: item.title },
            { key: 'date', label: 'Date', hint: 'YYYY-MM-DD if known exactly, otherwise about YYYY', kind: 'date', current: item.date_precise || (item.date_estimated_year ? `about ${item.date_estimated_year}` : '') },
            { key: 'location', label: 'Location', hint: 'place shown or place of publication', current: item.location },
            ...(item.file_type === 'image' ? [{ key: 'ocr', current: item.ocr_text }] : []),
          ]}
          notes={item.notes}
          applyLabel="Save to this entry"
          onApply={applyAnswer}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  )
}
