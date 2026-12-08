import { db, BUCKET } from './db'
import { guessFileType } from './biographies'

// Locations: places in your research (pubs, theatres, streets, buildings),
// kept alongside Biographies with their own photos, files and item links.

/** The file to show as a location's picture: the chosen one, else the first photo. */
export function locationPhoto(loc, files) {
  const list = files || loc.location_files || []
  return list.find(f => f.id === loc.portrait_file_id) || list.find(f => f.file_type === 'image') || null
}

/** Short dates line for cards, e.g. "1855 – 2002", "Opened 1869", "Closed 1980s". */
export function datesShort(loc) {
  const o = loc.date_opened, c = loc.date_closed
  if (o && c) return `${o} – ${c}`
  if (o) return `Opened ${o}`
  if (c) return `Closed ${c}`
  return ''
}

export async function fetchLocations() {
  const { data, error } = await db
    .from('locations')
    .select('*, location_files(id, file_path, file_type), location_items(count)')
    .order('sort_name', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true })
  if (error) throw error

  // Which projects each location appears in through its linked archive items.
  const [{ data: links }, { data: items }] = await Promise.all([
    db.from('location_items').select('location_id, item_id'),
    db.from('items').select('id, project_id'),
  ])
  const itemProject = new Map((items || []).map(i => [i.id, i.project_id]))
  const linkedProjects = new Map()
  for (const l of links || []) {
    const pid = itemProject.get(l.item_id)
    if (!pid) continue
    if (!linkedProjects.has(l.location_id)) linkedProjects.set(l.location_id, new Set())
    linkedProjects.get(l.location_id).add(pid)
  }
  return (data || []).map(l => ({ ...l, linked_project_ids: [...(linkedProjects.get(l.id) || [])] }))
}

export async function uploadLocationFiles({ ownerId, locationId, files, startOrder = 0 }) {
  const rows = []
  let order = startOrder
  for (const file of files) {
    const path = `${ownerId}/locations/${locationId}/${crypto.randomUUID()}-${file.name}`
    const { error } = await db.storage.from(BUCKET).upload(path, file)
    if (error) throw new Error(`Failed to upload ${file.name}: ${error.message}`)
    rows.push({
      owner_id: ownerId,
      location_id: locationId,
      file_path: path,
      file_type: guessFileType(file),
      original_filename: file.name,
      caption: file.name.replace(/\.[^/.]+$/, ''),
      sort_order: order++,
    })
  }
  const { data, error } = await db.from('location_files').insert(rows).select()
  if (error) throw error
  return data
}

export async function deleteLocationFile(file) {
  await db.storage.from(BUCKET).remove([file.file_path])
  await db.from('location_files').delete().eq('id', file.id)
}

/** Deletes a location, its attached files (from storage too) and its item links. Archive items themselves are kept. */
export async function deleteLocation(locationId) {
  const { data: files } = await db.from('location_files').select('file_path').eq('location_id', locationId)
  if (files && files.length) {
    await db.storage.from(BUCKET).remove(files.map(f => f.file_path))
  }
  const { error } = await db.from('locations').delete().eq('id', locationId)
  if (error) throw error
}
