import { useState } from 'react'

/**
 * A small textarea with an "Expand" button that opens the same value in a
 * much larger, full-screen-ish editable overlay — both are the same
 * controlled value, so typing in either place updates the same state, and
 * there's nothing separate to "save" here beyond the item's own Save button.
 */
export default function ExpandableTextField({ label, value, onChange, minHeight = 90, placeholder }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="field">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <label style={{ flex: 1 }}>{label}</label>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          style={{ fontSize: 11, color: '#52544B', background: 'none', border: 'none', cursor: 'pointer', padding: '0 0 4px', whiteSpace: 'nowrap' }}
        >
          Expand ⤢
        </button>
      </div>
      <textarea value={value} onChange={e => onChange(e.target.value)} style={{ minHeight }} placeholder={placeholder} />

      {expanded && (
        <div className="modal-backdrop" onClick={() => setExpanded(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640, width: '92vw' }}>
            <h3 className="serif">{label}</h3>
            <textarea
              autoFocus
              value={value}
              onChange={e => onChange(e.target.value)}
              style={{ minHeight: '55vh', width: '100%', fontSize: 15 }}
              placeholder={placeholder}
            />
            <div className="modal-actions">
              <div />
              <button className="btn" onClick={() => setExpanded(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
