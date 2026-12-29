import { useEffect, useMemo, useRef, useState } from 'react'
import '../documents.css'
import { getThumbUrl } from '../lib/db'
import {
  DOC_TYPES, formatSize, docDateLabel, openDocument, loadAllTexts, cachedText,
  searchTerms, metadataText, snippet,
} from '../lib/documents'

const FILTER_KEY = 'research-archive:document-filters'

export const DEFAULT_DOC_FILTERS = {
  q: '', inside: false, project: '', fileType: '', docType: '', tag: '',
  dateFrom: '', dateTo: '', sort: 'subject-asc',
}

const SORTS = [
  ['added-desc', 'Newest added'],
  ['added-asc', 'Oldest added'],
  ['subject-asc', 'Subject A–Z'],
  ['title-asc', 'Title A–Z'],
  ['author-asc', 'Author A–Z'],
  ['date-asc', 'Date, earliest first'],
  ['date-desc', 'Date, latest first'],
  ['size-desc', 'Largest first'],
]

const control = {
  padding: '7px 9px', borderRadius: 5, border: '1px solid var(--line)',
  background: 'var(--paper)', color: 'var(--ink)', fontSize: 13, fontFamily: 'inherit',
}

function loadFilters() {
  try { return { ...DEFAULT_DOC_FILTERS, ...JSON.parse(localStorage.getItem(FILTER_KEY) || '{}') } }
  catch { return DEFAULT_DOC_FILTERS }
}

function inDateRange(d, from, to) {
  if (!from && !to) return true
  if (d.date_precise) {
    return (!from || d.date_precise >= from) && (!to || d.date_precise <= to)
  }
  if (d.date_estimated_year) {
    const y = d.date_estimated_year
    return (!from || y >= +from.slice(0, 4)) && (!to || y <= +to.slice(0, 4))
  }
  return false
}

const sortKey = {
  added: d => d.created_at || '',
  subject: d => (d.subject || d.title || '').toLowerCase(),
  title: d => (d.title || '').toLowerCase(),
  author: d => (d.author || '').toLowerCase(),
  date: d => d.date_precise || (d.date_estimated_year ? String(d.date_estimated_year) : ''),
  size: d => d.file_size || 0,
}

function FileBadge({ type }) {
  return <span className={`doc-badge doc-badge-${type}`}>{type === 'pdf' ? 'PDF' : 'W'}</span>
}

/** The document's cover photo with a small file-type label, or just the label if it has none. */
function DocCover({ doc }) {
  const [url, setUrl] = useState(null)
  const [inView, setInView] = useState(false)
  const ref = useRef(null)
  const path = doc.cover_path

  useEffect(() => {
    if (!path || !ref.current) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) { setInView(true); observer.disconnect() } },
      { rootMargin: '400px' }
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [path])

  useEffect(() => {
    let active = true
    setUrl(null)
    if (inView && path) getThumbUrl(path).then(u => { if (active) setUrl(u) })
    return () => { active = false }
  }, [inView, path])

  if (!path) return <FileBadge type={doc.file_type} />
  return (
    <div ref={ref} className="doc-cover">
      {url && <img src={url} alt="" loading="lazy" onError={() => setUrl(null)} />}
      <FileBadge type={doc.file_type} />
    </div>
  )
}

export default function DocumentLibraryView({ documents, projects, projectNames, focusProjectId, onOpen, onAdd }) {
  const [filters, setFiltersState] = useState(() => {
    // Always opens sorted Subject A–Z; other filters are remembered.
    const f = { ...loadFilters(), sort: 'subject-asc' }
    return focusProjectId ? { ...f, project: focusProjectId } : f
  })
  const [textProgress, setTextProgress] = useState(null) // null | { done, total }
  const [textsReady, setTextsReady] = useState(0) // bumps when texts finish loading

  // Arriving from a project's "Documents" button selects that project.
  useEffect(() => {
    if (focusProjectId) setFilters({ ...filters, project: focusProjectId })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusProjectId])

  function setFilters(next) {
    setFiltersState(next)
    try { localStorage.setItem(FILTER_KEY, JSON.stringify({ ...next, q: '' })) } catch { /* ignore */ }
  }
  const set = (patch) => setFilters({ ...filters, ...patch })

  const terms = useMemo(() => searchTerms(filters.q), [filters.q])

  // Searching inside documents needs their text: fetch it once, then it's kept on this device.
  useEffect(() => {
    if (!filters.inside || !terms.length) return
    let cancelled = false
    const withText = documents.filter(d => d.text_path)
    setTextProgress({ done: 0, total: withText.length })
    loadAllTexts(documents, (done, total) => { if (!cancelled) setTextProgress({ done, total }) })
      .then(() => { if (!cancelled) { setTextProgress(null); setTextsReady(n => n + 1) } })
    return () => { cancelled = true }
  }, [filters.inside, terms.length > 0, documents])

  const tagOptions = useMemo(() => [...new Set(documents.flatMap(d => d.tags || []))].sort(), [documents])
  const typeOptions = useMemo(() => [...new Set([...DOC_TYPES, ...documents.map(d => d.doc_type).filter(Boolean)])], [documents])

  const shown = useMemo(() => {
    let list = documents
    if (filters.project === 'none') list = list.filter(d => !(d.project_ids || []).length)
    else if (filters.project) list = list.filter(d => (d.project_ids || []).includes(filters.project))
    if (filters.fileType) list = list.filter(d => d.file_type === filters.fileType)
    if (filters.docType) list = list.filter(d => d.doc_type === filters.docType)
    if (filters.tag.trim()) {
      const t = filters.tag.trim().toLowerCase()
      list = list.filter(d => (d.tags || []).some(x => x.toLowerCase().includes(t)))
    }
    list = list.filter(d => inDateRange(d, filters.dateFrom, filters.dateTo))

    let snippets = {}
    if (terms.length) {
      list = list.filter(d => {
        const meta = metadataText(d, projectNames)
        const body = filters.inside ? cachedText(d).toLowerCase() : ''
        const ok = terms.every(t => meta.includes(t) || body.includes(t))
        if (ok && filters.inside) {
          const s = snippet(cachedText(d), terms.filter(t => !meta.includes(t)))
          if (s) snippets[d.id] = s
        }
        return ok
      })
    }

    const [field, dir] = filters.sort.split('-')
    const key = sortKey[field] || sortKey.added
    const sorted = [...list].sort((a, b) => {
      const ka = key(a), kb = key(b)
      if (ka === kb) return 0
      if (ka === '' || ka === 0) return 1 // blanks last
      if (kb === '' || kb === 0) return -1
      return (ka < kb ? -1 : 1) * (dir === 'desc' ? -1 : 1)
    })
    return { list: sorted, snippets }
  }, [documents, filters, terms, projectNames, textsReady])

  const isDefault = Object.keys(DEFAULT_DOC_FILTERS).every(k => filters[k] === DEFAULT_DOC_FILTERS[k])

  return (
    <>
      <div className="board-header">
        <div>
          <h2 className="serif">Document library</h2>
          <p>Larger Word and PDF documents, linked to your projects. Their text is searchable.</p>
        </div>
        <div className="header-actions">
          <button className="btn" onClick={onAdd}>+ Add documents</button>
        </div>
      </div>

      <div className="doc-search">
        <input
          value={filters.q}
          onChange={e => set({ q: e.target.value })}
          placeholder="Search title, subject, author, notes, tags…"
          className="doc-search-input"
        />
        <label className="doc-inside">
          <input type="checkbox" checked={filters.inside} onChange={e => set({ inside: e.target.checked })} />
          Search inside documents
        </label>
      </div>

      <div className="filter-bar" style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
        padding: '10px 0', marginBottom: 12, borderBottom: '1px solid var(--line)',
      }}>
        <select value={filters.project} onChange={e => set({ project: e.target.value })} style={{ ...control, minWidth: 160 }}>
          <option value="">All projects</option>
          {projects.map(p => {
            const n = documents.filter(d => (d.project_ids || []).includes(p.id)).length
            return <option key={p.id} value={p.id}>{p.name} ({n})</option>
          })}
          <option value="none">Not in any project</option>
        </select>
        <select value={filters.fileType} onChange={e => set({ fileType: e.target.value })} style={control}>
          <option value="">Word and PDF</option>
          <option value="word">Word only</option>
          <option value="pdf">PDF only</option>
        </select>
        <select value={filters.docType} onChange={e => set({ docType: e.target.value })} style={control}>
          <option value="">Any type</option>
          {typeOptions.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <input list="doc-tag-options" placeholder="Tag contains…" value={filters.tag}
          onChange={e => set({ tag: e.target.value })} style={{ ...control, width: 130 }} />
        <datalist id="doc-tag-options">{tagOptions.map(t => <option key={t} value={t} />)}</datalist>
        <span style={{ fontSize: 12, color: 'var(--slate)' }}>Dated</span>
        <input type="date" value={filters.dateFrom} onChange={e => set({ dateFrom: e.target.value })} style={control} />
        <span style={{ fontSize: 12, color: 'var(--slate)' }}>to</span>
        <input type="date" value={filters.dateTo} onChange={e => set({ dateTo: e.target.value })} style={control} />
        <select value={filters.sort} onChange={e => set({ sort: e.target.value })} style={control}>
          {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--slate)', marginLeft: 'auto' }}>
          {shown.list.length} of {documents.length} shown
        </span>
        {!isDefault && (
          <button className="btn-outline btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setFilters(DEFAULT_DOC_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>

      {textProgress && (
        <p className="mono" style={{ fontSize: 12, color: 'var(--slate)', margin: '0 0 10px' }}>
          Reading document text {textProgress.done} / {textProgress.total}… (only needed the first time on this device)
        </p>
      )}

      {documents.length === 0 ? (
        <div className="empty-state">No documents yet — add your first Word or PDF document.</div>
      ) : shown.list.length === 0 ? (
        <div className="empty-state">No documents match these filters.</div>
      ) : (
        <div className="doc-list">
          {shown.list.map(d => (
            <div key={d.id} className="doc-row" onClick={() => onOpen(d)}>
              <DocCover doc={d} />
              <div className="doc-main">
                <p className="doc-subject">{d.subject || d.title || 'Untitled document'}</p>
                {d.subject && d.title && <p className="doc-title">{d.title}</p>}
                <p className="doc-meta">
                  {[d.author, docDateLabel(d), d.doc_type,
                    d.page_count ? `${d.page_count} page${d.page_count === 1 ? '' : 's'}` : null,
                    formatSize(d.file_size)].filter(Boolean).join(' · ')}
                </p>
                {((d.project_ids || []).length > 0 || (d.tags || []).length > 0) && (
                  <div className="doc-chips">
                    {(d.project_ids || []).map(id => projectNames[id] && <span key={id} className="doc-chip doc-chip-project">{projectNames[id]}</span>)}
                    {(d.tags || []).map(t => <span key={t} className="doc-chip">{t}</span>)}
                  </div>
                )}
                {shown.snippets[d.id] && <p className="doc-snippet">{shown.snippets[d.id]}</p>}
              </div>
              <button className="btn btn-outline doc-open" onClick={(e) => { e.stopPropagation(); openDocument(d) }}>Open</button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
