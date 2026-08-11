import { useState } from 'react'

export default function BulkActionBar({
  count, projects, currentProjectId, folders,
  onSetVersionType, onMoveToProject, onMoveToFolder, onAddTag, onDelete, onCancel,
  onExportFigureList, onShare,
}) {
  const [versionType, setVersionType] = useState('original')
  const [targetProject, setTargetProject] = useState(currentProjectId)
  const [targetFolder, setTargetFolder] = useState('')
  const [tag, setTag] = useState('')

  const barStyle = {
    display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
    padding: '10px 14px', marginBottom: 14, borderRadius: 8,
    background: 'var(--ink)', color: 'var(--paper)',
  }
  const selectStyle = {
    padding: '6px 8px', borderRadius: 5, border: '1px solid var(--slate)',
    background: 'var(--paper-raised)', color: 'var(--ink)', fontSize: 12.5,
  }
  const btnStyle = {
    padding: '6px 10px', borderRadius: 5, border: '1px solid var(--paper)',
    background: 'transparent', color: 'var(--paper)', fontSize: 12.5, cursor: 'pointer',
  }

  return (
    <div style={barStyle}>
      <strong style={{ fontSize: 13 }}>{count} selected</strong>

      <span style={{ opacity: 0.5 }}>|</span>

      <select value={versionType} onChange={e => setVersionType(e.target.value)} style={selectStyle}>
        <option value="original">original</option>
        <option value="cropped">cropped</option>
        <option value="modified">modified</option>
      </select>
      <button style={btnStyle} onClick={() => onSetVersionType(versionType)}>Set version type</button>

      <span style={{ opacity: 0.5 }}>|</span>

      <input
        placeholder="Add tag…"
        value={tag}
        onChange={e => setTag(e.target.value)}
        style={{ ...selectStyle, width: 110 }}
      />
      <button style={btnStyle} onClick={() => { if (tag.trim()) { onAddTag(tag.trim()); setTag('') } }}>Add tag</button>

      <span style={{ opacity: 0.5 }}>|</span>

      <select value={targetFolder} onChange={e => setTargetFolder(e.target.value)} style={selectStyle}>
        <option value="">— Unfiled —</option>
        {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <button style={btnStyle} onClick={() => onMoveToFolder(targetFolder || null)}>Move to folder</button>

      <span style={{ opacity: 0.5 }}>|</span>

      <select value={targetProject} onChange={e => setTargetProject(e.target.value)} style={selectStyle}>
        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <button style={btnStyle} onClick={() => onMoveToProject(targetProject)}>Move to project</button>

      <span style={{ opacity: 0.5 }}>|</span>

      <span style={{ opacity: 0.5 }}>|</span>

      <button style={btnStyle} onClick={onExportFigureList}>Export figure list (Word)</button>
      <button style={btnStyle} onClick={onShare}>Share…</button>

      <span style={{ opacity: 0.5 }}>|</span>

      <button
        style={{ ...btnStyle, borderColor: 'var(--rust)', color: '#E8A190' }}
        onClick={() => { if (confirm(`Delete ${count} item(s) permanently? This can't be undone.`)) onDelete() }}
      >
        Delete
      </button>

      <button style={{ ...btnStyle, marginLeft: 'auto' }} onClick={onCancel}>Cancel selection</button>
    </div>
  )
}
