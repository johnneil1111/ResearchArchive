import { useEffect, useMemo, useRef, useState } from 'react'
import { getThumbUrl } from '../lib/db'
import { lifeSpanShort, portraitFile, periodRange, periodLabel, periodDecades } from '../lib/biographies'

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')
}

function BiographyCard({ bio, onClick }) {
  const [url, setUrl] = useState(null)
  const [inView, setInView] = useState(false)
  const ref = useRef(null)
  const portrait = portraitFile(bio)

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
    if (inView && portrait?.file_path) getThumbUrl(portrait.file_path).then(u => { if (active) setUrl(u) })
    return () => { active = false }
  }, [inView, portrait?.file_path])

  const fileCount = (bio.biography_files || []).length
  const linkCount = bio.biography_items?.[0]?.count || 0
  const span = lifeSpanShort(bio)
  const period = periodLabel(bio)

  return (
    <div ref={ref} className="item-card bio-card" onClick={() => onClick(bio)}>
      {url ? (
        <img className="item-thumb bio-thumb" src={url} alt={bio.name} loading="lazy" />
      ) : (
        <div className="bio-initials">{initials(bio.name)}</div>
      )}
      <div className="item-body">
        <p className="item-title">{bio.name}</p>
        {bio.also_known_as && <p style={{ fontSize: 13, color: 'var(--slate)', margin: '0 0 5px' }}>aka {bio.also_known_as}</p>}
        <div className="item-meta-row">
          {span && <span className="mono">{span}</span>}
          {period && <span className="mono" title={bio.active_note || ''}>{period}</span>}
        </div>
        <div className="item-meta-row" style={{ fontSize: 12 }}>
          {[
            (bio.addresses || []).length > 0 && `${bio.addresses.length} address${bio.addresses.length === 1 ? '' : 'es'}`,
            fileCount > 0 && `${fileCount} file${fileCount === 1 ? '' : 's'}`,
            linkCount > 0 && `${linkCount} linked item${linkCount === 1 ? '' : 's'}`,
          ].filter(Boolean).join(' · ')}
        </div>
      </div>
    </div>
  )
}

const BIO_PROJECT_KEY = 'research-archive:biographies-project'

export default function BiographiesView({ biographies, projects = [], loading, error, onOpen, onNew, focus }) {
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState('name') // name | birth | updated
  // '' = all projects, 'none' = people with no project at all, otherwise a project id.
  // Remembered on this device, like the last project viewed.
  const [projectFilter, setProjectFilterState] = useState(() => {
    try { return localStorage.getItem(BIO_PROJECT_KEY) || '' } catch { return '' }
  })
  function setProjectFilter(v) {
    setProjectFilterState(v)
    try { localStorage.setItem(BIO_PROJECT_KEY, v) } catch { /* ignore */ }
  }
  // Arriving from a project's "People" button selects that project.
  useEffect(() => {
    if (focus?.projectId) setProjectFilter(focus.projectId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  // Relevant period filters: decade, and a From / To year range. A person
  // matches when their active period overlaps the range chosen.
  const [decadeFilter, setDecadeFilter] = useState('')
  const [fromFilter, setFromFilter] = useState('')
  const [toFilter, setToFilter] = useState('')
  const decades = useMemo(() => {
    const set = new Set()
    biographies.forEach(b => periodDecades(b).forEach(d => set.add(d)))
    return [...set].sort()
  }, [biographies])
  const inProject = (b, pid) => b.project_id === pid || (b.linked_project_ids || []).includes(pid)

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    let list = biographies
    if (projectFilter === 'none') {
      list = list.filter(b => !b.project_id && !(b.linked_project_ids || []).length)
    } else if (projectFilter && projects.some(p => p.id === projectFilter)) {
      list = list.filter(b => inProject(b, projectFilter))
    }
    if (decadeFilter === 'none') {
      list = list.filter(b => !periodRange(b))
    } else if (decadeFilter) {
      list = list.filter(b => periodDecades(b).includes(decadeFilter))
    }
    const fy = parseInt(fromFilter, 10), ty = parseInt(toFilter, 10)
    if (fy || ty) {
      list = list.filter(b => {
        const r = periodRange(b)
        if (!r) return false
        return (!fy || r[1] >= fy) && (!ty || r[0] <= ty)
      })
    }
    if (q) {
      list = list.filter(b =>
        [b.name, b.also_known_as, b.place_of_birth, b.place_of_death, b.notes, b.source_notes, b.active_note, ...(b.tags || []),
          ...(b.addresses || []).map(a => a.address)]
          .filter(Boolean).some(v => v.toLowerCase().includes(q))
      )
    }
    const birthKey = b => b.date_of_birth || (b.birth_year_estimated ? `${b.birth_year_estimated}` : '9999')
    const nameKey = b => (b.sort_name || b.name || '').toLowerCase()
    return [...list].sort((a, b) => {
      if (sort === 'birth') return birthKey(a) < birthKey(b) ? -1 : birthKey(a) > birthKey(b) ? 1 : 0
      if (sort === 'period') {
        const pa = periodRange(a)?.[0] ?? 9999, pb = periodRange(b)?.[0] ?? 9999
        if (pa !== pb) return pa - pb
      }
      if (sort === 'updated') return a.updated_at < b.updated_at ? 1 : -1
      return nameKey(a).localeCompare(nameKey(b), 'en-GB', { numeric: true, sensitivity: 'base' })
    })
  }, [biographies, filter, sort, projectFilter, projects, decadeFilter, fromFilter, toFilter])

  return (
    <>
      <div className="board-header">
        <div>
          <h2 className="serif">People</h2>
          <p>People in your research — with or without photos. Attach files to a person and link them to archive items.</p>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={onNew}>+ New person</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
        <input
          value={filter}
          onChange={e => setFilter(e.target.value)}
          placeholder="Filter by name, place, address, notes…"
          style={{ flex: 1, minWidth: 220, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }}
        />
        <select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}
          title="Shows people whose main project is this one, or who are linked to items in it"
          style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13, maxWidth: '100%' }}>
          <option value="">All projects</option>
          {projects.map(p => {
            const n = biographies.filter(b => inProject(b, p.id)).length
            return <option key={p.id} value={p.id}>{p.name} ({n})</option>
          })}
          <option value="none">Not in any project</option>
        </select>
        <select value={decadeFilter} onChange={e => setDecadeFilter(e.target.value)} title="Relevant period: decade active"
          style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }}>
          <option value="">Any decade</option>
          {decades.map(d => <option key={d} value={d}>{d}</option>)}
          <option value="none">No period set</option>
        </select>
        <input type="number" value={fromFilter} onChange={e => setFromFilter(e.target.value)} placeholder="Active from"
          title="Relevant period: active in or after this year"
          style={{ width: 110, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }} />
        <input type="number" value={toFilter} onChange={e => setToFilter(e.target.value)} placeholder="Active to"
          title="Relevant period: active in or before this year"
          style={{ width: 110, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }} />
        <select value={sort} onChange={e => setSort(e.target.value)}
          style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--paper-raised)', fontSize: 13 }}>
          <option value="name">Sort: name A–Z</option>
          <option value="birth">Sort: year of birth</option>
          <option value="period">Sort: relevant period</option>
          <option value="updated">Sort: recently edited</option>
        </select>
      </div>

      {error && <div className="login-error">{error}</div>}
      {loading ? (
        <p className="mono" style={{ fontSize: 12.5 }}>Loading…</p>
      ) : shown.length === 0 ? (
        <div className="empty-state">
          {biographies.length === 0 ? 'No people yet — add your first person.' : 'No people match these filters.'}
        </div>
      ) : (
        <div className="board">
          {shown.map(b => <BiographyCard key={b.id} bio={b} onClick={onOpen} />)}
        </div>
      )}
    </>
  )
}
