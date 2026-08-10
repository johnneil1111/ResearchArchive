import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

async function fetchAllSubjects() {
  let all = []
  let from = 0
  const pageSize = 1000
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data } = await supabase
      .from('items').select('subject')
      .not('subject', 'is', null)
      .range(from, from + pageSize - 1)
    if (!data || data.length === 0) break
    all = all.concat(data)
    if (data.length < pageSize) break
    from += pageSize
  }
  return all
}

export default function SubjectIndexModal({ onClose, onSelectSubject }) {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState([])
  const [filter, setFilter] = useState('')

  useEffect(() => {
    fetchAllSubjects().then(data => {
      const counts = new Map()
      for (const { subject } of data) {
        const key = subject.trim()
        if (!key) continue
        counts.set(key, (counts.get(key) || 0) + 1)
      }
      setRows(Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0])))
      setLoading(false)
    })
  }, [])

  const visible = filter
    ? rows.filter(([subject]) => subject.toLowerCase().includes(filter.toLowerCase()))
    : rows

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <h3 className="serif">Subject index</h3>
        <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
          Every subject used across your whole archive. Click one to see its items.
        </p>

        <input
          placeholder="Filter…"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', marginBottom: 12, fontSize: 13 }}
        />

        {loading ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>Loading…</p>
        ) : visible.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>No subjects match.</p>
        ) : (
          <div style={{ maxHeight: 360, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 6 }}>
            {visible.map(([subject, count]) => (
              <button
                key={subject}
                onClick={() => onSelectSubject(subject)}
                style={{
                  display: 'flex', justifyContent: 'space-between', width: '100%',
                  padding: '8px 12px', border: 'none', borderBottom: '1px solid var(--line)',
                  background: 'transparent', textAlign: 'left', fontSize: 13, cursor: 'pointer',
                }}
              >
                <span>{subject}</span>
                <span className="mono" style={{ color: 'var(--slate)' }}>{count}</span>
              </button>
            ))}
          </div>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
