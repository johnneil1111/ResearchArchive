import { getGraphToken } from './msal'

// Everything the app stores lives under one folder in your OneDrive:
//
//   Research Archive Data/
//     archive.json      ← all metadata: projects, folders, items, biographies…
//     files/…           ← the photos, cuttings and documents themselves
//
// OneDrive keeps version history for archive.json automatically, so an
// earlier state of the whole archive can be restored from OneDrive's
// "Version history" if ever needed.

const GRAPH = 'https://graph.microsoft.com/v1.0'
export const DATA_ROOT = 'Research Archive Data'
export const ARCHIVE_FILE = `${DATA_ROOT}/archive.json`
const SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024

export class GraphError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

async function graph(path, options = {}, { raw = false } = {}) {
  const token = await getGraphToken()
  const res = await fetch(path.startsWith('http') ? path : `${GRAPH}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new GraphError(res.status, `OneDrive error ${res.status}: ${text.slice(0, 200)}`)
  }
  if (raw) return res
  if (res.status === 204) return null
  return res.json()
}

// OneDrive forbids some characters in names ( " * : < > ? / \ | ) and
// leading/trailing spaces or dots. Stored paths are mapped through this
// the same way every time, so the app's own record of a path never changes.
function safeSegment(seg) {
  const cleaned = seg.replace(/["*:<>?\\|#%]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '')
  return cleaned || '_'
}

function encodePath(path) {
  return path.split('/').filter(Boolean).map(s => encodeURIComponent(safeSegment(s))).join('/')
}

function filePath(storagePath) {
  return `${DATA_ROOT}/files/${storagePath}`
}

const itemUrl = (path) => `/me/drive/root:/${encodePath(path)}:`

/** Metadata for a path, or null if it doesn't exist. */
export async function getItem(path) {
  try {
    // The download address must be asked for explicitly — it isn't always included otherwise.
    return await graph(`${itemUrl(path)}?select=id,name,size,eTag,file,folder,webUrl,@microsoft.graph.downloadUrl`)
  } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

async function downloadFromItem(meta) {
  const url = meta['@microsoft.graph.downloadUrl']
  if (!url) throw new Error('OneDrive gave no download address for this file')
  const res = await fetch(url)
  if (!res.ok) throw new GraphError(res.status, `Download failed (${res.status})`)
  return res
}

/**
 * Uploads content to a path. With ifMatch, the upload fails with a 412
 * if the file has changed since that version was read — this is how edits
 * made on the iPad and the PC are kept from overwriting each other.
 */
export async function putContent(path, body, { contentType = 'application/octet-stream', ifMatch, failIfExists } = {}) {
  const size = body.size ?? body.length ?? 0
  const conflictHeaders = ifMatch ? { 'If-Match': ifMatch } : {}

  if (size < SIMPLE_UPLOAD_LIMIT) {
    const qs = failIfExists ? '?@microsoft.graph.conflictBehavior=fail' : ''
    return graph(`${itemUrl(path)}/content${qs}`, {
      method: 'PUT',
      headers: { 'Content-Type': contentType, ...conflictHeaders },
      body,
    })
  }

  const blob = body instanceof Blob ? body : new Blob([body], { type: contentType })
  const session = await graph(`${itemUrl(path)}/createUploadSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...conflictHeaders },
    body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': failIfExists ? 'fail' : 'replace' } }),
  })
  const chunkSize = 5 * 1024 * 1024 // a multiple of 320 KiB, as OneDrive requires
  let start = 0
  let last = null
  while (start < blob.size) {
    const end = Math.min(start + chunkSize, blob.size)
    const res = await fetch(session.uploadUrl, { // pre-authenticated — no token here
      method: 'PUT',
      headers: { 'Content-Range': `bytes ${start}-${end - 1}/${blob.size}` },
      body: blob.slice(start, end),
    })
    if (!res.ok && res.status !== 202) {
      throw new GraphError(res.status, `Upload failed (${res.status})`)
    }
    last = res.status === 202 ? null : await res.json()
    start = end
  }
  return last
}

// ---------------------------------------------------------------------------
// archive.json
// ---------------------------------------------------------------------------

/** Returns { data, eTag } or null if there's no archive yet. */
export async function readArchive() {
  const meta = await getItem(ARCHIVE_FILE)
  if (!meta) return null
  const res = await downloadFromItem(meta)
  return { data: await res.json(), eTag: meta.eTag }
}

export async function archiveETag() {
  const meta = await getItem(ARCHIVE_FILE)
  return meta?.eTag || null
}

/** Saves the archive. Returns the new eTag. Throws GraphError 412 on a conflict. */
export async function writeArchive(data, eTag) {
  const body = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const result = await putContent(ARCHIVE_FILE, body, {
    contentType: 'application/json',
    ifMatch: eTag || undefined,
    failIfExists: !eTag,
  })
  if (result?.eTag) return result.eTag
  return archiveETag()
}

// ---------------------------------------------------------------------------
// Files (photos, cuttings, documents)
// ---------------------------------------------------------------------------

export async function uploadStoredFile(storagePath, file) {
  return putContent(filePath(storagePath), file, { contentType: file.type || 'application/octet-stream' })
}

export async function storedFileExists(storagePath) {
  return Boolean(await getItem(filePath(storagePath)))
}

export async function deleteStoredFile(storagePath) {
  try {
    await graph(itemUrl(filePath(storagePath)), { method: 'DELETE' })
  } catch (e) {
    if (e.status !== 404) throw e
  }
}

export async function downloadStoredFile(storagePath) {
  const meta = await getItem(filePath(storagePath))
  if (!meta) throw new Error('File not found in OneDrive')
  const res = await downloadFromItem(meta)
  return res.blob()
}

// Download addresses from OneDrive work for about an hour, so they're
// remembered for 45 minutes to avoid asking again for every card.
const URL_TTL = 45 * 60 * 1000
const urlCache = new Map()
const thumbCache = new Map()

async function cached(cache, key, fetcher) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < URL_TTL) return hit.promise
  const promise = fetcher().catch(err => { cache.delete(key); throw err })
  cache.set(key, { at: Date.now(), promise })
  return promise
}

/** A temporary, pre-authenticated address for the full-size file (usable in <img src>). */
export function getFileUrl(storagePath) {
  return cached(urlCache, storagePath, async () => {
    const meta = await getItem(filePath(storagePath))
    return meta?.['@microsoft.graph.downloadUrl'] || null
  })
}

/** A smaller preview image made by OneDrive — much lighter for the board. Falls back to the full file. */
export function getThumbnailUrl(storagePath) {
  return cached(thumbCache, storagePath, async () => {
    try {
      const res = await graph(`${itemUrl(filePath(storagePath))}/thumbnails`)
      const set = res?.value?.[0]
      const url = set?.large?.url || set?.medium?.url
      if (url) return url
    } catch { /* thumbnail not ready yet (it can take a moment after upload) */ }
    return getFileUrl(storagePath)
  })
}

/**
 * The file's own page in OneDrive: Word documents open in Word for the web,
 * PDFs in OneDrive's viewer — works on PC, iPad and phone without downloading
 * the whole file first.
 */
export async function getWebUrl(storagePath) {
  const meta = await getItem(filePath(storagePath))
  return meta?.webUrl || null
}

/** Reads a small stored text file (e.g. a document's extracted text). */
export async function readStoredText(storagePath) {
  const meta = await getItem(filePath(storagePath))
  if (!meta) return null
  const res = await downloadFromItem(meta)
  return res.text()
}

/** A view-only link anyone can open, for sharing a single file. */
export async function createViewLink(storagePath, expiresAt) {
  const url = `${itemUrl(filePath(storagePath))}/createLink`
  const body = { type: 'view', scope: 'anonymous' }
  try {
    const res = await graph(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(expiresAt ? { ...body, expirationDateTime: expiresAt } : body),
    })
    return { url: res.link.webUrl, expires: Boolean(expiresAt) }
  } catch (e) {
    if (!expiresAt) throw e
    // Expiry dates aren't allowed on every OneDrive plan — fall back to a link without one.
    const res = await graph(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { url: res.link.webUrl, expires: false }
  }
}
