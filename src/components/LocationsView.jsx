import { useEffect, useMemo, useRef, useState } from 'react'
import { getThumbUrl } from '../lib/db'
import { datesShort, locationPhoto } from '../lib/locations'

function initials(name) {
  return (name || '?').replace(/^the\s+/i, '').split(/\s+/).filter(w => /\w/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('')
}

function LocationCard({ loc, onClick }) {
  const [url, setUrl] = useState(null)
  const [inView, setInView] = useState(false)
  const ref = useRef(null)
  const photo = locationPhoto(loc)

  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) { setInView(true); observer.disconnect() } },
      { rootMargin: '400px' }
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let active = true
    if (inView && photo?.file_path) getThumbUrl(photo.file_path).then(u => { if (active) setUrl(u) })
    return () => { active = false }
  }, [inView, photo?.file_path])

  const fileCount = (loc.location_files || []).length
  const linkCount = loc.location_items?.[0]?.count || 0
  const dates = datesShort(loc)

  return (
    <div ref={ref} className="item-card bio-card" onClick={() => onClick(loc)}>
      {url ? (
        <img className="item-thumb bio-thumb" src={url} alt={loc.name} loading="lazy" />
      ) : (
        <div className="bio-initials">{initials(loc.name)}</div>
      )}
      <div className="item-body">
        <p className="item-title">{loc.name}</p>
        {loc.address && <p style={{ fontSize: 13, color: 'var(--slate)', margin: '0 0 5px' }}>{loc.address}</p>}
        <div className="item-meta-row">
          {[loc.area, loc.place_type].filter(Boolean).join(' · ')}
        </div>
        {dates && <div className="item-meta-row"><span className="mono">{dates}</span></div>}
        <div className="item-meta-row" style={{ fontSize: 12 }}>
          {[
            fileCount > 0 && `${fileCount} photo${fileCount === 1 ? '' : 's'}`,
            linkCount > 0 && `${linkCount} linked item${linkCount === 1 ? '' : 's'}`,
          ].filter(Boolean).join(' · ')}
        </div>
      </div>
    </div>
  )
}

const LOC_PROJECT_KEY = 'research-archive:locations-project'
const selectStyle = { padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13, maxWidth: '100%' }

export default function LocationsView({ locations, projects = [], loading, error, onOpen, onNew, focus }) {
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('name') // area | name | updated
  const [areaFilter, setAreaFilter] = useState('')
  const [projectFilter, setProjectFilterState] = useState(() => {
    try { return localStorage.getItem(LOC_PROJECT_KEY) || '' } catch { return '' }
  })
  function setProjectFilter(v) {
    setProjectFilterState(v)
    try { localStorage.setItem(LOC_PROJECT_KEY, v) } catch { /* ignore */ }
  }
  // Arriving from a project's "Locations" button selects that project.
  useEffect(() => {
    if (focus?.projectId) { setProjectFilter(focus.projectId); setAreaFilter('') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  const inProject = (l, pid) => l.project_id === pid || (l.linked_project_ids || []).includes(pid)

  const areas = useMemo(() => {
    const seen = new Map()
    for (const l of locations) if (l.area && !seen.has(l.area)) seen.set(l.area, l.sort_order ?? 0)
    return [...seen.keys()]
  }, [locations])

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    let list = locations
    if (projectFilter === 'none') {
      list = list.filter(l => !l.project_id && !(l.linked_project_ids || []).length)
    } else if (projectFilter && projects.some(p => p.id === projectFilter)) {
      list = list.filter(l => inProject(l, projectFilter))
    }
    if (areaFilter) list = list.filter(l => l.area === areaFilter)
    if (q) {
      list = list.filter(l =>
        [l.name, l.also_known_as, l.address, l.area, l.place_type, l.status, l.notes, l.source_notes, ...(l.tags || [])]
          .filter(Boolean).some(v => v.toLowerCase().includes(q))
      )
    }
    const nameKey = l => (l.sort_name || l.name || '').toLowerCase()
    return [...list].sort((a, b) => {
      if (sort === 'updated') return a.updated_at < b.updated_at ? 1 : -1
      if (sort === 'area') {
        const oa = a.sort_order ?? 1e9, ob = b.sort_order ?? 1e9
        if (oa !== ob) return oa - ob
      }
      return nameKey(a).localeCompare(nameKey(b), 'en-GB', { numeric: true, sensitivity: 'base' })
    })
  }, [locations, filter, sort, areaFilter, projectFilter, projects])

  return (
    <>
      <div className="board-header">
        <div>
          <h2 className="serif">Locations</h2>
          <p>Places in your research — pubs, theatres, streets and buildings — with photos, descriptions and linked archive items.</p>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={onNew}>+ New location</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
        <input
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter by name, address, area, description…"
          style={{ flex: 1, minWidth: 220, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }}
        />
        {areas.length > 0 && (
          <select value={areaFilter} onChange={e => setAreaFilter(e.target.value)} style={selectStyle}>
            <option value="">All areas</option>
            {areas.map(a => <option key={a} value={a}>{a} ({locations.filter(l => l.area === a).length})</option>)}
          </select>
        )}
        <select value={projectFilter} onChange={e => setProjectFilter(e.target.value)} style={selectStyle}
          title="Shows locations whose main project is this one, or which are linked to items in it">
          <option value="">All projects</option>
          {projects.map(p => {
            const n = locations.filter(l => inProject(l, p.id)).length
            return n > 0 ? <option key={p.id} value={p.id}>{p.name} ({n})</option> : null
          })}
          <option value="none">Not in any project</option>
        </select>
        <select value={sort} onChange={e => setSort(e.target.value)} style={selectStyle}>
          <option value="name">Sort: name A–Z</option>
          <option value="area">Sort: by area (book order)</option>
          <option value="updated">Sort: recently edited</option>
        </select>
      </div>

      {error && <div className="login-error">{error}</div>}
      {loading ? (
        <p className="mono" style={{ fontSize: 12.5 }}>Loading…</p>
      ) : shown.length === 0 ? (
        <div className="empty-state">
          {locations.length === 0 ? 'No locations yet — add your first place.' : 'No locations match these filters.'}
        </div>
      ) : (
        <div className="board">
          {shown.map(l => <LocationCard key={l.id} loc={l} onClick={onOpen} />)}
        </div>
      )}
    </>
  )
}
