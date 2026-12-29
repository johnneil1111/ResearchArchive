import { useEffect, useState } from 'react'
import { getThumbUrl } from '../lib/db'

/**
 * The cover photo box at the top of the Document and Location windows.
 * `path` is the stored picture; `pendingFile` is one chosen but not yet
 * uploaded (a new location has nowhere to put it until it's saved).
 */
export default function CoverPhotoField({ path, pendingFile, busy, onChoose, onRemove, onView, hint }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    setUrl(null)
    if (pendingFile) {
      const objectUrl = URL.createObjectURL(pendingFile)
      setUrl(objectUrl)
      return () => URL.revokeObjectURL(objectUrl)
    }
    if (!path) return
    let active = true
    getThumbUrl(path).then(u => { if (active) { setUrl(u); setFailed(!u) } })
    return () => { active = false }
  }, [path, pendingFile])

  const has = Boolean(path || pendingFile)

  function choose(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) onChoose(file)
  }

  return (
    <div className="field">
      <label>Cover photo</label>
      <div className="cover-field">
        <div className="cover-preview" onClick={has && onView ? onView : undefined}
          style={has && onView ? { cursor: 'pointer' } : undefined} title={has && onView ? 'Open full size' : undefined}>
          {has && url && !failed
            ? <img src={url} alt="Cover" onError={() => setFailed(true)} />
            : <span>{!has ? 'No cover photo' : failed ? 'Preview not available' : 'Loading…'}</span>}
        </div>
        <div className="cover-actions">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <label className={`btn btn-outline cover-choose ${busy ? 'is-busy' : ''}`}>
              {busy ? 'Working…' : has ? 'Change cover photo' : '+ Add cover photo'}
              <input type="file" accept="image/*" onChange={choose} disabled={busy} aria-label="Choose a cover photo" />
            </label>
            {has && onRemove && (
              <button type="button" className="btn btn-outline cover-remove" onClick={onRemove} disabled={busy}>Remove</button>
            )}
          </div>
          {hint && <p className="cover-hint">{hint}</p>}
        </div>
      </div>
    </div>
  )
}
