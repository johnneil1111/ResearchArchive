export const DEFAULT_FILTERS = {
  versionType: '',
  fileType: '',
  tag: '',
  dateFrom: '',
  dateTo: '',
  hasLink: '',
  sortField: 'subject',
  sortDir: 'asc',
}

const selectStyle = {
  padding: '7px 9px', borderRadius: 5, border: '1px solid var(--line)',
  background: 'var(--paper)', color: 'var(--ink)', fontSize: 13, fontFamily: 'inherit',
}

const SORT_OPTIONS = [
  ['manual', 'asc', 'Manual order (drag to arrange)'],
  ['created', 'desc', 'Newest added'],
  ['created', 'asc', 'Oldest added'],
  ['title', 'asc', 'Title A–Z'],
  ['title', 'desc', 'Title Z–A'],
  ['subject', 'asc', 'Subject A–Z'],
  ['subject', 'desc', 'Subject Z–A'],
  ['date', 'asc', 'Date, earliest first'],
  ['date', 'desc', 'Date, latest first'],
]

function isDefault(filters) {
  return Object.keys(DEFAULT_FILTERS).every(k => filters[k] === DEFAULT_FILTERS[k])
}

export default function FilterBar({
  filters, onChange, tagOptions, savedViews, activeViewId, onApplyView, onSaveView, onDeleteView,
  shownCount, totalCount, onPrint,
}) {
  function set(patch) { onChange({ ...filters, ...patch }) }

  function handleSortChange(e) {
    const [field, dir] = e.target.value.split('|')
    set({ sortField: field, sortDir: dir })
  }

  function handleSaveView() {
    const name = window.prompt('Name this view:')
    if (name && name.trim()) onSaveView(name.trim())
  }

  return (
    <div className="filter-bar" style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
      padding: '10px 0', marginBottom: 4, borderBottom: '1px solid var(--line)',
    }}>
      <select
        value={activeViewId || ''}
        onChange={e => onApplyView(e.target.value || null)}
        style={{ ...selectStyle, minWidth: 150 }}
      >
        <option value="">Custom filter</option>
        {savedViews.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>

      <select value={filters.versionType} onChange={e => set({ versionType: e.target.value })} style={selectStyle}>
        <option value="">Any version</option>
        <option value="original">Original</option>
        <option value="cropped">Cropped</option>
        <option value="modified">Modified</option>
      </select>

      <select value={filters.fileType} onChange={e => set({ fileType: e.target.value })} style={selectStyle}>
        <option value="">Any file type</option>
        <option value="image">Image</option>
        <option value="pdf">PDF</option>
        <option value="text">Text</option>
        <option value="other">Other</option>
      </select>

      <input
        list="tag-options"
        placeholder="Tag contains…"
        value={filters.tag}
        onChange={e => set({ tag: e.target.value })}
        style={{ width: 130, padding: '7px 9px', borderRadius: 5, border: '1px solid var(--line)', fontSize: 13 }}
      />
      <datalist id="tag-options">
        {tagOptions.map(t => <option key={t} value={t} />)}
      </datalist>

      <span style={{ fontSize: 12, color: 'var(--slate)' }}>Dated</span>
      <input type="date" value={filters.dateFrom} onChange={e => set({ dateFrom: e.target.value })} style={{ padding: '6px 8px', borderRadius: 5, border: '1px solid var(--line)' }} />
      <span style={{ fontSize: 12, color: 'var(--slate)' }}>to</span>
      <input type="date" value={filters.dateTo} onChange={e => set({ dateTo: e.target.value })} style={{ padding: '6px 8px', borderRadius: 5, border: '1px solid var(--line)' }} />

      <select value={filters.hasLink} onChange={e => set({ hasLink: e.target.value })} style={selectStyle}>
        <option value="">Linked or not</option>
        <option value="yes">Linked to a source</option>
        <option value="no">Not linked</option>
      </select>

      <select value={`${filters.sortField}|${filters.sortDir}`} onChange={handleSortChange} style={selectStyle}>
        {SORT_OPTIONS.map(([field, dir, label]) => (
          <option key={`${field}|${dir}`} value={`${field}|${dir}`}>{label}</option>
        ))}
      </select>

      <span style={{ fontSize: 12, color: 'var(--slate)', marginLeft: 'auto' }}>
        {shownCount} of {totalCount} shown
      </span>

      {!isDefault(filters) && (
        <button className="btn-outline btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => onChange(DEFAULT_FILTERS)}>
          Clear filters
        </button>
      )}
      <button className="btn-outline btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={handleSaveView}>
        Save view…
      </button>
      <button className="btn-outline btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={onPrint}>
        Print / export list
      </button>
      {activeViewId && (
        <button
          className="btn-outline btn"
          style={{ padding: '6px 10px', fontSize: 12, color: 'var(--rust)', borderColor: 'var(--rust)' }}
          onClick={() => { if (confirm('Delete this saved view?')) onDeleteView(activeViewId) }}
        >
          Delete view
        </button>
      )}
    </div>
  )
}
