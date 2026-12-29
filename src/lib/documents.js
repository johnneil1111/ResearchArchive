import { allowLeave } from './leaveGuard'
import { db, BUCKET } from './db'
import { getWebUrl, readStoredText, getFileUrl } from './onedrive'
import { hashFile } from './fileTools'
import { guessFileType } from './biographies'
import { idbGet, idbSet } from './idb'

// Document Library: larger Word and PDF files, kept separately from the
// picture archive and linked to any number of projects.
//
// Each document's text is pulled out when it's added and saved as its own
// small text file next to the document in OneDrive, rather than inside
// archive.json — a few long books would otherwise make every save slow.
// The text is fetched (and kept on the device) only when you search inside
// documents.

export const DOC_TYPES = [
  'Book', 'Book chapter', 'Article', 'Report', 'Thesis', 'Letter', 'Manuscript',
  'Transcript', 'Notes', 'Draft', 'Other',
]

const MAX_TEXT_CHARS = 3_000_000

export function documentFileType(file) {
  const name = file.name.toLowerCase()
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf'
  if (name.endsWith('.docx') || name.endsWith('.doc') || file.type.includes('word')) return 'word'
  return null
}

export function formatSize(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

export function docDateLabel(d) {
  return d.date_precise || (d.date_estimated_year ? `c. ${d.date_estimated_year}` : '')
}

// ---------------------------------------------------------------------------
// Text extraction
// ---------------------------------------------------------------------------

async function extractWordText(file) {
  if (file.name.toLowerCase().endsWith('.doc')) return { text: '', pages: null } // old .doc format can't be read in the browser
  const mod = await import('mammoth')
  const mammoth = mod.default || mod
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
  return { text: result.value || '', pages: null }
}

async function extractPdfText(file, onProgress) {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.js?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  const parts = []
  let length = 0
  for (let n = 1; n <= pdf.numPages; n++) {
    onProgress?.(`Reading page ${n} of ${pdf.numPages}`)
    const page = await pdf.getPage(n)
    const content = await page.getTextContent()
    const pageText = content.items.map(i => i.str + (i.hasEOL ? '\n' : ' ')).join('')
    parts.push(pageText)
    length += pageText.length
    page.cleanup?.()
    if (length > MAX_TEXT_CHARS) break
  }
  const pages = pdf.numPages
  pdf.destroy?.()
  return { text: parts.join('\n\n'), pages }
}

export async function extractDocumentText(file, type, onProgress) {
  try {
    const result = type === 'pdf' ? await extractPdfText(file, onProgress) : await extractWordText(file)
    const text = result.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_TEXT_CHARS)
    return { text, pages: result.pages }
  } catch (e) {
    console.error('text extraction failed', e)
    return { text: '', pages: null }
  }
}

// ---------------------------------------------------------------------------
// Adding, opening and deleting
// ---------------------------------------------------------------------------

/**
 * Uploads one document with its extracted text. `fields` holds the shared
 * details chosen in the upload window (projects, type, author, tags).
 * Returns { doc } or { duplicate } if the same file is already in the library.
 */
export async function addDocument({ file, ownerId, fields, onStage }) {
  const type = documentFileType(file)
  if (!type) throw new Error('Only Word (.docx, .doc) and PDF files can go in the Document Library')

  onStage?.('Checking for duplicates…')
  const hash = await hashFile(file)
  const { data: dupes } = await db.from('documents').select('id, title, subject').eq('file_hash', hash)
  if (dupes?.length) return { duplicate: dupes[0] }

  const id = crypto.randomUUID()
  const base = `${ownerId}/documents/${id}`
  const path = `${base}/${file.name}`

  onStage?.('Uploading…')
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, file)
  if (upErr) throw new Error(upErr.message)

  onStage?.('Reading text…')
  const { text, pages } = await extractDocumentText(file, type, onStage)
  let textPath = null
  if (text) {
    textPath = `${base}/text.txt`
    const { error: textErr } = await db.storage.from(BUCKET).upload(textPath, new Blob([text], { type: 'text/plain' }))
    if (textErr) textPath = null
    else cacheText(id, textPath, text)
  }

  const { data: doc, error } = await db.from('documents').insert({
    id,
    owner_id: ownerId,
    title: file.name.replace(/\.[^/.]+$/, ''),
    subject: fields.subject || null,
    author: fields.author || null,
    doc_type: fields.doc_type || null,
    project_ids: fields.project_ids || [],
    tags: fields.tags || [],
    file_path: path,
    file_type: type,
    original_filename: file.name,
    file_size: file.size,
    page_count: pages,
    file_hash: hash,
    text_path: textPath,
    text_chars: text.length,
  }).select().single()
  if (error) throw new Error(error.message)
  return { doc }
}

/** Stores a picture as the document's cover, replacing any earlier one. Returns its path. */
export async function setDocumentCover(doc, file) {
  if (guessFileType(file) !== 'image') throw new Error('Please choose a picture for the cover')
  const { data: current } = await db.from('documents').select('cover_path').eq('id', doc.id).single()
  const folder = doc.file_path.slice(0, doc.file_path.lastIndexOf('/'))
  const path = `${folder}/cover-${crypto.randomUUID()}-${file.name}`
  const { error: upErr } = await db.storage.from(BUCKET).upload(path, file)
  if (upErr) throw new Error(`Couldn't upload the cover photo: ${upErr.message}`)
  const { error } = await db.from('documents').update({ cover_path: path }).eq('id', doc.id)
  if (error) throw new Error(error.message)
  // Only once the new one is in place; the old picture goes to the OneDrive recycle bin.
  if (current?.cover_path) await db.storage.from(BUCKET).remove([current.cover_path])
  return path
}

export async function removeDocumentCover(doc, path) {
  const { error } = await db.from('documents').update({ cover_path: null }).eq('id', doc.id)
  if (error) throw new Error(error.message)
  if (path) await db.storage.from(BUCKET).remove([path])
}

/** Opens the document in Word for the web / OneDrive's viewer in a new tab. */
export async function openDocument(doc) {
  // Open the tab straight away (browsers block tabs opened after a delay),
  // then send it to the document once OneDrive gives the address.
  const tab = window.open('', '_blank')
  try {
    const url = (await getWebUrl(doc.file_path)) || (await getFileUrl(doc.file_path))
    if (!url) throw new Error('OneDrive gave no address for this document')
    if (tab) tab.location.href = url
    else { allowLeave(); window.location.href = url }
  } catch (e) {
    tab?.close()
    alert(`Couldn't open the document: ${e.message}`)
  }
}

export async function downloadDocument(doc) {
  const url = await getFileUrl(doc.file_path)
  if (!url) { alert('OneDrive gave no download address for this document'); return }
  const a = document.createElement('a')
  a.href = url
  a.download = doc.original_filename || 'document'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

// ---------------------------------------------------------------------------
// Searching inside documents
// ---------------------------------------------------------------------------

const textCache = new Map()
const textKey = (id, path) => `doctext:${id}:${path}`

function cacheText(id, path, text) {
  textCache.set(id, text)
  idbSet(textKey(id, path), text)
}

export async function getDocumentText(doc) {
  if (!doc.text_path) return ''
  if (textCache.has(doc.id)) return textCache.get(doc.id)
  let text = await idbGet(textKey(doc.id, doc.text_path))
  if (typeof text !== 'string') {
    text = (await readStoredText(doc.text_path)) || ''
    idbSet(textKey(doc.id, doc.text_path), text)
  }
  textCache.set(doc.id, text)
  return text
}

export function hasCachedText(doc) {
  return !doc.text_path || textCache.has(doc.id)
}

/** Loads the text of every document that has some, a few at a time. */
export async function loadAllTexts(docs, onProgress) {
  const todo = docs.filter(d => d.text_path && !textCache.has(d.id))
  let done = 0
  let next = 0
  async function worker() {
    while (next < todo.length) {
      const d = todo[next++]
      try { await getDocumentText(d) } catch { textCache.set(d.id, '') }
      done++
      onProgress?.(done, todo.length)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
}

export function cachedText(doc) {
  return textCache.get(doc.id) || ''
}

/** Splits a search into words/quoted phrases. */
export function searchTerms(q) {
  const terms = []
  const re = /"([^"]+)"|(\S+)/g
  let m
  while ((m = re.exec(q || ''))) terms.push((m[1] || m[2]).toLowerCase())
  return terms
}

export function metadataText(doc, projectNames = {}) {
  return [
    doc.title, doc.subject, doc.author, doc.doc_type, doc.location, doc.notes, doc.source_notes, doc.original_filename,
    ...(doc.tags || []), ...(doc.project_ids || []).map(id => projectNames[id]),
  ].filter(Boolean).join(' ').toLowerCase()
}

/** A short extract around the first match, for showing why a document matched. */
export function snippet(text, terms, radius = 90) {
  if (!text || !terms.length) return ''
  const lower = text.toLowerCase()
  let at = -1
  let term = ''
  for (const t of terms) {
    const i = lower.indexOf(t)
    if (i !== -1 && (at === -1 || i < at)) { at = i; term = t }
  }
  if (at === -1) return ''
  const start = Math.max(0, at - radius)
  const end = Math.min(text.length, at + term.length + radius)
  return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s+/g, ' ').trim() + (end < text.length ? '…' : '')
}
