import { useState } from 'react'

// Shown while items are selected in a project. Grouped as Move / Export /
// Delete, with the less-used version-type and tag tools under "More".
export default function BulkActionBar({
  count, shownCount, onSelectAll, onClearSelection,
  projects, currentProjectId, folders,
  onSetVersionType, onMoveToProject, onMoveToFolder, onAddTag, onDelete, onCancel,
  onExportFiles, onExportFigureList, onShare, busyLabel,
}) {
  const [versionType, setVersionType] = useState('original')
  const otherProjects = projects.filter(p => p.id !== currentProjectId)
  const [targetProject, setTargetProject] = useState(otherProjects[0]?.id || '')
  const [targetFolder, setTargetFolder] = useState('')
  const [tag, setTag] = useState('')
  const none = count === 0 || !!busyLabel

  return (
    <div className="bulk-bar">
      <div className="bulk-row">
        <strong style={{ fontSize: 14 }}>{count} selected</strong>
        <button className="bulk-btn" onClick={onSelectAll} disabled={!!busyLabel}>Select all ({shownCount})</button>
        {count > 0 && <button className="bulk-btn" onClick={onClearSelection} disabled={!!busyLabel}>Clear</button>}
        <span className="bulk-hint">Tap items to select or unselect them.</span>
        <button className="bulk-btn bulk-done" onClick={onCancel} disabled={!!busyLabel}>Done</button>
      </div>

      {busyLabel ? (
        <div className="bulk-row"><span>{busyLabel}</span></div>
      ) : (
        <>
          <div className="bulk-row">
            <span className="bulk-label">Move</span>
            <select value={targetFolder} onChange={e => setTargetFolder(e.target.value)} className="bulk-select">
              <option value="">— Unfiled (no folder) —</option>
              {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <button className="bulk-btn" disabled={none} onClick={() => onMoveToFolder(targetFolder || null)}>Move to folder</button>
            {otherProjects.length > 0 && (
              <>
                <select value={targetProject} onChange={e => setTargetProject(e.target.value)} className="bulk-select">
                  {otherProjects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button className="bulk-btn" disabled={none || !targetProject}
                  onClick={() => {
                    const name = projects.find(p => p.id === targetProject)?.name
                    if (confirm(`Move ${count} item(s) to “${name}”?`)) onMoveToProject(targetProject)
                  }}>
                  Move to project
                </button>
              </>
            )}
          </div>

          <div className="bulk-row">
            <span className="bulk-label">Export</span>
            <button className="bulk-btn" disabled={none} onClick={onExportFiles}
              title="Downloads the selected files as one zip, with a spreadsheet of their details">
              Download files (zip)
            </button>
            <button className="bulk-btn" disabled={none} onClick={onExportFigureList}>Figure list (Word)</button>
            <button className="bulk-btn" disabled={none} onClick={onShare}>Share…</button>
          </div>

          <div className="bulk-row">
            <button
              className="bulk-btn bulk-delete"
              disabled={none}
              onClick={() => { if (confirm(`Delete ${count} item(s) permanently? This can't be undone.`)) onDelete() }}
            >
              Delete selected
            </button>
            <details className="bulk-more">
              <summary>More</summary>
              <div className="bulk-row" style={{ marginTop: 8 }}>
                <select value={versionType} onChange={e => setVersionType(e.target.value)} className="bulk-select">
                  <option value="original">original</option>
                  <option value="cropped">cropped</option>
                  <option value="modified">modified</option>
                </select>
                <button className="bulk-btn" disabled={none} onClick={() => onSetVersionType(versionType)}>Set version type</button>
                <input placeholder="Add tag…" value={tag} onChange={e => setTag(e.target.value)} className="bulk-select" style={{ width: 120 }} />
                <button className="bulk-btn" disabled={none} onClick={() => { if (tag.trim()) { onAddTag(tag.trim()); setTag('') } }}>Add tag</button>
              </div>
            </details>
          </div>
        </>
      )}
    </div>
  )
}
