import { useEffect, useState } from 'react'
import { fetchSharedContent } from '../lib/shareLinks'

export default function SharedView({ token }) {
  const [state, setState] = useState('loading') // loading | ok | notfound
  const [share, setShare] = useState(null)

  useEffect(() => {
    fetchSharedContent(token)
      .then(data => {
        if (!data) { setState('notfound'); return }
        setShare(data)
        setState('ok')
      })
      .catch(() => setState('notfound'))
  }, [token])

  if (state === 'loading') {
    return <div className="login-screen"><p style={{ color: 'var(--slate)' }}>Loading…</p></div>
  }

  if (state === 'notfound') {
    return (
      <div className="login-screen">
        <div className="login-box" style={{ textAlign: 'center' }}>
          <h1 className="serif">Link not found</h1>
          <p>This share link has expired, or never existed.</p>
        </div>
      </div>
    )
  }

  const items = share.payload?.items || []

  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper)', padding: '32px 24px' }}>
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <h1 className="serif" style={{ fontSize: 26, marginBottom: 4 }}>{share.title}</h1>
        <p style={{ color: 'var(--slate)', fontSize: 13, marginBottom: 24 }}>
          Shared read-only view — {items.length} item(s). Expires {new Date(share.expires_at).toLocaleDateString()}.
        </p>

        <div className="board">
          {items.map((item, i) => (
            <div className="item-card" key={i} style={{ cursor: 'default' }}>
              {item.fileType === 'image' && item.fileUrl ? (
                <img className="item-thumb" src={item.fileUrl} alt={item.title} />
              ) : item.fileUrl ? (
                <a href={item.fileUrl} target="_blank" rel="noreferrer" className="item-thumb-placeholder" style={{ display: 'flex' }}>
                  Open {item.fileType}
                </a>
              ) : (
                <div className="item-thumb-placeholder">{item.fileType || 'file'}</div>
              )}
              <div className="item-body">
                <p className="item-title">{item.title}</p>
                {item.subject && <p style={{ fontSize: 13.5, color: 'var(--slate)', margin: '0 0 5px' }}>{item.subject}</p>}
                <div className="item-meta-row">
                  <span className={`version-badge ${item.versionType}`}>{item.versionType}</span>
                  {item.date && <span className="mono">{item.date}</span>}
                </div>
                {item.location && <div className="item-meta-row">{item.location}</div>}
                {item.notes && <p style={{ fontSize: 12.5, color: 'var(--slate)', marginTop: 6 }}>{item.notes}</p>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
