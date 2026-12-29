import { useEffect, useState } from 'react'
import * as mammoth from 'mammoth'
import { db, BUCKET, getSignedUrl } from '../lib/db'
import { regenerateTextDocx, exportFigureList } from '../lib/docxExport'
import { shareOrDownloadFile } from '../lib/shareFile'
import SaveToOneDriveModal from './SaveToOneDriveModal'
import { saveEditedVersion } from '../lib/versions'
import AskAiModal from './AskAiModal'
import ExpandableTextField from './ExpandableTextField'
import CoverPhotoField from './CoverPhotoField'
import PhotoViewer from './PhotoViewer'
import { guessFileType } from '../lib/biographies'

export default function ItemModal({
  item, candidateItems, folders, tagOptions, projectName,
  onSave, onDelete, onClose, onCompare, onShare, onItemsChanged, onCoverChanged,
  biographies = [], onOpenBiography, onBiographiesChanged,
}) {
  const [title, setTitle] = useState(item.title || '')
  const [subject, setSubject] = useState(item.subject || '')
  const [location, setLocation] = useState(item.location || '')
  const [datePrecise, setDatePrecise] = useState(item.date_precise || '')
  const [dateEstYear, setDateEstYear] = useState(item.date_estimated_year || '')
  const [versionType, setVersionType] = useState(item.version_type || 'original')
  const [parentId, setParentId] = useState(item.parent_item_id || '')
  const [folderId, setFolderId] = useState(item.folder_id || '')
  const [notes, setNotes] = useState(item.notes || '')
  const [sources, setSources] = useState(item.source_notes || '')
  const [ocrText, setOcrText] = useState(item.ocr_text || '')
  const [imageQuality, setImageQuality] = useState(item.image_quality || '')
  const [bodyText, setBodyText] = useState(item.body_text || '')
  const [linkedImageIds, setLinkedImageIds] = useState(item.linked_image_ids || [])
  const [imageToAdd, setImageToAdd] = useState('')
  const [tags, setTags] = useState((item.tags || []).join(', '))
  const [previewUrl, setPreviewUrl] = useState(null)
  const [citationCopied, setCitationCopied] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [regenerateError, setRegenerateError] = useState('')
  const [replacing, setReplacing] = useState(false)
  const [replaceError, setReplaceError] = useState('')
  const [sending, setSending] = useState(false)
  const [sendNotice, setSendNotice] = useState('')
  const [asking, setAsking] = useState(false)
  const [answerFilled, setAnswerFilled] = useState(false)
  const [showSaveToOneDrive, setShowSaveToOneDrive] = useState(false)
  const [exportingDoc, setExportingDoc] = useState('') // '' | 'download' | 'send'
  const [exportNotice, setExportNotice] = useState('')
  const [oneDriveExportBlob, setOneDriveExportBlob] = useState(null) // { blob, filename } for a generated doc, or null to use SaveToOneDriveModal's normal item-file path

  useEffect(() => {
    if (item.file_path) getSignedUrl(item.file_path).then(setPreviewUrl)
  }, [item.file_path])

  // ---- people (biographies) linked to this item — saved immediately ----
  const [linkedPeopleIds, setLinkedPeopleIds] = useState([])
  const [personToAdd, setPersonToAdd] = useState('')

  useEffect(() => {
    let active = true
    db.from('biography_items').select('biography_id').eq('item_id', item.id)
      .then(({ data }) => { if (active) setLinkedPeopleIds((data || []).map(r => r.biography_id)) })
    return () => { active = false }
  }, [item.id])

  async function linkPerson() {
    if (!personToAdd || linkedPeopleIds.includes(personToAdd)) { setPersonToAdd(''); return }
    const { error } = await db.from('biography_items')
      .insert({ biography_id: personToAdd, item_id: item.id, owner_id: item.owner_id })
    if (!error) {
      setLinkedPeopleIds(prev => [...prev, personToAdd])
      onBiographiesChanged?.()
    }
    setPersonToAdd('')
  }

  async function unlinkPerson(bioId) {
    await db.from('biography_items').delete().eq('biography_id', bioId).eq('item_id', item.id)
    setLinkedPeopleIds(prev => prev.filter(id => id !== bioId))
    onBiographiesChanged?.()
  }

  const linkedPeople = linkedPeopleIds.map(id => biographies.find(b => b.id === id)).filter(Boolean)

  function copyCitation() {
    const folderName = folders.find(f => f.id === folderId)?.name
    const dateStr = datePrecise || (dateEstYear ? `c. ${dateEstYear}` : undefined)
    const parts = ['Research Archive', projectName, folderName, title || 'Untitled'].filter(Boolean)
    const citation = `${parts.join(' / ')}${dateStr ? `, ${dateStr}` : ''}`
    navigator.clipboard.writeText(citation)
    setCitationCopied(true)
    setTimeout(() => setCitationCopied(false), 2000)
  }

  // Items linked to this one as their source (children), plus the parent itself.
  const parent = candidateItems.find(i => i.id === item.parent_item_id)
  const children = candidateItems.filter(i => i.parent_item_id === item.id)
  const currentFolderName = folders.find(f => f.id === folderId)?.name

  const isDocument = item.file_type === 'document'

  // Builds a one-page Word "item sheet": the image, file name, folder, tags,
  // date(s), and notes — a nicely formatted record of a single item that can
  // be saved, sent as an attachment, printed (open it in Word), or pushed to
  // OneDrive, same as the bulk figure-list export but for just this item.
  function buildItemSheetDetails() {
    const folderNameById = { [folderId]: currentFolderName }
    const itemForExport = {
      ...item,
      title, subject, location, tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      notes, source_notes: sources, date_precise: datePrecise, date_estimated_year: dateEstYear ? parseInt(dateEstYear, 10) : null,
      folder_id: folderId,
    }
    return { itemForExport, folderNameById, title: title || item.title || 'Item' }
  }

  async function handleExportItemSheet() {
    setExportingDoc('download')
    setExportNotice('')
    try {
      const { itemForExport, folderNameById, title: docTitle } = buildItemSheetDetails()
      await exportFigureList({ title: docTitle, items: [itemForExport], folderNameById, download: true })
    } catch (e) {
      setExportNotice(e.message || 'Could not generate the document.')
    }
    setExportingDoc('')
  }

  async function handleSendItemSheet() {
    setExportingDoc('send')
    setExportNotice('')
    try {
      const { itemForExport, folderNameById, title: docTitle } = buildItemSheetDetails()
      const blob = await exportFigureList({ title: docTitle, items: [itemForExport], folderNameById, download: false })
      const result = await shareOrDownloadFile(blob, `${docTitle.replace(/[^\w\- ]+/g, '')}.docx`, docTitle)
      if (result === 'downloaded') {
        setExportNotice('Your browser can\u2019t attach files directly, so it was downloaded instead — attach it from there.')
        setTimeout(() => setExportNotice(''), 6000)
      }
    } catch (e) {
      setExportNotice(e.message || 'Could not prepare the document to send.')
    }
    setExportingDoc('')
  }

  async function handleSaveItemSheetToOneDrive() {
    setExportingDoc('onedrive')
    setExportNotice('')
    try {
      const { itemForExport, folderNameById, title: docTitle } = buildItemSheetDetails()
      const blob = await exportFigureList({ title: docTitle, items: [itemForExport], folderNameById, download: false })
      setOneDriveExportBlob({ blob, filename: `${docTitle.replace(/[^\w\- ]+/g, '')}.docx` })
      setShowSaveToOneDrive(true)
    } catch (e) {
      setExportNotice(e.message || 'Could not generate the document.')
    }
    setExportingDoc('')
  }
  const availableImages = candidateItems.filter(i => i.file_type === 'image' && i.id !== item.id)
  const linkedImages = linkedImageIds
    .map(id => candidateItems.find(i => i.id === id))
    .filter(Boolean)

  function addLinkedImage() {
    if (imageToAdd && !linkedImageIds.includes(imageToAdd)) {
      setLinkedImageIds(prev => [...prev, imageToAdd])
    }
    setImageToAdd('')
  }

  function removeLinkedImage(id) {
    setLinkedImageIds(prev => prev.filter(i => i !== id))
  }

  function moveLinkedImage(index, dir) {
    setLinkedImageIds(prev => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return next
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  // Brings a file edited in Word (or any other app) back into the archive
  // as a new linked version of this document — same "original / modified"
  // chain the app already uses for images, so nothing is silently overwritten.
  async function handleReplaceWithEditedFile(file) {
    setReplacing(true)
    setReplaceError('')
    try {
      let extractedBody = null
      try {
        const arrayBuffer = await file.arrayBuffer()
        const result = await mammoth.extractRawText({ arrayBuffer })
        extractedBody = result.value?.trim() || null
      } catch {
        extractedBody = null // older .doc files aren't supported by mammoth — item is still saved, just without extracted text
      }

      const path = `${item.owner_id}/${item.project_id}/${crypto.randomUUID()}-${file.name}`
      const { error: uploadErr } = await db.storage.from(BUCKET).upload(path, file)
      if (uploadErr) throw uploadErr

      const { error: insertErr } = await db.from('items').insert({
        owner_id: item.owner_id,
        project_id: item.project_id,
        folder_id: item.folder_id,
        title: title ? `${title} (edited)` : 'Edited document',
        subject,
        location,
        date_precise: datePrecise || null,
        date_estimated_year: dateEstYear ? parseInt(dateEstYear, 10) : null,
        version_type: 'modified',
        parent_item_id: item.id,
        file_path: path,
        file_type: 'document',
        original_filename: file.name,
        body_text: extractedBody,
        tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      })
      if (insertErr) throw insertErr
      onItemsChanged?.()
      onClose()
    } catch (e) {
      setReplaceError(e.message || 'Could not save the edited file.')
    }
    setReplacing(false)
  }

  async function handleSendDocument() {
    if (!previewUrl) return
    setSending(true)
    setSendNotice('')
    try {
      const blob = await (await fetch(previewUrl)).blob()
      const filename = item.original_filename || `${title || 'document'}.docx`
      const result = await shareOrDownloadFile(blob, filename, title)
      if (result === 'downloaded') {
        setSendNotice('Your browser can\u2019t attach files directly, so it was downloaded instead — attach it from there.')
        setTimeout(() => setSendNotice(''), 6000)
      }
    } catch (e) {
      setSendNotice(e.message || 'Could not prepare the file to send.')
    }
    setSending(false)
  }

  async function handleRegenerate(saveAsVersion) {
    setRegenerating(true)
    setRegenerateError('')
    try {
      const orderedImages = linkedImageIds.map(id => candidateItems.find(i => i.id === id)).filter(Boolean)
      const blob = await regenerateTextDocx({ title, bodyText, linkedImages: orderedImages })

      if (saveAsVersion) {
        const filename = `${title || 'document'} (regenerated).docx`
        const file = new File([blob], filename, { type: blob.type })
        const path = `${item.owner_id}/${item.project_id}/${crypto.randomUUID()}-${filename}`
        const { error: uploadErr } = await db.storage.from(BUCKET).upload(path, file)
        if (uploadErr) throw uploadErr
        const { error: insertErr } = await db.from('items').insert({
          owner_id: item.owner_id,
          project_id: item.project_id,
          folder_id: item.folder_id,
          title: `${title || 'Untitled'} (regenerated)`,
          version_type: 'modified',
          parent_item_id: item.id,
          file_path: path,
          file_type: 'document',
          original_filename: filename,
          body_text: bodyText,
          linked_image_ids: linkedImageIds,
        })
        if (insertErr) throw insertErr
        onItemsChanged?.()
      }
    } catch (e) {
      setRegenerateError(e.message || 'Could not regenerate the document.')
    }
    setRegenerating(false)
  }

  // ---- cover photo, for Word, PDF and other files — saves straight away ----
  // It's kept as the item's thumbnail, which is what the cards already show.
  const takesCover = item.file_type !== 'image' && item.file_type !== 'video'
  const [coverPath, setCoverPath] = useState(item.thumbnail_path || null)
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverError, setCoverError] = useState('')
  const [viewingCover, setViewingCover] = useState(false)

  async function changeCover(file) { // file, or null to remove
    if (file && guessFileType(file) !== 'image') { setCoverError('Please choose a picture for the cover.'); return }
    setCoverBusy(true)
    setCoverError('')
    try {
      let path = null
      if (file) {
        const folder = item.file_path?.includes('/') ? item.file_path.slice(0, item.file_path.lastIndexOf('/')) : item.owner_id
        path = `${folder}/thumbs/cover-${crypto.randomUUID()}-${file.name}`
        const { error } = await db.storage.from(BUCKET).upload(path, file)
        if (error) throw new Error(`Couldn't upload the cover photo: ${error.message}`)
      }
      const { error: updateErr } = await db.from('items').update({ thumbnail_path: path }).eq('id', item.id)
      if (updateErr) throw new Error(updateErr.message)
      const old = coverPath
      setCoverPath(path)
      onCoverChanged?.(item.id, path)
      // Only once the change is in place; the old picture goes to the OneDrive recycle bin.
      if (old && old !== item.file_path) await db.storage.from(BUCKET).remove([old])
    } catch (e) {
      setCoverError(e.message || 'Could not change the cover photo.')
    }
    setCoverBusy(false)
  }
  function removeCover() {
    if (confirm('Remove this cover photo? The picture goes to your OneDrive recycle bin.')) changeCover(null)
  }

  // Fills the boxes in; nothing is kept until Save is pressed.
  function applyAnswer(values) {
    if (values.subject) setSubject(values.subject)
    if (values.title) setTitle(values.title)
    if (values.location) setLocation(values.location)
    if (values.notes) setNotes(values.notes)
    if (values.sources) setSources(values.sources)
    if (values.ocr) setOcrText(values.ocr)
    if (values.date) { setDatePrecise(values.date.precise || ''); setDateEstYear(values.date.year || '') }
    setAnswerFilled(true)
  }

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
      source_notes: sources,
      ocr_text: ocrText.trim() || null,
      image_quality: imageQuality || null,
      body_text: isDocument ? bodyText : undefined,
      linked_image_ids: isDocument ? linkedImageIds : undefined,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
    })
  }

  return (
    <div className="modal-backdrop" onClick={coverBusy ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3 className="serif">Item metadata</h3>

        {takesCover && (
          <>
            <CoverPhotoField path={coverPath} busy={coverBusy} onChoose={changeCover} onRemove={removeCover}
              onView={() => setViewingCover(true)} hint="Shown on the item’s card. Saves straight away." />
            {coverError && <div className="login-error">{coverError}</div>}
            {viewingCover && coverPath && (
              <PhotoViewer file={{ file_path: coverPath, file_type: 'image', original_filename: 'cover', caption: title }}
                ownerName={subject} onClose={() => setViewingCover(false)} />
            )}
          </>
        )}

        {previewUrl && item.file_type === 'image' && (
          <img src={previewUrl} alt="" style={{ width: '100%', borderRadius: 6, marginBottom: 16, maxHeight: 260, objectFit: 'contain', background: '#D8D2C2' }} />
        )}

        {previewUrl && item.file_type === 'video' && (
          <video src={previewUrl} controls playsInline preload="metadata"
            style={{ width: '100%', borderRadius: 6, marginBottom: 10, maxHeight: 300, background: '#000' }} />
        )}

        {previewUrl && item.file_type !== 'image' && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                download={item.original_filename || undefined}
                className="btn btn-outline"
                style={{ display: 'inline-block', textDecoration: 'none' }}
              >
                {isDocument ? 'Open in Word' : 'Open original file'}{item.original_filename ? ` (${item.original_filename})` : ''}
              </a>
              {isDocument && (
                <>
                  <button type="button" className="btn btn-outline" onClick={handleSendDocument} disabled={sending}>
                    {sending ? 'Preparing…' : 'Send as attachment'}
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => setShowSaveToOneDrive(true)}>
                    Save to OneDrive
                  </button>
                </>
              )}
            </div>
            {isDocument && (
              <p style={{ fontSize: 11.5, color: 'var(--slate)', marginTop: 6 }}>
                Downloads the actual .docx with its formatting intact — open it in Word, make your changes, then use
                "Bring back edited file" below to save what you did as a new version here.
              </p>
            )}
            {sendNotice && <p style={{ fontSize: 12, color: 'var(--slate)', marginTop: 6 }}>{sendNotice}</p>}
          </div>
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
          <label>Subject</label>
          <input value={subject} onChange={e => setSubject(e.target.value)} style={{ fontWeight: 600 }} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} />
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
          <label>People in this item (links to People — saved straight away)</label>
          {linkedPeople.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              {linkedPeople.map(b => (
                <span key={b.id} className="person-chip">
                  <span className="person-name" onClick={() => onOpenBiography?.(b)} title="Open person">{b.name}</span>
                  <button type="button" onClick={() => unlinkPerson(b.id)} aria-label={`Unlink ${b.name}`}>×</button>
                </span>
              ))}
            </div>
          )}
          {biographies.length > 0 ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <select value={personToAdd} onChange={e => setPersonToAdd(e.target.value)} style={{ flex: 1 }}>
                <option value="">— Choose a person to link —</option>
                {biographies.filter(b => !linkedPeopleIds.includes(b.id)).map(b => (
                  <option key={b.id} value={b.id}>{b.name}{b.also_known_as ? ` (${b.also_known_as})` : ''}</option>
                ))}
              </select>
              <button type="button" className="btn btn-outline" onClick={linkPerson} disabled={!personToAdd}>Link</button>
            </div>
          ) : (
            <p style={{ fontSize: 11.5, color: 'var(--slate)', margin: 0 }}>No people yet — create them from “People” in the sidebar.</p>
          )}
        </div>

        <ExpandableTextField
          label="Notes"
          value={notes}
          onChange={setNotes}
        />

        <ExpandableTextField
          label="Sources and accuracy — citations, where it came from, assumptions"
          value={sources}
          onChange={setSources}
        />

        {item.file_type === 'image' && (
          <div className="field">
            <label>Image quality — approximate, based on resolution; adjust if it looks wrong</label>
            <select value={imageQuality} onChange={e => setImageQuality(e.target.value)}>
              <option value="">Not rated</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High (print quality)</option>
            </select>
          </div>
        )}

        {item.file_type === 'image' && (
          <>
            <ExpandableTextField
              label="OCR text (extracted from the image — edit to correct any misreads, or add manually)"
              value={ocrText}
              onChange={setOcrText}
              minHeight={90}
            />
            <div className="field">
              <label>Or import text from another OCR app (.txt file) — replaces the text above</label>
              <input
                type="file"
                accept=".txt,text/plain"
                onChange={async e => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  setOcrText(await f.text())
                  e.target.value = ''
                }}
              />
            </div>
          </>
        )}

        {isDocument && (
          <>
            <div className="field">
              <label>Bring back edited file — after editing the .docx in Word, choose it here to save your changes as a new version</label>
              <input
                type="file"
                accept=".doc,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                disabled={replacing}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleReplaceWithEditedFile(f) }}
              />
              {replacing && <p className="mono" style={{ fontSize: 12.5, marginTop: 4 }}>Saving…</p>}
              {replaceError && <div className="login-error">{replaceError}</div>}
            </div>

            <div className="field">
              <label>Document text (extracted from the Word file — edit freely; formatting like bold/italics isn't preserved, plain text only)</label>
              <textarea value={bodyText} onChange={e => setBodyText(e.target.value)} style={{ minHeight: 200 }} />
            </div>

            <div className="field">
              <label>Linked images</label>
              {linkedImages.length > 0 && (
                <div style={{ border: '1px solid var(--line)', borderRadius: 6, marginBottom: 8 }}>
                  {linkedImages.map((img, i) => (
                    <div key={img.id} style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
                      borderBottom: i < linkedImages.length - 1 ? '1px solid var(--line)' : 'none', fontSize: 12.5,
                    }}>
                      <span style={{ flex: 1 }}>{img.title || 'Untitled'}</span>
                      <button type="button" className="btn-outline btn" style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => moveLinkedImage(i, -1)} disabled={i === 0}>↑</button>
                      <button type="button" className="btn-outline btn" style={{ padding: '2px 7px', fontSize: 11 }}
                        onClick={() => moveLinkedImage(i, 1)} disabled={i === linkedImages.length - 1}>↓</button>
                      <button type="button" className="btn-outline btn" style={{ padding: '2px 7px', fontSize: 11, color: 'var(--rust)', borderColor: 'var(--rust)' }}
                        onClick={() => removeLinkedImage(img.id)}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <select value={imageToAdd} onChange={e => setImageToAdd(e.target.value)} style={{ flex: 1 }}>
                  <option value="">— Choose an image to link —</option>
                  {availableImages.filter(i => !linkedImageIds.includes(i.id)).map(i => (
                    <option key={i.id} value={i.id}>{i.title || 'Untitled'}</option>
                  ))}
                </select>
                <button type="button" className="btn btn-outline" onClick={addLinkedImage} disabled={!imageToAdd}>Add</button>
              </div>
            </div>

            <div className="field">
              <label>Regenerate as Word document</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline" onClick={() => handleRegenerate(false)} disabled={regenerating}>
                  {regenerating ? 'Working…' : 'Download .docx'}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => handleRegenerate(true)} disabled={regenerating}>
                  {regenerating ? 'Working…' : 'Download + save as new version'}
                </button>
              </div>
              <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: 4 }}>
                Builds a new .docx from the text above with the linked images embedded at the end, captioned from their own metadata.
              </p>
              {regenerateError && <div className="login-error">{regenerateError}</div>}
            </div>
          </>
        )}

        <div style={{ display: 'flex', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }} onClick={() => setAsking(true)}>
            Ask AI
          </button>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }} onClick={copyCitation}>
            {citationCopied ? 'Copied!' : 'Copy citation'}
          </button>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }} onClick={() => onShare(item)}>
            Share this item
          </button>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={handleExportItemSheet} disabled={exportingDoc !== ''}>
            {exportingDoc === 'download' ? 'Generating…' : 'Export as Word document'}
          </button>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={handleSendItemSheet} disabled={exportingDoc !== ''}>
            {exportingDoc === 'send' ? 'Preparing…' : 'Send Word document'}
          </button>
          <button type="button" className="btn-outline btn" style={{ fontSize: 12, padding: '6px 10px' }}
            onClick={handleSaveItemSheetToOneDrive} disabled={exportingDoc !== ''}>
            {exportingDoc === 'onedrive' ? 'Generating…' : 'Save Word document to OneDrive'}
          </button>
        </div>
        {exportNotice && <p style={{ fontSize: 12, color: 'var(--slate)', marginTop: -2, marginBottom: 8 }}>{exportNotice}</p>}
        <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: -6, marginBottom: 12 }}>
          The Word document includes the image, file name, folder, tags, date(s), and notes — open it in Word to print.
        </p>

        {answerFilled && <p style={{ fontSize: 12.5, color: 'var(--original)', marginTop: 10 }}>The answer has been filled in above. Check it, then press Save to keep it.</p>}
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

      {asking && (
        <AskAiModal
          heading={[subject, title].filter(Boolean).join(' — ') || 'Untitled item'}
          details={[
            ['Subject', subject],
            ['Title', title],
            ['Date', datePrecise || (dateEstYear ? `about ${dateEstYear}` : '')],
            ['Location', location],
            ['People', linkedPeople.map(b => b.name).join(', ')],
            ['Notes', notes],
            ['Sources so far', sources],
            ['Text read from the image', ocrText],
            ['Document text', isDocument ? bodyText : '', 12000],
          ]}
          images={item.file_type === 'image' && item.file_path ? [{ path: item.file_path, label: 'This picture' }] : []}
          fields={[
            { key: 'subject', label: 'Subject', hint: 'the main person, place or thing shown', current: subject },
            { key: 'title', label: 'Title', hint: 'a short descriptive title', current: title },
            { key: 'date', label: 'Date', hint: 'YYYY-MM-DD if known exactly, otherwise about YYYY', kind: 'date', current: datePrecise || (dateEstYear ? `about ${dateEstYear}` : '') },
            { key: 'location', label: 'Location', hint: 'place shown or place of publication', current: location },
            ...(item.file_type === 'image' ? [{ key: 'ocr', current: ocrText }] : []),
          ]}
          notes={notes}
          sources={sources}
          applyLabel="Fill in this entry"
          onApply={applyAnswer}
          onSaveEdited={async (file, { note, suffix }) => {
            await saveEditedVersion(item, file, { title: `${title || subject || 'Image'} (${suffix})`, sourceNotes: note })
            onItemsChanged?.()
            setExportNotice('The edited picture is saved as a new version, linked to this item.')
          }}
          onClose={() => setAsking(false)}
        />
      )}

      {showSaveToOneDrive && (
        <SaveToOneDriveModal
          item={oneDriveExportBlob ? null : item}
          blob={oneDriveExportBlob?.blob}
          filename={oneDriveExportBlob?.filename}
          projectName={projectName}
          folderName={currentFolderName}
          onClose={() => { setShowSaveToOneDrive(false); setOneDriveExportBlob(null) }}
        />
      )}
    </div>
  )
}
