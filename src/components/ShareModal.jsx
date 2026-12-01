import { useState } from 'react'
import { createShareText } from '../lib/shareLinks'

export default function ShareModal({ items, defaultTitle, onClose }) {
  const [expiryKey, setExpiryKey] = useState('30d')
  const [working, setWorking] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate() {
    setWorking(true)
    setError('')
    try {
      setResult(await createShareText({
        title: defaultTitle,
        items,
        expiryKey,
        onProgress: (i, total) => setProgress(`Preparing ${i} / ${total}…`),
      }))
    } catch (e) {
      setError(e.message || 'Could not create the links.')
    }
    setWorking(false)
    setProgress('')
  }

  function handleCopy() {
    navigator.clipboard.writeText(result.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <h3 className="serif">Share {items.length > 1 ? `${items.length} items` : 'item'}</h3>
        <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
          Makes a view-only OneDrive link for each item’s file and puts the details together as text
          to paste into an email or message. Anyone with a link can open that file — nothing else in
          your archive. You can remove a link later from the file’s “Manage access” in OneDrive.
        </p>

        {!result ? (
          <>
            <div className="field">
              <label>Links expire after</label>
              <select value={expiryKey} onChange={e => setExpiryKey(e.target.value)} disabled={working}>
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="90d">90 days</option>
                <option value="never">Don’t expire</option>
              </select>
            </div>
            {working && <p className="mono" style={{ fontSize: 12.5 }}>{progress}</p>}
            {error && <div className="login-error">{error}</div>}
            <button className="btn" onClick={handleCreate} disabled={working}>
              {working ? 'Creating…' : 'Create links'}
            </button>
          </>
        ) : (
          <>
            <div className="field">
              <label>Ready to paste</label>
              <textarea readOnly value={result.text} style={{ minHeight: 180 }} onClick={e => e.target.select()} />
            </div>
            {!result.expiryHonoured && (
              <p style={{ fontSize: 12, color: 'var(--rust)' }}>
                Your OneDrive plan doesn’t allow expiry dates on links, so these links don’t expire.
              </p>
            )}
            <button className="btn" onClick={handleCopy}>{copied ? 'Copied!' : 'Copy text'}</button>
          </>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>{result ? 'Done' : 'Cancel'}</button>
        </div>
      </div>
    </div>
  )
}
