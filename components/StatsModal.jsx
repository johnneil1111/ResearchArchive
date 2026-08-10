import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

async function fetchAllItemsForOwner() {
  let all = []
  let from = 0
  const pageSize = 1000
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data } = await supabase
      .from('items').select('id, project_id, version_type, file_type, date_precise, date_estimated_year')
      .range(from, from + pageSize - 1)
    if (!data || data.length === 0) break
    all = all.concat(data)
    if (data.length < pageSize) break
    from += pageSize
  }
  return all
}

function decadeOf(item) {
  const year = item.date_precise
    ? parseInt(item.date_precise.slice(0, 4), 10)
    : item.date_estimated_year
  if (!year || Number.isNaN(year)) return 'Undated'
  const decadeStart = Math.floor(year / 10) * 10
  return `${decadeStart}s`
}

function tally(items, keyFn) {
  const counts = {}
  for (const item of items) {
    const key = keyFn(item) || 'None'
    counts[key] = (counts[key] || 0) + 1
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])
}

function BarList({ rows, total, colorFn }) {
  const max = rows.length ? rows[0][1] : 1
  return (
    <div>
      {rows.map(([label, count]) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 7 }}>
          <span style={{ width: 130, fontSize: 12.5, flexShrink: 0, textAlign: 'right', color: 'var(--slate)' }}>
            {label}
          </span>
          <div style={{ flex: 1, background: 'var(--line)', borderRadius: 3, height: 14 }}>
            <div style={{
              width: `${(count / max) * 100}%`, height: '100%', borderRadius: 3,
              background: colorFn ? colorFn(label) : 'var(--rust)',
            }} />
          </div>
          <span className="mono" style={{ width: 60, fontSize: 12, flexShrink: 0 }}>
            {count} ({total ? Math.round((count / total) * 100) : 0}%)
          </span>
        </div>
      ))}
    </div>
  )
}

export default function StatsModal({ projects, onClose }) {
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState([])

  useEffect(() => {
    fetchAllItemsForOwner().then(data => { setItems(data); setLoading(false) })
  }, [])

  const projectNameById = Object.fromEntries(projects.map(p => [p.id, p.name]))
  const byProject = tally(items, i => projectNameById[i.project_id] || 'Unknown project')
  const byVersion = tally(items, i => i.version_type)
  const byFileType = tally(items, i => i.file_type)
  const byDecade = tally(items, decadeOf).sort((a, b) => {
    if (a[0] === 'Undated') return 1
    if (b[0] === 'Undated') return -1
    return parseInt(a[0]) - parseInt(b[0])
  })

  const versionColors = { original: 'var(--original, #2F5233)', cropped: 'var(--cropped, #B08D3E)', modified: 'var(--modified, #A8432E)' }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
        <h3 className="serif">Archive stats</h3>

        {loading ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>Loading…</p>
        ) : items.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>No items yet.</p>
        ) : (
          <>
            <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
              {items.length} item(s) across {projects.length} project(s).
            </p>

            <h4 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate)', marginTop: 22 }}>By project</h4>
            <BarList rows={byProject} total={items.length} />

            <h4 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate)', marginTop: 22 }}>By decade</h4>
            <BarList rows={byDecade} total={items.length} />

            <h4 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate)', marginTop: 22 }}>By version type</h4>
            <BarList rows={byVersion} total={items.length} colorFn={(label) => versionColors[label] || 'var(--rust)'} />

            <h4 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--slate)', marginTop: 22 }}>By file type</h4>
            <BarList rows={byFileType} total={items.length} />
          </>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
