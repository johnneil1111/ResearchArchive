import { db, BUCKET } from './db'
import { generateThumbnail, estimateImageQuality } from './fileTools'

/** Saves an edited picture as a new version linked to the item it came from. The original is left alone. */
export async function saveEditedVersion(item, file, { title, sourceNotes } = {}) {
  const uid = crypto.randomUUID()
  const path = `${item.owner_id}/${item.project_id}/${uid}-${file.name}`
  const { error: uploadErr } = await db.storage.from(BUCKET).upload(path, file)
  if (uploadErr) throw uploadErr

  let thumbPath = path
  try {
    const thumbBlob = await generateThumbnail(file)
    if (thumbBlob) {
      const tPath = `${item.owner_id}/${item.project_id}/thumbs/${uid}-thumb.jpg`
      const { error: thumbErr } = await db.storage.from(BUCKET).upload(tPath, thumbBlob)
      if (!thumbErr) thumbPath = tPath
    }
  } catch { /* thumbnail is a nice-to-have, not required */ }

  const { error: insertErr } = await db.from('items').insert({
    owner_id: item.owner_id,
    project_id: item.project_id,
    folder_id: item.folder_id,
    title: title || (item.title ? `${item.title} (edited)` : 'Edited image'),
    subject: item.subject,
    location: item.location,
    date_precise: item.date_precise,
    date_estimated_year: item.date_estimated_year,
    version_type: 'modified',
    parent_item_id: item.id,
    file_path: path,
    file_type: 'image',
    thumbnail_path: thumbPath,
    original_filename: file.name,
    tags: item.tags || [],
    image_quality: await estimateImageQuality(file).catch(() => null),
    ...(sourceNotes ? { source_notes: sourceNotes } : {}),
  })
  if (insertErr) throw insertErr
}
