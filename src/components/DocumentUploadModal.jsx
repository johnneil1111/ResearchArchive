import { useState } from 'react'
import { DOC_TYPES, addDocument, documentFileType, formatSize } from '../lib/documents'

export default function DocumentUploadModal({ ownerId, projects, defaultProjectId, onClose, onDone }) {
  const [files, setFiles] = useState([])
  const [projectIds, setProjectIds] = useState(defaultProjectId && defaultProjectId !== 'none' ? [defaultProjectId] : [])
  const [docType, setDocType] = useState('')
  const [author, setAuthor] = useState('')
  const [subject, setSubject] = useState('')
  const [tags, setTags] = useState('')
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState({}) // index -> text
  const [finished, setFinished] = useState(false)

  function chooseFiles(e) {
    const chosen = Array.from(e.target.files || [])
    e.target.value = ''
    setFiles(prev => [...prev, ...chosen])
    setFinished(false)
  }

  function toggleProject(id) {
    setProjectIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  async function run() {
    setRunning(true)
    const fields = {
      project_ids: projectIds,
      doc_type: docType || null,
      author: author.trim() || null,
      subject: subject.trim() || null,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    }
    let added = 0
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      if (status[i]?.startsWith('Added')) continue
      if (!documentFileType(file)) { setStatus(s => ({ ...s, [i]: 'Skipped — not a Word or PDF file' })); continue }
      try {
        const res = await addDocument({
          file, ownerId, fields,
          onStage: (msg) => setStatus(s => ({ ...s, [i]: msg })),
        })
        if (res.duplicate) {
          setStatus(s => ({ ...s, [i]: `Already in the library as “${res.duplicate.subject || res.duplicate.title}” — skipped` }))
        } else {
          added++
          const noText = !res.doc.text_chars
          setStatus(s => ({ ...s, [i]: noText ? 'Added (no searchable text found — a scan or old .doc file?)' : 'Added' }))
        }
      } catch (e) {
        setStatus(s => ({ ...s, [i]: `Failed: ${e.message}` }))
      }
    }
    setRunning(false)
    setFinished(true)
    if (added) onDone?.()
  }

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <h3 className="serif">Add documents</h3>
        <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
          Word (.docx, .doc) and PDF files of any size. The details below are applied to every
          file you add now; you can change each document's details afterwards.
        </p>

        <label className="btn btn-outline" style={{ display: 'inline-block', marginBottom: 12, opacity: running ? 0.6 : 1 }}>
          Choose files…
          <input type="file" multiple accept=".pdf,.doc,.docx,application/pdf" onChange={chooseFiles}
            disabled={running} style={{ display: 'none' }} />
        </label>

        {files.length > 0 && (
          <div className="doc-upload-list">
            {files.map((f, i) => (
              <div key={i} className="doc-upload-row">
                <span className="doc-upload-name">{f.name}</span>
                <span className="doc-upload-size">{formatSize(f.size)}</span>
                <span className={`doc-upload-status ${status[i]?.startsWith('Failed') ? 'is-error' : ''}`}>{status[i] || ''}</span>
              </div>
            ))}
          </div>
        )}

        <div className="field">
          <label>Projects</label>
          <div className="doc-project-picks">
            {projects.map(p => (
              <label key={p.id} className="doc-project-pick">
                <input type="checkbox" checked={projectIds.includes(p.id)} onChange={() => toggleProject(p.id)} disabled={running} />
                {p.name}
              </label>
            ))}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label>Subject (optional)</label>
            <input value={subject} onChange={e => setSubject(e.target.value)} disabled={running} />
          </div>
          <div className="field">
            <label>Author (optional)</label>
            <input value={author} onChange={e => setAuthor(e.target.value)} disabled={running} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Document type</label>
            <select value={docType} onChange={e => setDocType(e.target.value)} disabled={running}>
              <option value="">—</option>
              {DOC_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Tags (comma separated)</label>
            <input value={tags} onChange={e => setTags(e.target.value)} disabled={running} />
          </div>
        </div>

        <div className="modal-actions">
          <div />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose} disabled={running}>{finished ? 'Done' : 'Cancel'}</button>
            <button className="btn" onClick={run} disabled={running || !files.length}>
              {running ? 'Adding…' : `Add ${files.length || ''} document${files.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
