import { idbGet, idbSet, idbDelete } from './idb'
import { readArchive, writeArchive, archiveETag, deleteStoredFile } from './onedrive'

// The whole archive is held in memory as plain tables and saved to
// OneDrive as one archive.json file.
//
// Saving: every change is applied straight away on screen and recorded in
// a list of pending changes; a moment later the archive is saved. The save
// only succeeds if archive.json hasn't been changed elsewhere since it was
// loaded. If it has (you edited on the other device in between), the
// latest copy is fetched, your pending changes are re-applied on top of it,
// and it's saved again — so neither device's edits are lost.
//
// Pending changes are also kept on this device, so closing the tab or
// losing the connection before a save finishes doesn't lose them; they're
// saved next time the app opens.

// Bump SCHEMA whenever a table is added. Each saved archive.json records
// the schema of the app that wrote it; an older copy of the app (say, a
// phone that hasn't picked up the latest version yet) sees a newer number
// and refuses to save, rather than writing the file back without the
// sections it doesn't know about.
export const SCHEMA = 4

export const TABLES = ['projects', 'folders', 'items', 'saved_views', 'biographies', 'biography_files', 'biography_items', 'documents', 'locations', 'location_files', 'location_items']

const DEFAULTS = {
  projects: () => ({ description: null, date_start: null, date_end: null, metadata: {}, sort_order: 0 }),
  folders: () => ({ description: null, metadata: {}, sort_order: 0 }),
  items: () => ({
    project_id: null, folder_id: null, title: null, subject: null, location: null,
    date_precise: null, date_estimated_year: null, version_type: 'original', parent_item_id: null,
    file_path: null, file_type: null, thumbnail_path: null, notes: null, source_notes: null, tags: [],
    ocr_text: null, file_hash: null, phash: null, original_filename: null,
    onedrive_synced_at: null, onedrive_synced_hash: null, sort_order: null,
    body_text: null, linked_image_ids: [], image_quality: null,
  }),
  saved_views: () => ({ filters: {} }),
  biographies: () => ({
    also_known_as: null, sort_name: null, date_of_birth: null, birth_year_estimated: null, place_of_birth: null,
    date_of_death: null, death_year_estimated: null, place_of_death: null, addresses: [], notes: null, source_notes: null,
    tags: [], portrait_file_id: null, project_id: null,
  }),
  biography_files: () => ({ file_type: null, original_filename: null, caption: null, sort_order: 0 }),
  biography_items: () => ({}),
  locations: () => ({
    also_known_as: null, sort_name: null, address: null, area: null, place_type: null, status: null,
    date_opened: null, date_closed: null, notes: null, source_notes: null, tags: [], portrait_file_id: null, project_id: null, sort_order: null,
  }),
  location_files: () => ({ file_type: null, original_filename: null, caption: null, sort_order: 0 }),
  location_items: () => ({}),
  documents: () => ({
    title: null, subject: null, author: null, doc_type: null, date_precise: null, date_estimated_year: null,
    location: null, project_ids: [], tags: [], notes: null, source_notes: null, file_path: null, file_type: null,
    original_filename: null, file_size: null, page_count: null, file_hash: null, text_path: null, text_chars: null,
    cover_path: null,
  }),
}

const HAS_UPDATED_AT = new Set(['projects', 'folders', 'items', 'biographies', 'documents', 'locations'])
// biography_items has no id of its own — its key is the pair.
export const rowKey = (table, row) =>
  table === 'biography_items' ? `${row.biography_id}|${row.item_id}`
  : table === 'location_items' ? `${row.location_id}|${row.item_id}`
  : row.id

function emptyTables() {
  return Object.fromEntries(TABLES.map(t => [t, []]))
}

let state = { tables: emptyTables() }
let eTag = null
let pending = []
let accountKey = 'default'
let saveTimer = null
let saving = false
let status = { state: 'idle', message: '' } // idle | saving | saved | offline | error
const listeners = new Set()

function emit(kind) {
  for (const fn of listeners) { try { fn(kind, status) } catch { /* ignore */ } }
}
function setStatus(state, message = '') {
  status = { state, message }
  emit('status')
}

export function subscribe(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getStatus() { return status }
export function getTables() { return state.tables }
export function hasPendingChanges() { return pending.length > 0 }

const cacheKey = () => `archive:${accountKey}`
const pendingKey = () => `pending:${accountKey}`

// Set when the archive was last saved by a newer version of the app.
let tooOld = false
const TOO_OLD_MESSAGE = 'This archive was saved by a newer version of the app. Close and reopen the app (or refresh the page) to update it — changes on this device won’t be saved until then.'

function normalise(data) {
  const tables = emptyTables()
  for (const t of TABLES) {
    const rows = data?.tables?.[t]
    if (Array.isArray(rows)) tables[t] = rows.map(r => ({ ...DEFAULTS[t](), ...r }))
  }
  // Keep any section this version doesn't know about exactly as it was,
  // so saving never throws it away.
  for (const [t, rows] of Object.entries(data?.tables || {})) {
    if (!TABLES.includes(t)) tables[t] = rows
  }
  const fileSchema = Number(data?.schema) || 0
  if (fileSchema > SCHEMA) tooOld = true
  return { version: 1, schema: Math.max(SCHEMA, fileSchema), tables }
}

async function persistLocal() {
  clearTimeout(cacheTimer)
  await idbSet(cacheKey(), { data: state, eTag })
  await idbSet(pendingKey(), pending)
}

// The full local copy can be several MB, so after an edit it's refreshed
// a moment later rather than on every single change (dragging a card can
// produce dozens). The list of pending changes is small and saved at once.
let cacheTimer = null
function persistSoon() {
  idbSet(pendingKey(), pending)
  clearTimeout(cacheTimer)
  cacheTimer = setTimeout(() => { idbSet(cacheKey(), { data: state, eTag }) }, 1500)
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

/** Loads the archive for the signed-in account. Uses the copy on this device if OneDrive can't be reached. */
export async function load(account) {
  accountKey = account || 'default'
  const local = await idbGet(cacheKey())
  pending = (await idbGet(pendingKey())) || []

  try {
    const remote = await readArchive()
    state = remote ? normalise(remote.data) : { version: 1, tables: emptyTables() }
    eTag = remote?.eTag || null
    if (pending.length) {
      for (const op of pending) applyOp(op)
      scheduleSave(0)
    }
    await persistLocal()
    if (tooOld) setStatus('error', TOO_OLD_MESSAGE)
    else setStatus(pending.length ? 'saving' : 'saved')
    return { fromCache: false }
  } catch (e) {
    if (local?.data) {
      state = normalise(local.data)
      eTag = local.eTag
      for (const op of pending) applyOp(op)
      setStatus('offline', 'Showing the copy saved on this device — changes will be saved to OneDrive when you’re back online.')
      return { fromCache: true }
    }
    throw e
  }
}

/** Checks OneDrive for changes made on another device, and reloads if there are any. */
export async function refreshIfChanged() {
  if (saving || pending.length) return false
  try {
    const latest = await archiveETag()
    if (latest && latest !== eTag) {
      const remote = await readArchive()
      if (!remote || saving || pending.length) return false
      state = normalise(remote.data)
      eTag = remote.eTag
      await persistLocal()
      emit('remote')
      return true
    }
  } catch { /* offline — try again later */ }
  return false
}

/** Replaces the entire archive — used by the one-off import from Supabase. */
export async function replaceAll(tables) {
  state = normalise({ tables })
  pending = [{ type: 'replaceAll', tables: state.tables }]
  await persistLocal()
  await flush()
}

// ---------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------

function nowIso() { return new Date().toISOString() }

function applyOp(op) {
  const T = state.tables
  switch (op.type) {
    case 'replaceAll':
      state.tables = JSON.parse(JSON.stringify(op.tables))
      break
    case 'insert': {
      const keys = new Set(T[op.table].map(r => rowKey(op.table, r)))
      for (const row of op.rows) {
        if (!keys.has(rowKey(op.table, row))) T[op.table].push(row)
      }
      break
    }
    case 'update': {
      const keys = new Set(op.keys)
      T[op.table] = T[op.table].map(r => keys.has(rowKey(op.table, r)) ? { ...r, ...op.fields } : r)
      break
    }
    case 'delete':
      deleteWithCascade(op.table, new Set(op.keys))
      break
  }
}

// The same "what happens to related records" rules the Supabase database had.
function deleteWithCascade(table, keys) {
  const T = state.tables
  T[table] = T[table].filter(r => !keys.has(rowKey(table, r)))
  const has = (v) => v && keys.has(v)

  if (table === 'projects') {
    const folderIds = new Set(T.folders.filter(f => has(f.project_id)).map(f => f.id))
    T.folders = T.folders.filter(f => !has(f.project_id))
    T.saved_views = T.saved_views.filter(v => !has(v.project_id))
    T.items = T.items.map(i => (has(i.project_id) || folderIds.has(i.folder_id))
      ? { ...i, project_id: has(i.project_id) ? null : i.project_id, folder_id: folderIds.has(i.folder_id) ? null : i.folder_id }
      : i)
    T.biographies = T.biographies.map(b => has(b.project_id) ? { ...b, project_id: null } : b)
    T.locations = T.locations.map(l => has(l.project_id) ? { ...l, project_id: null } : l)
    // Documents stay in the library; they're just no longer linked to the deleted project.
    T.documents = T.documents.map(d => (d.project_ids || []).some(has)
      ? { ...d, project_ids: d.project_ids.filter(id => !has(id)) } : d)
  }
  if (table === 'folders') {
    T.items = T.items.map(i => has(i.folder_id) ? { ...i, folder_id: null } : i)
  }
  if (table === 'items') {
    T.items = T.items.map(i => has(i.parent_item_id) ? { ...i, parent_item_id: null } : i)
    T.items = T.items.map(i => (i.linked_image_ids || []).some(has)
      ? { ...i, linked_image_ids: i.linked_image_ids.filter(id => !has(id)) } : i)
    T.biography_items = T.biography_items.filter(l => !has(l.item_id))
    T.location_items = T.location_items.filter(l => !has(l.item_id))
  }
  if (table === 'biographies') {
    T.biography_files = T.biography_files.filter(f => !has(f.biography_id))
    T.biography_items = T.biography_items.filter(l => !has(l.biography_id))
  }
  if (table === 'locations') {
    T.location_files = T.location_files.filter(f => !has(f.location_id))
    T.location_items = T.location_items.filter(l => !has(l.location_id))
  }
}

function record(op) {
  applyOp(op)
  pending.push(op)
  persistSoon()
  scheduleSave()
}

export function insertRows(table, rows, ownerId) {
  const created = rows.map(r => {
    const row = { ...DEFAULTS[table](), ...r }
    if (table !== 'biography_items' && table !== 'location_items' && !row.id) row.id = crypto.randomUUID()
    if (ownerId && !row.owner_id) row.owner_id = ownerId
    row.created_at = row.created_at || nowIso()
    if (HAS_UPDATED_AT.has(table)) row.updated_at = row.updated_at || row.created_at
    return row
  })
  record({ type: 'insert', table, rows: created })
  return created
}

export function updateRows(table, keys, fields) {
  if (!keys.length) return
  const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
  if (HAS_UPDATED_AT.has(table)) clean.updated_at = nowIso()
  record({ type: 'update', table, keys, fields: clean })
}

export function deleteRows(table, keys) {
  if (!keys.length) return
  // Items' files go to the OneDrive recycle bin with them (recoverable for 30 days there).
  if (table === 'items') {
    const doomed = state.tables.items.filter(i => keys.includes(i.id))
    for (const i of doomed) {
      if (i.file_path) deleteStoredFile(i.file_path).catch(() => {})
      if (i.thumbnail_path && i.thumbnail_path !== i.file_path) deleteStoredFile(i.thumbnail_path).catch(() => {})
    }
  }
  // A document's file, its extracted text and its cover photo go to the OneDrive recycle bin too.
  if (table === 'documents') {
    const doomed = state.tables.documents.filter(d => keys.includes(d.id))
    for (const d of doomed) {
      if (d.file_path) deleteStoredFile(d.file_path).catch(() => {})
      if (d.text_path) deleteStoredFile(d.text_path).catch(() => {})
      if (d.cover_path) deleteStoredFile(d.cover_path).catch(() => {})
    }
  }
  record({ type: 'delete', table, keys })
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

function scheduleSave(delay = 1200) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { flush() }, delay)
}

export async function flush() {
  clearTimeout(saveTimer)
  if (saving || !pending.length) return
  if (tooOld) { setStatus('error', TOO_OLD_MESSAGE); return }
  if (!navigator.onLine) { setStatus('offline', 'Offline — changes are kept on this device and will be saved when you reconnect.'); return }
  saving = true
  setStatus('saving')
  const sending = pending.length

  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        eTag = await writeArchive(state, eTag)
        break
      } catch (e) {
        if (e.status !== 412 && e.status !== 409) throw e
        // Changed on another device since it was loaded: merge and retry.
        const remote = await readArchive()
        state = remote ? normalise(remote.data) : { version: 1, tables: emptyTables() }
        eTag = remote?.eTag || null
        if (tooOld) { setStatus('error', TOO_OLD_MESSAGE); return }
        for (const op of pending) applyOp(op)
        emit('remote')
        if (attempt === 3) throw e
      }
    }
    pending = pending.slice(sending)
    await persistLocal()
    setStatus(pending.length ? 'saving' : 'saved')
  } catch (e) {
    setStatus('error', `Couldn’t save to OneDrive (${e.message}). Your changes are kept on this device and will be retried.`)
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { flush() }, 30000)
  } finally {
    saving = false
  }
  if (pending.length && status.state !== 'error') scheduleSave(200)
}

export async function clearLocalCopy() {
  await idbDelete(cacheKey())
  await idbDelete(pendingKey())
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (pending.length) flush() })
  window.addEventListener('beforeunload', (e) => {
    if (pending.length) { flush(); e.preventDefault(); e.returnValue = '' }
  })
}
