import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/supabase'
import { shareOrDownloadFile, downloadFile } from '../lib/shareFile'

export default function Lightbox({ item, preloadedUrl, onEditMetadata, onEditImage, onClose }) {
  // The lightbox itself always shows the full-resolution original — thumbnail_path
  // is only ever used for the board grid, never here.
  const [url, setUrl] = useState(preloadedUrl || null)
  const [working, setWorking] = useState('') // '' | 'download' | 'send'
  const [notice, setNotice] = useState('')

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

  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(20,20,17,0.94)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        zIndex: 60, padding: 24,
      }}
    >
      <div style={{
        position: 'absolute', top: 18, right: 22, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '80vw',
      }}>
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
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={(e) => { e.stopPropagation(); onEditMetadata(item) }}
        >
          Edit metadata
        </button>
        <button
          className="btn btn-outline"
          style={{ background: 'transparent', color: '#F2EEE4', borderColor: '#F2EEE4' }}
          onClick={onClose}
        >
          Close
        </button>
      </div>

      {url ? (
        <img
          src={url}
          alt={item.title || ''}
          onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: '92vw', maxHeight: '84vh', objectFit: 'contain', borderRadius: 4 }}
        />
      ) : (
        <p style={{ color: '#F2EEE4' }}>Loading…</p>
      )}

      <p style={{ color: '#D8D2C2', marginTop: 14, fontSize: 13.5 }}>
        {item.title || 'Untitled item'}{item.subject ? ` — ${item.subject}` : ''}
      </p>
      {notice && <p style={{ color: '#D8D2C2', marginTop: 4, fontSize: 12.5 }}>{notice}</p>}
    </div>
  )
}
