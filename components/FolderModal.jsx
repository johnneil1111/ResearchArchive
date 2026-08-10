import { useState } from 'react'

export default function FolderModal({ folder, onSave, onDelete, onClose }) {
  const [name, setName] = useState(folder?.name || '')
  const [description, setDescription] = useState(folder?.description || '')

  function handleSave() {
    if (!name.trim()) return
    onSave({ name: name.trim(), description, metadata: folder?.metadata || {} })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
        <h3 className="serif">{folder ? 'Edit folder' : 'New folder'}</h3>

        <div className="field">
          <label>Folder name</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus />
        </div>

        <div className="field">
          <label>Description</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} />
        </div>

        <div className="modal-actions">
          <div>
            {folder && (
              <button className="btn-outline btn" style={{ color: '#A8432E', borderColor: '#A8432E' }}
                onClick={() => { if (confirm('Delete this folder? Items will be kept but unfiled.')) onDelete(folder.id) }}>
                Delete folder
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
