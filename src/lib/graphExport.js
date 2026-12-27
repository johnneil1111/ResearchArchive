const GRAPH_BASE = 'https://graph.microsoft.com/v1.0'

async function graphFetch(token, url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const err = new Error(`Graph API error ${res.status}: ${text.slice(0, 200)}`)
    err.status = res.status
    throw err
  }
  return res
}

/**
 * Ensures a folder path exists under OneDrive root (creating any missing
 * levels), returning the id of the deepest folder. Results are cached in
 * the supplied Map for the duration of one export run.
 */
export async function getOrCreateFolderPath(token, segments, cache) {
  let parentId = null
  let pathSoFar = ''

  for (const name of segments) {
    pathSoFar = pathSoFar ? `${pathSoFar}/${name}` : name
    if (cache.has(pathSoFar)) { parentId = cache.get(pathSoFar); continue }

    const encodedPath = pathSoFar.split('/').map(encodeURIComponent).join('/')
    let id = null
    try {
      const res = await graphFetch(token, `${GRAPH_BASE}/me/drive/root:/${encodedPath}`)
      id = (await res.json()).id
    } catch (e) {
      if (e.status !== 404) throw e
      const parentUrl = parentId
        ? `${GRAPH_BASE}/me/drive/items/${parentId}/children`
        : `${GRAPH_BASE}/me/drive/root/children`
      const res = await graphFetch(token, parentUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'rename' }),
      })
      id = (await res.json()).id
    }
    cache.set(pathSoFar, id)
    parentId = id
  }
  return parentId
}

async function uploadSimple(token, folderId, filename, blob, mimeType) {
  const res = await graphFetch(
    token,
    `${GRAPH_BASE}/me/drive/items/${folderId}:/${encodeURIComponent(filename)}:/content`,
    { method: 'PUT', headers: { 'Content-Type': mimeType || 'application/octet-stream' }, body: blob }
  )
  return res.json()
}

async function uploadChunked(token, folderId, filename, blob) {
  const sessionRes = await graphFetch(
    token,
    `${GRAPH_BASE}/me/drive/items/${folderId}:/${encodeURIComponent(filename)}:/createUploadSession`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
    }
  )
  const { uploadUrl } = await sessionRes.json()

  const chunkSize = 5 * 1024 * 1024 // must be a multiple of 320 KiB
  const total = blob.size
  let start = 0
  let last = null

  while (start < total) {
    const end = Math.min(start + chunkSize, total)
    const chunk = blob.slice(start, end)
    // Upload-session URLs are pre-authenticated — no Authorization header here.
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': String(end - start),
        'Content-Range': `bytes ${start}-${end - 1}/${total}`,
      },
      body: chunk,
    })
    if (!res.ok && res.status !== 202) {
      const text = await res.text().catch(() => '')
      throw new Error(`Upload chunk failed ${res.status}: ${text.slice(0, 200)}`)
    }
    last = res.status === 202 ? null : await res.json()
    start = end
  }
  return last
}

export async function uploadFile(token, folderId, filename, blob, mimeType) {
  if (blob.size < 4 * 1024 * 1024) return uploadSimple(token, folderId, filename, blob, mimeType)
  return uploadChunked(token, folderId, filename, blob)
}

export function guessExtension(fileType) {
  if (fileType === 'image') return '.jpg'
  if (fileType === 'pdf') return '.pdf'
  if (fileType === 'text') return '.txt'
  return ''
}

function csvEscape(value) {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

export function buildProjectCsv(items, folderNameById, itemTitleById) {
  const headers = [
    'Folder', 'Title', 'Subject', 'Location', 'Date', 'Version type',
    'Linked source', 'Tags', 'Notes', 'Sources and accuracy', 'OCR text', 'File name',
  ]
  const rows = [headers]
  for (const item of items) {
    const dateStr = item.date_precise || (item.date_estimated_year ? `c. ${item.date_estimated_year}` : '')
    rows.push([
      item.folder_id ? (folderNameById[item.folder_id] || 'Unfiled') : 'Unfiled',
      item.title || '',
      item.subject || '',
      item.location || '',
      dateStr,
      item.version_type || '',
      item.parent_item_id ? (itemTitleById[item.parent_item_id] || '') : '',
      (item.tags || []).join('; '),
      item.notes || '',
      item.source_notes || '',
      item.ocr_text || '',
      item.original_filename || '',
    ])
  }
  return rows.map(r => r.map(csvEscape).join(',')).join('\r\n')
}
