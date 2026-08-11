export default function Sidebar({
  projects, activeProjectId, onSelectProject, onNewProject, onSignOut, itemCounts,
  searchValue, onSearchChange, onSearchSubmit, onOpenOneDriveExport, onOpenStats, onOpenSubjectIndex, onOpenThumbnailBackfill,
}) {
  const total = Object.values(itemCounts).reduce((a, b) => a + b, 0)

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h1 className="serif">Archive</h1>
        <span className="stamp">{total} / 5000</span>
      </div>

      <form
        onSubmit={e => { e.preventDefault(); onSearchSubmit() }}
        style={{ marginBottom: 18 }}
      >
        <input
          value={searchValue}
          onChange={e => onSearchChange(e.target.value)}
          placeholder="Search subject, notes, OCR text…"
          style={{
            width: '100%', padding: '8px 10px', borderRadius: 6,
            border: '1px solid #D8D2C2', background: '#FBF9F3', fontSize: 13,
          }}
        />
        {searchValue && (
          <button type="button" onClick={() => { onSearchChange(''); onSearchSubmit('') }}
            style={{ fontSize: 11, color: '#52544B', background: 'none', border: 'none', marginTop: 4, padding: 0 }}>
            Clear search
          </button>
        )}
      </form>

      <ul className="project-list">
        {projects.map(p => (
          <li
            key={p.id}
            className={`project-item ${p.id === activeProjectId ? 'active' : ''}`}
            onClick={() => onSelectProject(p.id)}
          >
            <span>{p.name}</span>
            <span className="count">{itemCounts[p.id] || 0}</span>
          </li>
        ))}
      </ul>

      {projects.length < 20 && (
        <button className="sidebar-add" onClick={onNewProject}>+ New project</button>
      )}
      {projects.length >= 20 && (
        <p style={{ fontSize: 11, color: '#52544B', marginTop: 10 }}>
          20-project limit reached.
        </p>
      )}

      <button
        className="sidebar-add"
        style={{ marginTop: 24, borderStyle: 'solid' }}
        onClick={onOpenStats}
      >
        Archive stats
      </button>

      <button
        className="sidebar-add"
        style={{ marginTop: 8, borderStyle: 'solid' }}
        onClick={onOpenSubjectIndex}
      >
        Subject index
      </button>

      <button
        className="sidebar-add"
        style={{ marginTop: 8, borderStyle: 'solid' }}
        onClick={onOpenThumbnailBackfill}
      >
        Generate thumbnails
      </button>

      <button
        className="sidebar-add"
        style={{ marginTop: 8, borderStyle: 'solid' }}
        onClick={onOpenOneDriveExport}
      >
        Export to OneDrive
      </button>

      <button
        className="sidebar-add"
        style={{ marginTop: 8, borderStyle: 'solid' }}
        onClick={onSignOut}
      >
        Sign out
      </button>
    </aside>
  )
}
