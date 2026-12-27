import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/db'

const FIELDS = [
  ['title', 'Title'],
  ['subject', 'Subject'],
  ['location', 'Location'],
  ['date_precise', 'Precise date'],
  ['date_estimated_year', 'Estimated year'],
  ['notes', 'Notes'],
  ['source_notes', 'Sources and accuracy'],
]

function Pane({ item, url }) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className={`version-badge ${item.version_type}`} style={{ marginBottom: 8, display: 'inline-block' }}>
        {item.version_type}
      </div>
      {item.file_type === 'image' && url ? (
        <img src={url} alt={item.title || ''} style={{ width: '100%', borderRadius: 6, background: '#D8D2C2', maxHeight: 320, objectFit: 'contain' }} />
      ) : (
        <div className="item-thumb-placeholder" style={{ borderRadius: 6 }}>{item.file_type || 'file'}</div>
      )}
      <p style={{ fontSize: 13, fontWeight: 600, margin: '8px 0 0' }}>{item.title || 'Untitled'}</p>
    </div>
  )
}

export default function VersionDiffModal({ itemA, itemB, onClose }) {
  const [urlA, setUrlA] = useState(null)
  const [urlB, setUrlB] = useState(null)

  useEffect(() => {
    if (itemA.file_path) getSignedUrl(itemA.file_path).then(setUrlA)
    if (itemB.file_path) getSignedUrl(itemB.file_path).then(setUrlB)
  }, [itemA.file_path, itemB.file_path])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 760 }}>
        <h3 className="serif">Compare versions</h3>

        <div style={{ display: 'flex', gap: 20, marginBottom: 18 }}>
          <Pane item={itemA} url={urlA} />
          <div style={{ width: 1, background: '#D8D2C2', flexShrink: 0 }} />
          <Pane item={itemB} url={urlB} />
        </div>

        <div style={{ border: '1px solid #D8D2C2', borderRadius: 6, overflow: 'hidden' }}>
          {FIELDS.map(([key, label]) => {
            const valA = itemA[key] || '—'
            const valB = itemB[key] || '—'
            const differs = valA !== valB
            return (
              <div key={key} style={{
                display: 'grid', gridTemplateColumns: '110px 1fr 1fr', gap: 10,
                padding: '7px 12px', fontSize: 12.5, borderBottom: '1px solid #D8D2C2',
                background: differs ? '#F7EFE7' : 'transparent',
              }}>
                <span style={{ color: '#52544B', fontWeight: 600 }}>{label}</span>
                <span>{valA}</span>
                <span>{valB}</span>
              </div>
            )
          })}
        </div>
        <p style={{ fontSize: 11, color: '#52544B', marginTop: 8 }}>Highlighted rows differ between the two versions.</p>

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
