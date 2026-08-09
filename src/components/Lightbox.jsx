import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/supabase'

export default function Lightbox({ item, preloadedUrl, onEditMetadata, onClose }) {
  const [url, setUrl] = useState(preloadedUrl || null)

  useEffect(() => {
    if (!preloadedUrl && item.file_path) getSignedUrl(item.file_path).then(setUrl)
  }, [item.file_path, preloadedUrl])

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
        position: 'absolute', top: 18, right: 22, display: 'flex', gap: 10,
      }}>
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
    </div>
  )
}
