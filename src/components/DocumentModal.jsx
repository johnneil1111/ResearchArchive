import { useState } from 'react'
import '../documents.css'
import { db } from '../lib/db'
import AskAiModal from './AskAiModal'
import CoverPhotoField from './CoverPhotoField'
import PhotoViewer from './PhotoViewer'
import {
  DOC_TYPES, formatSize, openDocument, downloadDocument, getDocumentText,
  setDocumentCover, removeDocumentCover,
} from '../lib/documents'

export default function DocumentModal({ document: doc, projects, onClose, onChanged }) {
  const [subject, setSubject] = useState(doc.subject || '')
  const [title, setTitle] = useState(doc.title || '')
  const [author, setAuthor] = useState(doc.author || '')
  const [docType, setDocType] = useState(doc.doc_type || '')
  const [datePrecise, setDatePrecise] = useState(doc.date_precise || '')
  const [year, setYear] = useState(doc.date_estimated_year || '')
  const [location, setLocation] = useState(doc.location || '')
  const [projectIds, setProjectIds] = useState(doc.project_ids || [])
  const [tags, setTags] = useState((doc.tags || []).join(', '))
  const [notes, setNotes] = useState(doc.notes || '')
  const [sources, setSources] = useState(doc.source_notes || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [askText, setAskText] = useState(null) // null | 'loading' | { text } — open once loaded
  const [answerFilled, setAnswerFilled] = useState(false)
  const [preview, setPreview] = useState(null) // null | 'loading' | text
  const [coverPath, setCoverPath] = useState(doc.cover_path || null)
  const [coverBusy, setCoverBusy] = useState(false)
  const [viewingCover, setViewingCover] = useState(false)

  const typeOptions = [...new Set([...DOC_TYPES, doc.doc_type].filter(Boolean))]

  function toggleProject(id) {
    setProjectIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  async function save() {
    setSaving(true)
    setError('')
    const { error: err } = await db.from('documents').update({
      subject: subject.trim() || null,
      title: title.trim() || null,
      author: author.trim() || null,
      doc_type: docType || null,
      date_precise: datePrecise || null,
      date_estimated_year: year ? parseInt(year, 10) : null,
      location: location.trim() || null,
      project_ids: projectIds,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      notes: notes || null,
      source_notes: sources || null,
    }).eq('id', doc.id)
    setSaving(false)
    if (err) { setError(err.message); return }
    onChanged?.()
    onClose()
  }

  // The cover saves straight away, like the photos in Locations and People.
  async function changeCover(work) {
    setCoverBusy(true)
    setError('')
    try {
      setCoverPath(await work() || null)
      onChanged?.()
    } catch (e) {
      setError(e.message || 'Could not change the cover photo.')
    }
    setCoverBusy(false)
  }
  const chooseCover = (file) => changeCover(() => setDocumentCover(doc, file))
  function removeCover() {
    if (!confirm('Remove this cover photo? The picture goes to your OneDrive recycle bin.')) return
    changeCover(() => removeDocumentCover(doc, coverPath))
  }

  async function remove() {
    if (!confirm(`Delete “${doc.subject || doc.title}” from the library? The file goes to your OneDrive recycle bin.`)) return
    await db.from('documents').delete().eq('id', doc.id)
    onChanged?.()
    onClose()
  }

  // Fills the boxes in; nothing is kept until Save is pressed.
  function applyAnswer(values) {
    if (values.subject) setSubject(values.subject)
    if (values.title) setTitle(values.title)
    if (values.author) setAuthor(values.author)
    if (values.location) setLocation(values.location)
    if (values.notes) setNotes(values.notes)
    if (values.sources) setSources(values.sources)
    if (values.date) { setDatePrecise(values.date.precise || ''); setYear(values.date.year || '') }
    setAnswerFilled(true)
  }

  async function openAsk() {
    setAskText('loading')
    try { setAskText({ text: (await getDocumentText(doc)) || '' }) } catch { setAskText({ text: '' }) }
  }

  async function showPreview() {
    setPreview('loading')
    try { setPreview((await getDocumentText(doc)) || '') } catch { setPreview('') }
  }

  return (
    <div className="modal-backdrop" onClick={coverBusy ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 680 }}>
        <h3 className="serif">Document details</h3>

        <div className="doc-file-box">
          <span className={`doc-badge doc-badge-${doc.file_type}`}>{doc.file_type === 'pdf' ? 'PDF' : 'W'}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, wordBreak: 'break-word' }}>{doc.original_filename}</div>
            <div style={{ fontSize: 12, color: 'var(--slate)' }}>
              {[formatSize(doc.file_size), doc.page_count ? `${doc.page_count} pages` : null,
                doc.text_chars ? `${doc.text_chars >= 1000 ? `${Math.round(doc.text_chars / 1000).toLocaleString()}k` : doc.text_chars} characters of searchable text` : 'no searchable text',
                doc.created_at ? `added ${doc.created_at.slice(0, 10)}` : null].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => openDocument(doc)}>Open</button>
            <button className="btn btn-outline" onClick={() => downloadDocument(doc)}>Download</button>
          </div>
        </div>

        <CoverPhotoField path={coverPath} busy={coverBusy} onChoose={chooseCover} onRemove={removeCover}
          onView={() => setViewingCover(true)} hint="Shown beside the document in the library. Saves straight away." />

        <div className="field">
          <label>Subject</label>
          <input value={subject} onChange={e => setSubject(e.target.value)} style={{ fontWeight: 600 }} />
        </div>
        <div className="field-row">
          <div className="field">
            <label>Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label>Author</label>
            <input value={author} onChange={e => setAuthor(e.target.value)} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Document type</label>
            <select value={docType} onChange={e => setDocType(e.target.value)}>
              <option value="">—</option>
              {typeOptions.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Location</label>
            <input value={location} onChange={e => setLocation(e.target.value)} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Precise date</label>
            <input type="date" value={datePrecise} onChange={e => { setDatePrecise(e.target.value); if (e.target.value) setYear('') }} />
          </div>
          <div className="field">
            <label>Estimated year (if date unknown)</label>
            <input type="number" value={year} onChange={e => { setYear(e.target.value); if (e.target.value) setDatePrecise('') }} />
          </div>
        </div>

        <div className="field">
          <label>Projects</label>
          <div className="doc-project-picks">
            {projects.map(p => (
              <label key={p.id} className="doc-project-pick">
                <input type="checkbox" checked={projectIds.includes(p.id)} onChange={() => toggleProject(p.id)} />
                {p.name}
              </label>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Tags (comma separated)</label>
          <input value={tags} onChange={e => setTags(e.target.value)} />
        </div>
        <div className="field">
          <label>Notes</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} style={{ minHeight: 110 }} />
        </div>

        <div className="field">
          <label>Sources and accuracy — citations, where it came from, assumptions</label>
          <textarea value={sources} onChange={e => setSources(e.target.value)} style={{ minHeight: 90 }} />
        </div>

        {doc.text_path && (
          <div className="field">
            <label>Text</label>
            {preview === null ? (
              <div><button className="btn btn-outline" style={{ fontSize: 12, padding: '6px 10px' }} onClick={showPreview}>Show extracted text</button></div>
            ) : preview === 'loading' ? (
              <p className="mono" style={{ fontSize: 12 }}>Loading…</p>
            ) : (
              <div className="doc-text-preview">{preview.slice(0, 20000) || 'No text.'}{preview.length > 20000 ? '\n\n… (first 20,000 characters shown — open the document for the rest)' : ''}</div>
            )}
          </div>
        )}

        {error && <div className="login-error">{error}</div>}

        {answerFilled && <p style={{ fontSize: 12.5, color: 'var(--original)', marginTop: 10 }}>The answer has been filled in above. Check it, then press Save to keep it.</p>}
        <div className="modal-actions">
          <button className="btn btn-outline" style={{ color: 'var(--rust)', borderColor: 'var(--rust)' }} onClick={remove} disabled={coverBusy}>Delete document</button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={openAsk} disabled={askText === 'loading'}>Ask AI</button>
            <button className="btn btn-outline" onClick={onClose} disabled={coverBusy}>Cancel</button>
            <button className="btn" onClick={save} disabled={saving || coverBusy}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </div>

      {viewingCover && coverPath && (
        <PhotoViewer file={{ file_path: coverPath, file_type: 'image', original_filename: 'cover', caption: title }}
          ownerName={subject} onClose={() => setViewingCover(false)} />
      )}
      {askText && askText !== 'loading' && (
        <AskAiModal
          heading={[subject, title].filter(Boolean).join(' — ') || doc.original_filename}
          details={[
            ['Subject', subject],
            ['Title', title],
            ['Author', author],
            ['Type', docType],
            ['Date', datePrecise || (year ? `about ${year}` : '')],
            ['Location', location],
            ['Notes', notes],
            ['Sources so far', sources],
            ['Document text', askText.text, 12000],
          ]}
          fields={[
            { key: 'subject', label: 'Subject', hint: 'the main person, place or thing it is about', current: subject },
            { key: 'title', label: 'Title', hint: 'its title', current: title },
            { key: 'author', label: 'Author', hint: 'who wrote it', current: author },
            { key: 'date', label: 'Date', hint: 'YYYY-MM-DD if known exactly, otherwise about YYYY', kind: 'date', current: datePrecise || (year ? `about ${year}` : '') },
            { key: 'location', label: 'Location', hint: 'the place it concerns', current: location },
          ]}
          notes={notes}
          sources={sources}
          applyLabel="Fill in this entry"
          onApply={applyAnswer}
          onClose={() => setAskText(null)}
        />
      )}
    </div>
  )
}
