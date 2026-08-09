import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/supabase'

export default function ItemModal({ item, candidateItems, folders, tagOptions, onSave, onDelete, onClose, onCompare }) {
  const [title, setTitle] = useState(item.title || '')
  const [subject, setSubject] = useState(item.subject || '')
  const [location, setLocation] = useState(item.location || '')
  const [datePrecise, setDatePrecise] = useState(item.date_precise || '')
  const [dateEstYear, setDateEstYear] = useState(item.date_estimated_year || '')
  const [versionType, setVersionType] = useState(item.version_type || 'original')
  const [parentId, setParentId] = useState(item.parent_item_id || '')
  const [folderId, setFolderId] = useState(item.folder_id || '')
  const [notes, setNotes] = useState(item.notes || '')
  const [ocrText, setOcrText] = useState(item.ocr_text || '')
  const [tags, setTags] = useState((item.tags || []).join(', '))
  const [previewUrl, setPreviewUrl] = useState(null)

  useEffect(() => {
    if (item.file_path) getSignedUrl(item.file_path).then(setPreviewUrl)
  }, [item.file_path])

  // Items linked to this one as their source (children), plus the parent itself.
  const parent = candidateItems.find(i => i.id === item.parent_item_id)
  const children = candidateItems.filter(i => i.parent_item_id === item.id)

  function handleSave() {
    onSave(item.id, {
      title: title.trim() || null,
      subject: subject.trim() || null,
      location: location.trim() || null,
      date_precise: datePrecise || null,
      date_estimated_year: dateEstYear ? parseInt(dateEstYear, 10) : null,
      version_type: versionType,
      parent_item_id: parentId || null,
      folder_id: folderId || null,
      notes,
      ocr_text: ocrText.trim() || null,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3 className="serif">Item metadata</h3>

        {previewUrl && item.file_type === 'image' && (
          <img src={previewUrl} alt="" style={{ width: '100%', borderRadius: 6, marginBottom: 16, maxHeight: 260, objectFit: 'contain', background: '#D8D2C2' }} />
        )}

        {(parent || children.length > 0) && (
          <div className="version-chain">
            <strong style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#52544B' }}>Version chain</strong>
            {parent && (
              <div className="version-chain-item">
                <span className={`version-badge ${parent.version_type}`}>{parent.version_type}</span>
                <span style={{ flex: 1 }}>{parent.title || 'Untitled'} (source)</span>
                <button type="button" className="btn-outline btn" style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={() => onCompare(item, parent)}>Compare</button>
              </div>
            )}
            <div className="version-chain-item">
              <span className={`version-badge ${versionType}`}>{versionType}</span>
              <span>{title || 'Untitled'} (this item)</span>
            </div>
            {children.map(c => (
              <div className="version-chain-item" key={c.id}>
                <span className={`version-badge ${c.version_type}`}>{c.version_type}</span>
                <span style={{ flex: 1 }}>{c.title || 'Untitled'}</span>
                <button type="button" className="btn-outline btn" style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={() => onCompare(item, c)}>Compare</button>
              </div>
            ))}
          </div>
        )}

        <div className="field">
          <label>Title</label>
          <input value={title} onChange={e => setTitle(e.target.value)} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Subject</label>
            <input value={subject} onChange={e => setSubject(e.target.value)} />
          </div>
          <div className="field">
            <label>Location</label>
            <input value={location} onChange={e => setLocation(e.target.value)} />
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Precise date</label>
            <input type="date" value={datePrecise} onChange={e => { setDatePrecise(e.target.value); if (e.target.value) setDateEstYear('') }} />
          </div>
          <div className="field">
            <label>Estimated year (if date unknown)</label>
            <input type="number" placeholder="e.g. 1954" value={dateEstYear}
              onChange={e => { setDateEstYear(e.target.value); if (e.target.value) setDatePrecise('') }} />
          </div>
        </div>

        <div className="field">
          <label>Folder</label>
          <select value={folderId} onChange={e => setFolderId(e.target.value)}>
            <option value="">— Unfiled —</option>
            {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>

        <div className="field">
          <label>Version type</label>
          <div className="version-picker">
            {['original', 'cropped', 'modified'].map(v => (
              <button
                key={v}
                type="button"
                className={versionType === v ? `selected ${v}` : ''}
                onClick={() => setVersionType(v)}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {versionType !== 'original' && (
          <div className="field">
            <label>Linked source item ({versionType === 'cropped' ? 'the original this was cropped from' : 'the original this was modified from'})</label>
            <select value={parentId} onChange={e => setParentId(e.target.value)}>
              <option value="">— None linked —</option>
              {candidateItems.filter(i => i.id !== item.id).map(i => (
                <option key={i.id} value={i.id}>{i.title || 'Untitled'} ({i.version_type})</option>
              ))}
            </select>
          </div>
        )}

        <div className="field">
          <label>Tags (comma separated)</label>
          <input list="item-tag-options" value={tags} onChange={e => setTags(e.target.value)} />
          <datalist id="item-tag-options">
            {(tagOptions || []).map(t => <option key={t} value={t} />)}
          </datalist>
        </div>

        <div className="field">
          <label>Notes — what changed or was lost in this version, sourcing, etc.</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} />
        </div>

        {item.file_type === 'image' && (
          <div className="field">
            <label>OCR text (extracted from the image — edit to correct any misreads, or add manually)</label>
            <textarea value={ocrText} onChange={e => setOcrText(e.target.value)} style={{ minHeight: 90 }} />
          </div>
        )}

        <div className="modal-actions">
          <button className="btn-outline btn" style={{ color: '#A8432E', borderColor: '#A8432E' }}
            onClick={() => { if (confirm('Delete this item permanently?')) onDelete(item.id) }}>
            Delete item
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose}>Cancel</button>
            <button className="btn" onClick={handleSave}>Save</button>
          </div>
        </div>
      </div>
    </div>
  )
}
