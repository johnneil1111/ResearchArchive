import { useState } from 'react'
import OtherProjectsModal from './OtherProjectsModal'

const VISIBLE_PROJECT_COUNT = 10

export default function Sidebar({
  projects, activeProjectId, onSelectProject, onNewProject, onSignOut, itemCounts,
  searchValue, onSearchChange, onSearchSubmit, onOpenOneDriveExport, onOpenStats, onOpenSubjectIndex, onOpenThumbnailBackfill,
  showingBiographies, onOpenBiographies, biographyCount, showingLocations, onOpenLocations, locationCount, onOpenImport, accountName,
  showingLibrary, onOpenLibrary, documentCount,
}) {
  const [showOtherProjects, setShowOtherProjects] = useState(false)
  const total = Object.values(itemCounts).reduce((a, b) => a + b, 0)

  // Most-used projects (by item count) lead the list, since those are the
  // ones worth one tap away. The active project always stays visible even
  // if it wouldn't otherwise make the cut, so switching projects never
  // hides the one you're looking at.
  const sortedByUsage = [...projects].sort((a, b) => (itemCounts[b.id] || 0) - (itemCounts[a.id] || 0))
  let visibleProjects = sortedByUsage.slice(0, VISIBLE_PROJECT_COUNT)
  if (activeProjectId && !visibleProjects.some(p => p.id === activeProjectId)) {
    const activeProject = projects.find(p => p.id === activeProjectId)
    if (activeProject) visibleProjects = [...visibleProjects.slice(0, VISIBLE_PROJECT_COUNT - 1), activeProject]
  }
  const visibleIds = new Set(visibleProjects.map(p => p.id))
  const otherProjects = sortedByUsage.filter(p => !visibleIds.has(p.id))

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
          placeholder="Search items, people, documents…"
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
        <li
          className={`project-item ${showingBiographies ? 'active' : ''}`}
          onClick={onOpenBiographies}
        >
          <span>Biographies</span>
          <span className="count">{biographyCount || 0}</span>
        </li>
        <li
          className={`project-item ${showingLocations ? 'active' : ''}`}
          onClick={onOpenLocations}
        >
          <span>Locations</span>
          <span className="count">{locationCount || 0}</span>
        </li>
        <li
          className={`project-item ${showingLibrary ? 'active' : ''}`}
          onClick={onOpenLibrary}
        >
          <span>Document library</span>
          <span className="count">{documentCount || 0}</span>
        </li>
      </ul>

      <hr className="sidebar-divider" />
      <div className="sidebar-section-label">Projects</div>

      <ul className="project-list">
        {visibleProjects.map(p => (
          <li
            key={p.id}
            className={`project-item ${!showingBiographies && !showingLocations && !showingLibrary && p.id === activeProjectId ? 'active' : ''}`}
            onClick={() => onSelectProject(p.id)}
          >
            <span>{p.name}</span>
            <span className="count">{itemCounts[p.id] || 0}</span>
          </li>
        ))}
      </ul>

      {otherProjects.length > 0 && (
        <button className="sidebar-add" style={{ marginTop: 4 }} onClick={() => setShowOtherProjects(true)}>
          Other projects ({otherProjects.length})
        </button>
      )}

      {projects.length < 50 && (
        <button className="sidebar-add" onClick={onNewProject}>+ New project</button>
      )}
      {projects.length >= 50 && (
        <p style={{ fontSize: 11, color: '#52544B', marginTop: 10 }}>
          50-project limit reached.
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
        Generate thumbnails &amp; quality ratings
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
        onClick={onOpenImport}
      >
        Import from Supabase
      </button>

      <button
        className="sidebar-add"
        style={{ marginTop: 8, borderStyle: 'solid' }}
        onClick={onSignOut}
      >
        Sign out
      </button>

      {showOtherProjects && (
        <OtherProjectsModal
          projects={otherProjects}
          itemCounts={itemCounts}
          onSelect={(id) => { onSelectProject(id); setShowOtherProjects(false) }}
          onClose={() => setShowOtherProjects(false)}
        />
      )}

      {accountName && (
        <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: 8, wordBreak: 'break-all' }}>
          Signed in as {accountName}
        </p>
      )}
    </aside>
  )
}
