import { useState } from 'react'
import { createShareLink } from '../lib/shareLinks'

export default function ShareModal({ ownerId, items, defaultTitle, onClose }) {
  const [expiryKey, setExpiryKey] = useState('30d')
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState('')
  const [link, setLink] = useState(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate() {
    setWorking(true)
    setError('')
    try {
      const url = await createShareLink({
        ownerId,
        title: defaultTitle,
        items,
        expiryKey,
        onProgress: (i, total) => setProgress(`Preparing ${i} / ${total}…`),
      })
      setLink(url)
    } catch (e) {
      setError(e.message || 'Could not create the share link.')
    }
    setWorking(false)
    setProgress('')
  }

  function handleCopy() {
    navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <h3 className="serif">Share {items.length > 1 ? `${items.length} items` : 'item'}</h3>
        <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
          Creates a read-only link — no account needed to view it. Anyone with
          the link can see these items' details and photos until it expires.
        </p>

        {!link ? (
          <>
            <div className="field">
              <label>Link expires after</label>
              <select value={expiryKey} onChange={e => setExpiryKey(e.target.value)} disabled={working}>
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="90d">90 days</option>
              </select>
            </div>
            {working && <p className="mono" style={{ fontSize: 12.5 }}>{progress}</p>}
            {error && <div className="login-error">{error}</div>}
            <button className="btn" onClick={handleCreate} disabled={working}>
              {working ? 'Creating…' : 'Create link'}
            </button>
          </>
        ) : (
          <>
            <div className="field">
              <label>Share link</label>
              <input readOnly value={link} onClick={e => e.target.select()} />
            </div>
            <button className="btn" onClick={handleCopy}>{copied ? 'Copied!' : 'Copy link'}</button>
          </>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>{link ? 'Done' : 'Cancel'}</button>
        </div>
      </div>
    </div>
  )
}
