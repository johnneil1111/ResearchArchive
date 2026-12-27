import { useEffect, useState } from 'react'
import { db, getSignedUrl } from '../lib/db'
import {
  uploadBiographyFiles, deleteBiographyFile, deleteBiography, safeSearchTerm,
} from '../lib/biographies'
import AskAiModal from './AskAiModal'
import PhotoViewer from './PhotoViewer'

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

export default function BiographyModal({ biography, ownerId, projects, projectNames, onClose, onChanged, onOpenItem }) {
  const [bio, setBio] = useState(biography) // null until first saved
  const [name, setName] = useState(biography?.name || '')
  const [aka, setAka] = useState(biography?.also_known_as || '')
  const [sortName, setSortName] = useState(biography?.sort_name || '')
  const [dob, setDob] = useState(biography?.date_of_birth || '')
  const [birthYear, setBirthYear] = useState(biography?.birth_year_estimated || '')
  const [pob, setPob] = useState(biography?.place_of_birth || '')
  const [dod, setDod] = useState(biography?.date_of_death || '')
  const [deathYear, setDeathYear] = useState(biography?.death_year_estimated || '')
  const [pod, setPod] = useState(biography?.place_of_death || '')
  const [activeFrom, setActiveFrom] = useState(biography?.active_from || '')
  const [activeTo, setActiveTo] = useState(biography?.active_to || '')
  const [activeDecade, setActiveDecade] = useState(biography?.active_decade || '')
  const [activeNote, setActiveNote] = useState(biography?.active_note || '')
  const [addresses, setAddresses] = useState(biography?.addresses || [])
  const [notes, setNotes] = useState(biography?.notes || '')
  const [sources, setSources] = useState(biography?.source_notes || '')
  const [tags, setTags] = useState((biography?.tags || []).join(', '))
  const [projectId, setProjectId] = useState(biography?.project_id || '')
  const [portraitId, setPortraitId] = useState(biography?.portrait_file_id || null)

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

  // ---- load attached files and linked items once the person exists ----
  async function loadFiles(id) {
    const { data } = await db.from('biography_files').select('*').eq('biography_id', id).order('sort_order').order('created_at')
    setFiles(data || [])
  }
  async function loadLinked(id) {
    const { data } = await db
      .from('biography_items')
      .select('item_id, items(*)')
      .eq('biography_id', id)
      .order('created_at')
    setLinked((data || []).map(r => r.items).filter(Boolean))
  }
  useEffect(() => {
    if (bio?.id) { loadFiles(bio.id); loadLinked(bio.id) }
  }, [bio?.id])

  // ---- addresses ----
  function updateAddress(index, key, value) {
    setAddresses(prev => prev.map((a, i) => i === index ? { ...a, [key]: value } : a))
  }
  function addAddress() {
    setAddresses(prev => [...prev, { address: '', from: '', to: '', note: '' }])
  }
  function removeAddress(index) {
    setAddresses(prev => prev.filter((_, i) => i !== index))
  }
  function moveAddress(index, dir) {
    setAddresses(prev => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return next
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  // ---- save ----
  function collectFields() {
    return {
      name: name.trim(),
      also_known_as: aka.trim() || null,
      sort_name: sortName.trim() || null,
      date_of_birth: dob || null,
      birth_year_estimated: birthYear ? parseInt(birthYear, 10) : null,
      place_of_birth: pob.trim() || null,
      date_of_death: dod || null,
      death_year_estimated: deathYear ? parseInt(deathYear, 10) : null,
      place_of_death: pod.trim() || null,
      active_from: activeFrom ? parseInt(activeFrom, 10) : null,
      active_to: activeTo ? parseInt(activeTo, 10) : null,
      active_decade: activeDecade.trim() || null,
      active_note: activeNote.trim() || null,
      addresses: addresses
        .map(a => ({ address: (a.address || '').trim(), from: (a.from || '').trim(), to: (a.to || '').trim(), note: (a.note || '').trim() }))
        .filter(a => a.address || a.note),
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
      result = await db.from('biographies').update(fields).eq('id', bio.id).select().single()
    } else {
      result = await db.from('biographies').insert({ ...fields, owner_id: ownerId }).select().single()
    }
    setSaving(false)
    if (result.error) { setError(result.error.message); return null }
    setBio(result.data)
    onChanged?.()
    return result.data
  }

  // Fills the boxes in; nothing is kept until Save is pressed.
  function applyAnswer(values) {
    if (values.aka) setAka(values.aka)
    if (values.pob) setPob(values.pob)
    if (values.pod) setPod(values.pod)
    if (values.activeFrom) setActiveFrom(values.activeFrom)
    if (values.activeTo) setActiveTo(values.activeTo)
    if (values.notes) setNotes(values.notes)
    if (values.sources) setSources(values.sources)
    if (values.born) { setDob(values.born.precise || ''); setBirthYear(values.born.year || '') }
    if (values.died) { setDod(values.died.precise || ''); setDeathYear(values.died.year || '') }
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

  async function handleDelete() {
    if (!bio?.id) return
    if (!confirm(`Delete ${bio.name} from People? Its attached files will be deleted too. Linked archive items are kept.`)) return
    try {
      await deleteBiography(bio.id)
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
      const added = await uploadBiographyFiles({ ownerId, biographyId: bio.id, files: chosen, startOrder: files.length })
      const next = [...files, ...added]
      setFiles(next)
      // First photo added becomes the portrait automatically, if none chosen yet.
      if (!portraitId) {
        const firstImage = next.find(f => f.file_type === 'image')
        if (firstImage) {
          setPortraitId(firstImage.id)
          await db.from('biographies').update({ portrait_file_id: firstImage.id }).eq('id', bio.id)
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
    await db.from('biography_files').update({ caption: file.caption || null }).eq('id', file.id)
  }

  async function makePortrait(file) {
    setPortraitId(file.id)
    await db.from('biographies').update({ portrait_file_id: file.id }).eq('id', bio.id)
    onChanged?.()
  }

  async function removeFile(file) {
    if (!confirm(`Delete “${file.caption || file.original_filename || 'this file'}” from this person?`)) return
    await deleteBiographyFile(file)
    setFiles(prev => prev.filter(f => f.id !== file.id))
    if (portraitId === file.id) {
      setPortraitId(null)
      await db.from('biographies').update({ portrait_file_id: null }).eq('id', bio.id)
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
    const { error: err } = await db.from('biography_items').insert({ biography_id: bio.id, item_id: item.id, owner_id: ownerId })
    if (err) { setError(err.message); return }
    loadLinked(bio.id)
    onChanged?.()
  }

  async function unlinkItem(item) {
    await db.from('biography_items').delete().eq('biography_id', bio.id).eq('item_id', item.id)
    setLinked(prev => prev.filter(l => l.id !== item.id))
    onChanged?.()
  }

  const itemDate = it => it.date_precise || (it.date_estimated_year ? `c. ${it.date_estimated_year}` : '')

  return (
    <div className="modal-backdrop" onClick={uploading ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
        <h3 className="serif">{bio?.id ? `Person — ${bio.name}` : 'New person'}</h3>

        <div className="field">
          <label>Name</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus={!bio?.id} />
        </div>

        <div className="field-row">
          <div className="field">
            <label>Also known as (stage / maiden name etc.)</label>
            <input value={aka} onChange={e => setAka(e.target.value)} />
          </div>
          <div className="field">
            <label>Sort as (e.g. “Retford, Ella”)</label>
            <input value={sortName} onChange={e => setSortName(e.target.value)} placeholder="Optional — defaults to name" />
          </div>
        </div>

        <div className="bio-section-label">Birth</div>
        <div className="field-row bio-three">
          <div className="field">
            <label>Date of birth</label>
            <input type="date" value={dob} onChange={e => { setDob(e.target.value); if (e.target.value) setBirthYear('') }} />
          </div>
          <div className="field">
            <label>Or estimated year</label>
            <input type="number" placeholder="e.g. 1890" value={birthYear}
              onChange={e => { setBirthYear(e.target.value); if (e.target.value) setDob('') }} />
          </div>
          <div className="field">
            <label>Place of birth</label>
            <input value={pob} onChange={e => setPob(e.target.value)} />
          </div>
        </div>

        <div className="bio-section-label">Death</div>
        <div className="field-row bio-three">
          <div className="field">
            <label>Date of death</label>
            <input type="date" value={dod} onChange={e => { setDod(e.target.value); if (e.target.value) setDeathYear('') }} />
          </div>
          <div className="field">
            <label>Or estimated year</label>
            <input type="number" placeholder="e.g. 1970" value={deathYear}
              onChange={e => { setDeathYear(e.target.value); if (e.target.value) setDod('') }} />
          </div>
          <div className="field">
            <label>Place of death</label>
            <input value={pod} onChange={e => setPod(e.target.value)} />
          </div>
        </div>

        <div className="bio-section-label">Relevant period (when active in their career)</div>
        <div className="field-row bio-three">
          <div className="field">
            <label>From (year)</label>
            <input type="number" placeholder="e.g. 1952" value={activeFrom} onChange={e => setActiveFrom(e.target.value)} />
          </div>
          <div className="field">
            <label>To (year)</label>
            <input type="number" placeholder="e.g. 1959" value={activeTo} onChange={e => setActiveTo(e.target.value)} />
          </div>
          <div className="field">
            <label>Or decade, if unclear</label>
            <select value={activeDecade} onChange={e => setActiveDecade(e.target.value)}>
              <option value="">—</option>
              {Array.from({ length: 23 }, (_, i) => `${1800 + i * 10}s`).map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        </div>
        <div className="field">
          <label>Period note / assumptions</label>
          <input value={activeNote} onChange={e => setActiveNote(e.target.value)} placeholder="How the period was worked out" />
        </div>

        <div className="field">
          <label>Addresses</label>
          {addresses.length > 0 && (
            <div className="bio-address-list">
              {addresses.map((a, i) => (
                <div key={i} className="bio-address">
                  <textarea
                    value={a.address}
                    onChange={e => updateAddress(i, 'address', e.target.value)}
                    placeholder="Address"
                    rows={2}
                  />
                  <div className="bio-address-row">
                    <input value={a.from} onChange={e => updateAddress(i, 'from', e.target.value)} placeholder="From (e.g. 1921, c. 1930)" />
                    <input value={a.to} onChange={e => updateAddress(i, 'to', e.target.value)} placeholder="To" />
                  </div>
                  <input value={a.note} onChange={e => updateAddress(i, 'note', e.target.value)} placeholder="Source / note (e.g. 1921 census, electoral roll)" />
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-outline" style={smallBtn} onClick={() => moveAddress(i, -1)} disabled={i === 0}>↑</button>
                    <button type="button" className="btn btn-outline" style={smallBtn} onClick={() => moveAddress(i, 1)} disabled={i === addresses.length - 1}>↓</button>
                    <button type="button" className="btn btn-outline" style={dangerBtn} onClick={() => removeAddress(i)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div>
            <button type="button" className="btn btn-outline" style={{ fontSize: 12, padding: '6px 10px' }} onClick={addAddress}>+ Add address</button>
          </div>
        </div>

        <div className="field">
          <label>Notes</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} style={{ minHeight: 140 }}
            placeholder="Career, family, open questions…" />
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
              Photos and files can be added once the person is saved — now or any time later.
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
                          ? <span className="bio-portrait-tag">Portrait</span>
                          : <button type="button" className="btn btn-outline" style={smallBtn} onClick={() => makePortrait(f)}>Use as portrait</button>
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
              Captions save when you click away. Files are stored with this person, separately from the 5,000-item archive.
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
                Links save straight away. You can also link people from an item's own metadata window.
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
                Delete person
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
            ['Also known as', aka],
            ['Born', [dob || (birthYear ? `about ${birthYear}` : ''), pob].filter(Boolean).join(', ')],
            ['Died', [dod || (deathYear ? `about ${deathYear}` : ''), pod].filter(Boolean).join(', ')],
            ['Active', [activeFrom, activeTo].filter(Boolean).join(' to ') || activeDecade],
            ['Notes', notes, 3000],
            ['Sources so far', sources],
          ]}
          images={files.filter(f => f.file_type === 'image')
            .sort((a, b) => (b.id === portraitId) - (a.id === portraitId))
            .map(f => ({ path: f.file_path, label: f.caption || f.original_filename }))}
          fields={[
            { key: 'aka', label: 'Also known as', hint: 'stage, maiden or other names', current: aka },
            { key: 'born', label: 'Born', hint: 'YYYY-MM-DD if known exactly, otherwise about YYYY', kind: 'date', current: dob || (birthYear ? `about ${birthYear}` : '') },
            { key: 'pob', label: 'Place of birth', hint: 'town and county or country', current: pob },
            { key: 'died', label: 'Died', hint: 'YYYY-MM-DD if known exactly, otherwise about YYYY', kind: 'date', current: dod || (deathYear ? `about ${deathYear}` : '') },
            { key: 'pod', label: 'Place of death', hint: 'town and county or country', current: pod },
            { key: 'activeFrom', label: 'Active from', hint: 'YYYY', kind: 'year', current: activeFrom },
            { key: 'activeTo', label: 'Active to', hint: 'YYYY', kind: 'year', current: activeTo },
          ]}
          notes={notes}
          sources={sources}
          firstImage={asking === true ? undefined : asking}
          applyLabel="Fill in this entry"
          onApply={applyAnswer}
          onSaveEdited={async (file, { note, suffix }, path) => {
            const source = files.find(f => f.file_path === path)
            const [added] = await uploadBiographyFiles({ ownerId, biographyId: bio.id, files: [file], startOrder: files.length })
            const caption = `${source?.caption || name} (${suffix}). ${note}`
            await db.from('biography_files').update({ caption }).eq('id', added.id)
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
