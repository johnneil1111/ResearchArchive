import { useEffect, useMemo, useState } from 'react'
import { getThumbUrl } from '../lib/db'

function yearOf(item) {
  if (item.date_precise) return parseInt(item.date_precise.slice(0, 4), 10)
  if (item.date_estimated_year) return item.date_estimated_year
  return null
}

function TimelineThumb({ item }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    const path = item.thumbnail_path || (item.file_type === 'image' ? item.file_path : null)
    if (path) getThumbUrl(path).then(setUrl)
  }, [item.thumbnail_path, item.file_path, item.file_type])

  return url
    ? <img src={url} alt="" style={{ width: 56, height: 56, objectFit: 'contain', background: 'var(--line)', borderRadius: 5, flexShrink: 0 }} />
    : <div style={{ width: 56, height: 56, borderRadius: 5, background: 'var(--line)', flexShrink: 0 }} />
}

export default function TimelineView({ items, onItemClick }) {
  const groups = useMemo(() => {
    const byYear = new Map()
    for (const item of items) {
      const year = yearOf(item)
      const key = year ?? 'Undated'
      if (!byYear.has(key)) byYear.set(key, [])
      byYear.get(key).push(item)
    }
    const entries = Array.from(byYear.entries())
    entries.sort((a, b) => {
      if (a[0] === 'Undated') return 1
      if (b[0] === 'Undated') return -1
      return a[0] - b[0]
    })
    return entries
  }, [items])

  if (items.length === 0) {
    return <div className="empty-state">No items match here.</div>
  }

  return (
    <div>
      {groups.map(([year, yearItems]) => (
        <div key={year} style={{ marginBottom: 22 }}>
          <div style={{
            fontFamily: "'Source Serif 4', Georgia, serif", fontSize: 18, fontWeight: 600,
            borderBottom: '2px solid var(--rust)', paddingBottom: 4, marginBottom: 10,
          }}>
            {year}
            <span style={{ fontSize: 12, color: 'var(--slate)', fontFamily: 'inherit', fontWeight: 400, marginLeft: 8 }}>
              {yearItems.length} item{yearItems.length === 1 ? '' : 's'}
            </span>
          </div>
          {yearItems.map(item => (
            <div
              key={item.id}
              onClick={() => onItemClick(item)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px',
                borderRadius: 6, cursor: 'pointer', marginBottom: 4,
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--paper-raised)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              <TimelineThumb item={item} />
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{item.subject || item.title || 'Untitled item'}</p>
                {item.subject && item.title && <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--slate)' }}>{item.title}</p>}
                <div style={{ display: 'flex', gap: 8, marginTop: 3 }}>
                  <span className={`version-badge ${item.version_type}`}>{item.version_type}</span>
                  {item.date_precise && <span className="mono" style={{ fontSize: 11.5, color: 'var(--slate)' }}>{item.date_precise}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
