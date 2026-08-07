import { useState } from 'react'

export default function ProjectModal({ project, onSave, onDelete, onClose }) {
  const [name, setName] = useState(project?.name || '')
  const [description, setDescription] = useState(project?.description || '')
  const [dateStart, setDateStart] = useState(project?.date_start || '')
  const [dateEnd, setDateEnd] = useState(project?.date_end || '')
  const [notes, setNotes] = useState(project?.metadata?.notes || '')

  function handleSave() {
    if (!name.trim()) return
    onSave({
      name: name.trim(),
      description,
      date_start: dateStart || null,
      date_end: dateEnd || null,
      metadata: { ...(project?.metadata || {}), notes },
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3 className="serif">{project ? 'Edit project' : 'New project'}</h3>

        <div className="field">
          <label>Project name</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus />
        </div>

        <div className="field">
          <label>Description</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Date range start</label>
            <input type="date" value={dateStart} onChange={e => setDateStart(e.target.value)} />
          </div>
          <div className="field">
            <label>Date range end</label>
            <input type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label>Notes / other metadata</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Sources, scope, anything else worth recording about this project" />
        </div>

        <div className="modal-actions">
          <div>
            {project && (
              <button className="btn-outline btn" style={{ color: '#A8432E', borderColor: '#A8432E' }}
                onClick={() => { if (confirm('Delete this project and all its folders? Items will be kept but unfiled.')) onDelete(project.id) }}>
                Delete project
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button className="btn" onClick={handleSave}>Save</button>
          </div>
        </div>
      </div>
    </div>
  )
}
