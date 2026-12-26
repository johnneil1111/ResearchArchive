import { downloadFile } from './shareFile'

// Hands an entry (its picture and details) to Claude or ChatGPT, and saves
// pictures to a phone or tablet's own gallery. Nothing is sent anywhere until
// the person picks an app or presses send there — this app has no AI account
// or key of its own.

const MAX_IMAGE_SIDE = 2400 // plenty to read small print, and well under both services' upload limits
const MAX_LINK_CHARS = 7000 // longer questions go by copy and paste instead of in the link

export const QUICK_QUESTIONS = [
  {
    label: 'Reverse image search',
    needsImage: true,
    text: 'Please do a reverse image search on the attached image. Search the web for this picture, or other copies or versions of it, and tell me where it appears, what it shows, who took or published it, and its likely date. Give links to your sources, keep what you found separate from what you are inferring, and say plainly if you cannot find a match.',
  },
  {
    label: 'Date and identify',
    needsImage: true,
    text: 'What can you tell me about the attached image: the likely date, place, occasion and source? Explain the evidence for each point and say how certain you are.',
  },
  {
    label: 'Transcribe',
    needsImage: true,
    text: 'Please transcribe all the text in the attached image exactly as printed, marking anything you cannot read as [illegible].',
  },
  {
    label: 'Find out more',
    text: 'Please search the web for more about the subject of this archive entry. Give links to your sources and point out anything that contradicts the details below.',
  },
]

export const AI_SERVICES = [
  { name: 'Claude', editsPictures: false, link: q => `https://claude.ai/new${q ? `?q=${q}` : ''}` },
  // "prompt" rather than "q": "q" can send the question at once, before the picture is pasted in.
  { name: 'ChatGPT', editsPictures: true, link: q => `https://chatgpt.com/${q ? `?prompt=${q}` : ''}` },
]

/** True on phones and tablets, where the share sheet is the way into other apps. */
export function isTouchDevice() {
  return window.matchMedia?.('(pointer: coarse)').matches || false
}

function isAppleTouch() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) // iPads call themselves Macs
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max).trimEnd()}… [shortened]` : text)

/** details: [[label, value], …] — blank ones are left out. */
export function buildPrompt(question, details, includeDetails, layout) {
  const lines = (includeDetails ? details : [])
    .filter(([, value]) => value && String(value).trim())
    .map(([label, value, max = 1500]) => `${label}: ${clip(String(value).trim(), max)}`)
  return [
    question.trim(),
    lines.length && `Details from my research archive (my own notes, which may contain mistakes):\n${lines.join('\n')}`,
    layout,
  ].filter(Boolean).join('\n\n')
}

export function serviceLink(service, prompt) {
  const q = encodeURIComponent(prompt)
  return q.length <= MAX_LINK_CHARS ? { url: service.link(q), prefilled: true } : { url: service.link(''), prefilled: false }
}

async function toCanvas(blob, maxSide = Infinity) {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas
}

const canvasBlob = (canvas, type, quality) => new Promise((resolve, reject) =>
  canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not convert the picture.'))), type, quality))

async function fetchBlob(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Could not load the picture.')
  return res.blob()
}

/** The picture ready for both routes: a JPEG to share, a PNG to copy (the only kind the clipboard takes). */
export async function prepareImage(url) {
  const canvas = await toCanvas(await fetchBlob(url), MAX_IMAGE_SIDE)
  const [jpeg, png] = await Promise.all([
    canvasBlob(canvas, 'image/jpeg', 0.92),
    canvasBlob(canvas, 'image/png'),
  ])
  return { file: new File([jpeg], 'archive-image.jpg', { type: 'image/jpeg' }), png }
}

export async function copyImage(png) {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}

// ---------------------------------------------------------------------------
// Save to gallery
// ---------------------------------------------------------------------------

const GALLERY_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }

/** The full-size picture as a file a phone's gallery will recognise. */
export async function prepareForGallery(url, name) {
  let blob = await fetchBlob(url)
  const fromName = /\.(jpe?g|png|webp|gif)$/i.exec(name || '')?.[1].toLowerCase().replace('jpeg', 'jpg')
  let type = GALLERY_TYPES[blob.type] ? blob.type : Object.keys(GALLERY_TYPES).find(t => GALLERY_TYPES[t] === fromName)
  if (!type) {
    blob = await canvasBlob(await toCanvas(blob), 'image/jpeg', 0.95)
    type = 'image/jpeg'
  }
  const base = (name || 'image').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[\\/:*?"<>|#%]+/g, ' ').trim().slice(0, 100) || 'image'
  return new File([blob], `${base}.${GALLERY_TYPES[type]}`, { type })
}

/**
 * iPhone and iPad only let a web app reach Photos through the share sheet
 * ("Save Image"). Android puts downloaded pictures in the gallery by itself.
 * Returns 'shared', 'downloaded', 'cancelled' or 'tap-again'.
 */
export async function saveToGallery(file) {
  if (isAppleTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] }) // no title or text: they can hide "Save Image"
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled'
      if (e?.name === 'NotAllowedError') return 'tap-again' // the picture took too long to load for one tap to count
    }
  }
  downloadFile(file, file.name)
  return 'downloaded'
}
