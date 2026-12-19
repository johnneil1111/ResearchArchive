import { db, BUCKET } from './db'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "1890-03-12" → "12 Mar 1890" */
export function formatDate(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  if (!y) return iso
  return `${d} ${MONTHS[(m || 1) - 1]} ${y}`
}

/** Short life span for cards, e.g. "1890 – 1970", "c. 1890 – ?", "b. 1932". */
export function lifeSpanShort(bio) {
  const birth = bio.date_of_birth ? bio.date_of_birth.slice(0, 4) : bio.birth_year_estimated ? `c. ${bio.birth_year_estimated}` : null
  const death = bio.date_of_death ? bio.date_of_death.slice(0, 4) : bio.death_year_estimated ? `c. ${bio.death_year_estimated}` : null
  if (!birth && !death) return ''
  if (birth && !death) return `b. ${birth}`
  return `${birth || '?'} – ${death}`
}

/**
 * Relevant period — when the person was active in their career.
 * Stored as active_from / active_to (years) or, where those are unclear,
 * active_decade (e.g. "1950s"); active_note records any assumptions.
 */
export function periodRange(bio) {
  const from = Number(bio.active_from) || null
  const to = Number(bio.active_to) || null
  if (from || to) return [from || to, to || from]
  const m = /^(\d{4})s$/.exec(bio.active_decade || '')
  if (m) return [Number(m[1]), Number(m[1]) + 9]
  return null
}

/** Short label, e.g. "Active 1952–1957", "Active 1950s". */
export function periodLabel(bio) {
  const from = bio.active_from, to = bio.active_to
  if (from || to) return from && to && from !== to ? `Active ${from}–${to}` : `Active ${from || to}`
  if (bio.active_decade) return `Active ${bio.active_decade}`
  return ''
}

/** The decade(s) a person's period falls in, for the decade filter. */
export function periodDecades(bio) {
  const r = periodRange(bio)
  if (!r) return []
  const out = []
  for (let d = Math.floor(r[0] / 10) * 10; d <= r[1]; d += 10) out.push(`${d}s`)
  return out
}

/** Full birth / death lines, e.g. "12 Mar 1890, Leeds" or "c. 1890". */
export function birthLine(bio) {
  const when = bio.date_of_birth ? formatDate(bio.date_of_birth) : bio.birth_year_estimated ? `c. ${bio.birth_year_estimated}` : ''
  return [when, bio.place_of_birth].filter(Boolean).join(', ')
}
export function deathLine(bio) {
  const when = bio.date_of_death ? formatDate(bio.date_of_death) : bio.death_year_estimated ? `c. ${bio.death_year_estimated}` : ''
  return [when, bio.place_of_death].filter(Boolean).join(', ')
}

export function guessFileType(file) {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type === 'application/pdf') return 'pdf'
  const name = file.name.toLowerCase()
  if (name.endsWith('.docx') || name.endsWith('.doc')) return 'document'
  if (file.type.startsWith('text/')) return 'text'
  return 'other'
}

/** The file to show as a person's picture: the chosen portrait, else the first photo. */
export function portraitFile(bio, files) {
  const list = files || bio.biography_files || []
  return list.find(f => f.id === bio.portrait_file_id) || list.find(f => f.file_type === 'image') || null
}

export async function fetchBiographies() {
  const { data, error } = await db
    .from('biographies')
    .select('*, biography_files(id, file_path, file_type), biography_items(count)')
    .order('sort_name', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true })
  if (error) throw error

  // Which projects each person appears in through their linked archive
  // items — so filtering by project also finds people whose "main project"
  // isn't set but who are linked to items there.
  const [{ data: links }, { data: items }] = await Promise.all([
    db.from('biography_items').select('biography_id, item_id'),
    db.from('items').select('id, project_id'),
  ])
  const itemProject = new Map((items || []).map(i => [i.id, i.project_id]))
  const linkedProjects = new Map()
  for (const l of links || []) {
    const pid = itemProject.get(l.item_id)
    if (!pid) continue
    if (!linkedProjects.has(l.biography_id)) linkedProjects.set(l.biography_id, new Set())
    linkedProjects.get(l.biography_id).add(pid)
  }
  return (data || []).map(b => ({ ...b, linked_project_ids: [...(linkedProjects.get(b.id) || [])] }))
}

export async function uploadBiographyFiles({ ownerId, biographyId, files, startOrder = 0 }) {
  const rows = []
  let order = startOrder
  for (const file of files) {
    const path = `${ownerId}/biographies/${biographyId}/${crypto.randomUUID()}-${file.name}`
    const { error } = await db.storage.from(BUCKET).upload(path, file)
    if (error) throw new Error(`Failed to upload ${file.name}: ${error.message}`)
    rows.push({
      owner_id: ownerId,
      biography_id: biographyId,
      file_path: path,
      file_type: guessFileType(file),
      original_filename: file.name,
      caption: file.name.replace(/\.[^/.]+$/, ''),
      sort_order: order++,
    })
  }
  const { data, error } = await db.from('biography_files').insert(rows).select()
  if (error) throw error
  return data
}

export async function deleteBiographyFile(file) {
  await db.storage.from(BUCKET).remove([file.file_path])
  await db.from('biography_files').delete().eq('id', file.id)
}

/** Deletes a person, their attached files (from storage too) and their item links. Archive items themselves are kept. */
export async function deleteBiography(biographyId) {
  const { data: files } = await db.from('biography_files').select('file_path').eq('biography_id', biographyId)
  if (files && files.length) {
    await db.storage.from(BUCKET).remove(files.map(f => f.file_path))
  }
  const { error } = await db.from('biographies').delete().eq('id', biographyId)
  if (error) throw error
}

/** Strips characters that would break a PostgREST or() filter. */
export function safeSearchTerm(q) {
  return (q || '').replace(/[,()%*\\]/g, ' ').trim()
}
