import { useState } from 'react'

export default function OtherProjectsModal({ projects, itemCounts, onSelect, onClose }) {
  const [filter, setFilter] = useState('')

  const alphabetical = [...projects].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  const filtered = filter.trim()
    ? alphabetical.filter(p => (p.name || '').toLowerCase().includes(filter.trim().toLowerCase()))
    : alphabetical

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <h3 className="serif">Other projects</h3>
        <div className="field">
          <input
            autoFocus
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter by name…"
            style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #D8D2C2', background: '#FBF9F3', fontSize: 13 }}
          />
        </div>

        <ul className="project-list" style={{ maxHeight: 360, overflowY: 'auto' }}>
          {filtered.map(p => (
            <li key={p.id} className="project-item" onClick={() => onSelect(p.id)}>
              <span>{p.name}</span>
              <span className="count">{itemCounts[p.id] || 0}</span>
            </li>
          ))}
          {filtered.length === 0 && (
            <p style={{ fontSize: 12.5, color: 'var(--slate)', padding: '8px 4px' }}>No projects match.</p>
          )}
        </ul>

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
