import { useEffect, useState } from 'react'
import { db, getSignedUrl } from '../lib/db'
import { safeSearchTerm, guessFileType } from '../lib/biographies'
import { uploadLocationFiles, deleteLocationFile, deleteLocation, locationPhoto } from '../lib/locations'
import AskAiModal from './AskAiModal'
import PhotoViewer from './PhotoViewer'
import CoverPhotoField from './CoverPhotoField'

const smallBtn = { padding: '3px 8px', fontSize: 11 }
const dangerBtn = { ...smallBtn, color: 'var(--rust)', borderColor: 'var(--rust)' }

function FileThumb({ file }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let active = true
    if (file.file_type === 'image') getSignedUrl(file.file_path).then(u => { if (active) setUrl(u) })
    return () => { active = false }
  }, [file.file_path, file.file_type])
  if (url) return <img src={url} alt="" className="bio-file-thumb" />
  return <div className="bio-file-thumb bio-file-thumb-empty">{file.file_type || 'file'}</div>
}

export default function LocationModal({ location, areas = [], ownerId, projects, projectNames, onClose, onChanged, onOpenItem }) {
  const [bio, setBio] = useState(location) // null until first saved
  const [name, setName] = useState(location?.name || '')
  const [aka, setAka] = useState(location?.also_known_as || '')
  const [sortName, setSortName] = useState(location?.sort_name || '')
  const [address, setAddress] = useState(location?.address || '')
  const [area, setArea] = useState(location?.area || '')
  const [placeType, setPlaceType] = useState(location?.place_type || '')
  const [status, setStatus] = useState(location?.status || '')
  const [opened, setOpened] = useState(location?.date_opened || '')
  const [closed, setClosed] = useState(location?.date_closed || '')
  const [notes, setNotes] = useState(location?.notes || '')
  const [sources, setSources] = useState(location?.source_notes || '')
  const [tags, setTags] = useState((location?.tags || []).join(', '))
  const [projectId, setProjectId] = useState(location?.project_id || '')
  const [portraitId, setPortraitId] = useState(location?.portrait_file_id || null)

  const [files, setFiles] = useState([])
  const [uploading, setUploading] = useState(false)
  const [linked, setLinked] = useState([])
  const [itemQuery, setItemQuery] = useState('')
  const [itemResults, setItemResults] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [asking, setAsking] = useState(null) // null | true | the path of the picture to ask about
  const [answerFilled, setAnswerFilled] = useState(false)
  const [viewingFile, setViewingFile] = useState(null)
  const [pendingCover, setPendingCover] = useState(null) // chosen before a new location is first saved

  // ---- load attached files and linked items once the person exists ----
  async function loadFiles(id) {
    const { data } = await db.from('location_files').select('*').eq('location_id', id).order('sort_order').order('created_at')
    setFiles(data || [])
  }
  async function loadLinked(id) {
    const { data } = await db
      .from('location_items')
      .select('item_id, items(*)')
      .eq('location_id', id)
      .order('created_at')
    setLinked((data || []).map(r => r.items).filter(Boolean))
  }
  useEffect(() => {
    if (bio?.id) { loadFiles(bio.id); loadLinked(bio.id) }
  }, [bio?.id])

  // ---- save ----
  function collectFields() {
    return {
      name: name.trim(),
      also_known_as: aka.trim() || null,
      sort_name: sortName.trim() || null,
      address: address.trim() || null,
      area: area.trim() || null,
      place_type: placeType.trim() || null,
      status: status.trim() || null,
      date_opened: String(opened).trim() || null,
      date_closed: String(closed).trim() || null,
      notes: notes || null,
      source_notes: sources || null,
      tags: tags.split(',').map(t => t.trim()).filter(Boolean),
      project_id: projectId || null,
      portrait_file_id: portraitId || null,
    }
  }

  async function persist() {
    if (!name.trim()) { setError('A name is needed.'); return null }
    setSaving(true)
    setError('')
    const fields = collectFields()
    let result
    if (bio?.id) {
      result = await db.from('locations').update(fields).eq('id', bio.id).select().single()
    } else {
      result = await db.from('locations').insert({ ...fields, owner_id: ownerId }).select().single()
    }
    setSaving(false)
    if (result.error) { setError(result.error.message); return null }
    setBio(result.data)
    onChanged?.()
    if (pendingCover && !(await addCover(pendingCover, result.data.id))) return null
    return result.data
  }

  // Fills the boxes in; nothing is kept until Save is pressed.
  function applyAnswer(values) {
    if (values.aka) setAka(values.aka)
    if (values.type) setPlaceType(values.type)
    if (values.address) setAddress(values.address)
    if (values.area) setArea(values.area)
    if (values.opened) setOpened(values.opened)
    if (values.closed) setClosed(values.closed)
    if (values.status) setStatus(values.status)
    if (values.notes) setNotes(values.notes)
    if (values.sources) setSources(values.sources)
    setAnswerFilled(true)
  }

  async function handleSave() {
    const saved = await persist()
    if (saved) onClose()
  }

  async function handleSaveAndContinue() {
    const saved = await persist()
    if (saved) setNotice('Saved — you can now add photos, files and linked items.')
  }

  // ---- cover photo ----
  // The cover is one of the location's own photos, so a new one is added to
  // Photos & files and earlier ones are kept there.
  async function addCover(file, locationId) {
    setUploading(true)
    setError('')
    try {
      const [added] = await uploadLocationFiles({ ownerId, locationId, files: [file], startOrder: files.length })
      await db.from('locations').update({ portrait_file_id: added.id }).eq('id', locationId)
      setFiles(prev => prev.some(f => f.id === added.id) ? prev : [...prev, added])
      setPortraitId(added.id)
      setPendingCover(null)
      onChanged?.()
      return true
    } catch (err) {
      setError(err.message || 'Could not add the cover photo.')
      return false
    } finally {
      setUploading(false)
    }
  }
  function chooseCover(file) {
    if (guessFileType(file) !== 'image') { setError('Please choose a picture for the cover.'); return }
    setError('')
    if (bio?.id) addCover(file, bio.id)
    else setPendingCover(file)
  }
  const cover = bio?.id ? locationPhoto({ portrait_file_id: portraitId }, files) : null

  async function handleDelete() {
    if (!bio?.id) return
    if (!confirm(`Delete the location ${bio.name}? Its attached photos and files will be deleted too. Linked archive items are kept.`)) return
    try {
      await deleteLocation(bio.id)
      onChanged?.()
      onClose()
    } catch (e) {
      setError(e.message || 'Could not delete.')
    }
  }

  // ---- files ----
  async function handleFilesChosen(e) {
    const chosen = Array.from(e.target.files || [])
    e.target.value = ''
    if (!chosen.length || !bio?.id) return
    setUploading(true)
    setError('')
    try {
      const added = await uploadLocationFiles({ ownerId, locationId: bio.id, files: chosen, startOrder: files.length })
      const next = [...files, ...added]
      setFiles(next)
      // First photo added becomes the portrait automatically, if none chosen yet.
      if (!portraitId) {
        const firstImage = next.find(f => f.file_type === 'image')
        if (firstImage) {
          setPortraitId(firstImage.id)
          await db.from('locations').update({ portrait_file_id: firstImage.id }).eq('id', bio.id)
        }
      }
      onChanged?.()
    } catch (err) {
      setError(err.message || 'Upload failed.')
    }
    setUploading(false)
  }

  async function updateCaption(file, caption) {
    setFiles(prev => prev.map(f => f.id === file.id ? { ...f, caption } : f))
  }
  async function saveCaption(file) {
    await db.from('location_files').update({ caption: file.caption || null }).eq('id', file.id)
  }

  async function makePortrait(file) {
    setPortraitId(file.id)
    await db.from('locations').update({ portrait_file_id: file.id }).eq('id', bio.id)
    onChanged?.()
  }

  async function removeFile(file) {
    if (!confirm(`Delete “${file.caption || file.original_filename || 'this file'}” from this location?`)) return
    await deleteLocationFile(file)
    setFiles(prev => prev.filter(f => f.id !== file.id))
    if (portraitId === file.id) {
      setPortraitId(null)
      await db.from('locations').update({ portrait_file_id: null }).eq('id', bio.id)
    }
    onChanged?.()
  }

  async function openFile(file) {
    if (file.file_type === 'image') { setViewingFile(file); return }
    const url = await getSignedUrl(file.file_path)
    if (url) window.open(url, '_blank', 'noopener')
  }

  // ---- linked archive items ----
  async function searchItems(e) {
    e?.preventDefault()
    const q = safeSearchTerm(itemQuery)
    if (!q) { setItemResults(null); return }
    const { data } = await db
      .from('items')
      .select('id, title, subject, project_id, file_type, date_precise, date_estimated_year')
      .or(`title.ilike.%${q}%,subject.ilike.%${q}%`)
      .limit(25)
    setItemResults(data || [])
  }

  async function linkItem(item) {
    if (!bio?.id || linked.some(l => l.id === item.id)) return
    const { error: err } = await db.from('location_items').insert({ location_id: bio.id, item_id: item.id, owner_id: ownerId })
    if (err) { setError(err.message); return }
    loadLinked(bio.id)
    onChanged?.()
  }

  async function unlinkItem(item) {
    await db.from('location_items').delete().eq('location_id', bio.id).eq('item_id', item.id)
    setLinked(prev => prev.filter(l => l.id !== item.id))
    onChanged?.()
  }

  const itemDate = it => it.date_precise || (it.date_estimated_year ? `c. ${it.date_estimated_year}` : '')

  return (
    <div className="modal-backdrop" onClick={uploading ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
        <h3 className="serif">{bio?.id ? `Location — ${bio.name}` : 'New location'}</h3>

        <CoverPhotoField path={cover?.file_path} pendingFile={pendingCover} busy={uploading || saving} onChoose={chooseCover}
          onRemove={pendingCover ? () => setPendingCover(null) : undefined}
          onView={cover ? () => setViewingFile(cover) : undefined}
          hint={bio?.id
            ? 'Shown on the location’s card. Saves straight away. You can also pick any photo below as the cover.'
            : 'Shown on the location’s card. Added when you save.'} />

        <div className="field">
          <label>Name</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus={!bio?.id} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Other names (earlier or later names)</label>
            <input value={aka} onChange={e => setAka(e.target.value)} />
          </div>
          <div className="field">
            <label>Sort as (e.g. “Artichoke”)</label>
            <input value={sortName} onChange={e => setSortName(e.target.value)} placeholder="Optional — defaults to name" />
          </div>
        </div>

        <div className="field">
          <label>Address</label>
          <input value={address} onChange={e => setAddress(e.target.value)} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Area</label>
            <input value={area} onChange={e => setArea(e.target.value)} list="location-areas" />
            <datalist id="location-areas">{areas.map(a => <option key={a} value={a} />)}</datalist>
          </div>
          <div className="field">
            <label>Type (pub, theatre, street…)</label>
            <input value={placeType} onChange={e => setPlaceType(e.target.value)} />
          </div>
        </div>

        <div className="field-row bio-three">
          <div className="field">
            <label>Opened / built</label>
            <input value={opened} onChange={e => setOpened(e.target.value)} placeholder="e.g. 1855, c. 1930" />
          </div>
          <div className="field">
            <label>Closed / demolished</label>
            <input value={closed} onChange={e => setClosed(e.target.value)} placeholder="e.g. 2002" />
          </div>
          <div className="field">
            <label>Status / now</label>
            <input value={status} onChange={e => setStatus(e.target.value)} placeholder="e.g. Open, Closed, Now flats" />
          </div>
        </div>

        <div className="field">
          <label>Description</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} style={{ minHeight: 160 }}
            placeholder="History, people, open questions…" />
        </div>

        <div className="field">
          <label>Sources and accuracy — citations, where it came from, assumptions</label>
          <textarea value={sources} onChange={e => setSources(e.target.value)} style={{ minHeight: 90 }} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Tags (comma separated)</label>
            <input value={tags} onChange={e => setTags(e.target.value)} />
          </div>
          <div className="field">
            <label>Main project (optional)</label>
            <select value={projectId} onChange={e => setProjectId(e.target.value)}>
              <option value="">— None —</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>

        {/* ---------------- Photos & files ---------------- */}
        <div className="bio-section-label" style={{ marginTop: 8 }}>Photos & files</div>
        {!bio?.id ? (
          <div className="bio-panel">
            <p style={{ fontSize: 12.5, color: 'var(--slate)', margin: '0 0 8px' }}>
              Photos and files can be added once the location is saved — now or any time later.
            </p>
            <button type="button" className="btn btn-outline" onClick={handleSaveAndContinue} disabled={saving}>
              {saving ? 'Saving…' : 'Save now and add files'}
            </button>
          </div>
        ) : (
          <div className="bio-panel">
            {files.length > 0 && (
              <div className="bio-file-list">
                {files.map(f => (
                  <div key={f.id} className={`bio-file ${portraitId === f.id ? 'is-portrait' : ''}`}>
                    <div onClick={() => openFile(f)} style={{ cursor: 'pointer' }} title="Open full size">
                      <FileThumb file={f} />
                    </div>
                    <input
                      value={f.caption || ''}
                      onChange={e => updateCaption(f, e.target.value)}
                      onBlur={() => saveCaption(f)}
                      placeholder="Caption"
                    />
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {f.file_type === 'image' && (
                        portraitId === f.id
                          ? <span className="bio-portrait-tag">Cover photo</span>
                          : <button type="button" className="btn btn-outline" style={smallBtn} onClick={() => makePortrait(f)}>Use as cover photo</button>
                      )}
                      <button type="button" className="btn btn-outline" style={dangerBtn} onClick={() => removeFile(f)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <label className="btn btn-outline" style={{ display: 'inline-block', fontSize: 12, padding: '6px 10px', opacity: uploading ? 0.6 : 1 }}>
              {uploading ? 'Uploading…' : '+ Add photos or files'}
              <input type="file" multiple onChange={handleFilesChosen} disabled={uploading}
                accept="image/*,application/pdf,text/plain,.doc,.docx" style={{ display: 'none' }} />
            </label>
            <p style={{ fontSize: 11, color: 'var(--slate)', margin: '6px 0 0' }}>
              Captions save when you click away. Files are stored with this location, separately from the 5,000-item archive.
            </p>
          </div>
        )}

        {/* ---------------- Linked archive items ---------------- */}
        {bio?.id && (
          <>
            <div className="bio-section-label" style={{ marginTop: 14 }}>Linked archive items</div>
            <div className="bio-panel">
              {linked.length > 0 ? (
                <div style={{ border: '1px solid var(--line)', borderRadius: 6, marginBottom: 10 }}>
                  {linked.map((it, i) => (
                    <div key={it.id} style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', fontSize: 12.5,
                      borderBottom: i < linked.length - 1 ? '1px solid var(--line)' : 'none',
                    }}>
                      <span style={{ flex: 1, cursor: 'pointer' }} onClick={() => onOpenItem(it)} title="Open item">
                        {it.title || 'Untitled'}
                        <span style={{ color: 'var(--slate)' }}>
                          {itemDate(it) ? ` · ${itemDate(it)}` : ''}{projectNames[it.project_id] ? ` · ${projectNames[it.project_id]}` : ''}
                        </span>
                      </span>
                      <button type="button" className="btn btn-outline" style={smallBtn} onClick={() => onOpenItem(it)}>Open</button>
                      <button type="button" className="btn btn-outline" style={dangerBtn} onClick={() => unlinkItem(it)}>Unlink</button>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: 12.5, color: 'var(--slate)', margin: '0 0 8px' }}>No archive items linked yet.</p>
              )}

              <form onSubmit={searchItems} style={{ display: 'flex', gap: 8 }}>
                <input
                  value={itemQuery}
                  onChange={e => setItemQuery(e.target.value)}
                  placeholder="Find items by title or subject…"
                  style={{ flex: 1, border: '1px solid var(--line)', borderRadius: 5, padding: '7px 10px', fontSize: 13, background: 'var(--paper)' }}
                />
                <button type="submit" className="btn btn-outline">Search</button>
              </form>
              {itemResults && (
                <div style={{ border: '1px solid var(--line)', borderRadius: 6, marginTop: 8, maxHeight: 200, overflowY: 'auto' }}>
                  {itemResults.length === 0 && <div style={{ padding: '8px 10px', fontSize: 12.5, color: 'var(--slate)' }}>Nothing found.</div>}
                  {itemResults.map(it => {
                    const already = linked.some(l => l.id === it.id)
                    return (
                      <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', fontSize: 12.5, borderBottom: '1px solid var(--line)' }}>
                        <span style={{ flex: 1 }}>
                          {it.title || 'Untitled'}
                          <span style={{ color: 'var(--slate)' }}>
                            {it.subject ? ` · ${it.subject}` : ''}{projectNames[it.project_id] ? ` · ${projectNames[it.project_id]}` : ''}
                          </span>
                        </span>
                        <button type="button" className="btn btn-outline" style={smallBtn} disabled={already} onClick={() => linkItem(it)}>
                          {already ? 'Linked' : 'Link'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
              <p style={{ fontSize: 11, color: 'var(--slate)', margin: '6px 0 0' }}>
                Links save straight away.
              </p>
            </div>
          </>
        )}

        {notice && <p style={{ fontSize: 12.5, color: 'var(--original)', marginTop: 10 }}>{notice}</p>}
        {error && <div className="login-error">{error}</div>}

        {answerFilled && <p style={{ fontSize: 12.5, color: 'var(--original)', marginTop: 10 }}>The answer has been filled in above. Check it, then press Save to keep it.</p>}
        <div className="modal-actions">
          <div>
            {bio?.id && (
              <button className="btn-outline btn" style={{ color: 'var(--rust)', borderColor: 'var(--rust)' }} onClick={handleDelete}>
                Delete location
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {bio?.id && <button className="btn btn-outline" onClick={() => setAsking(true)}>Ask AI</button>}
            <button className="btn btn-outline" onClick={onClose} disabled={uploading}>Close</button>
            <button className="btn" onClick={handleSave} disabled={saving || uploading}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </div>

      {viewingFile && <PhotoViewer file={viewingFile} ownerName={name}
        onAsk={() => { setAsking(viewingFile.file_path); setViewingFile(null) }} onClose={() => setViewingFile(null)} />}
      {asking && (
        <AskAiModal
          heading={name}
          details={[
            ['Name', name],
            ['Other names', aka],
            ['Type', placeType],
            ['Address', [address, area].filter(Boolean).join(', ')],
            ['Opened', opened],
            ['Closed', closed],
            ['Status', status],
            ['Notes', notes, 3000],
            ['Sources so far', sources],
          ]}
          images={files.filter(f => f.file_type === 'image')
            .sort((a, b) => (b.id === portraitId) - (a.id === portraitId))
            .map(f => ({ path: f.file_path, label: f.caption || f.original_filename }))}
          fields={[
            { key: 'aka', label: 'Other names', hint: 'earlier or later names', current: aka },
            { key: 'type', label: 'Type', hint: 'pub, theatre, street and so on', current: placeType },
            { key: 'address', label: 'Address', hint: 'street address', current: address },
            { key: 'area', label: 'Area', hint: 'town or district', current: area },
            { key: 'opened', label: 'Opened', hint: 'year opened or built', current: opened },
            { key: 'closed', label: 'Closed', hint: 'year closed or demolished', current: closed },
            { key: 'status', label: 'Status', hint: 'what it is now', current: status },
          ]}
          notes={notes}
          sources={sources}
          firstImage={asking === true ? undefined : asking}
          applyLabel="Fill in this entry"
          onApply={applyAnswer}
          onSaveEdited={async (file, { note, suffix }, path) => {
            const source = files.find(f => f.file_path === path)
            const [added] = await uploadLocationFiles({ ownerId, locationId: bio.id, files: [file], startOrder: files.length })
            const caption = `${source?.caption || name} (${suffix}). ${note}`
            await db.from('location_files').update({ caption }).eq('id', added.id)
            setFiles(prev => [...prev, { ...added, caption }])
            setNotice('The edited picture has been added under Photos & files.')
            onChanged?.()
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  )
}
