import { parse as exifParse } from 'exifr'
import { createWorker } from 'tesseract.js'

/** SHA-256 hash of a file's contents, used for duplicate detection. */
export async function hashFile(file) {
  const buffer = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Pull a capture date and GPS coordinates out of an image's EXIF data, if present. */
export async function extractExif(file) {
  try {
    const data = await exifParse(file, { gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'latitude', 'longitude'] })
    if (!data) return {}
    const dateSource = data.DateTimeOriginal || data.CreateDate
    const datePrecise = dateSource ? new Date(dateSource).toISOString().slice(0, 10) : null
    const location = (typeof data.latitude === 'number' && typeof data.longitude === 'number')
      ? `${data.latitude.toFixed(5)}, ${data.longitude.toFixed(5)}`
      : null
    return { datePrecise, location }
  } catch {
    return {}
  }
}

let sharedWorker = null
async function getWorker() {
  if (!sharedWorker) sharedWorker = await createWorker('eng')
  return sharedWorker
}

/** Run OCR on an image file and return the extracted text. */
export async function ocrImage(file) {
  const worker = await getWorker()
  const { data } = await worker.recognize(file)
  return data.text?.trim() || ''
}

export async function terminateOcrWorker() {
  if (sharedWorker) {
    await sharedWorker.terminate()
    sharedWorker = null
  }
}

/**
 * Perceptual "average hash" of an image — an 8x8 grayscale thumbnail
 * reduced to a 64-bit on/off pattern. Two images with a small Hamming
 * distance between their hashes look visually similar, even if the files
 * differ (different resolution, re-save, minor crop) — unlike the exact
 * SHA-256 hash, which only catches byte-for-byte identical files.
 */
export async function perceptualHash(file) {
  const size = 8
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, size, size)
  const { data } = ctx.getImageData(0, 0, size, size)

  const gray = []
  for (let i = 0; i < data.length; i += 4) {
    gray.push((data[i] + data[i + 1] + data[i + 2]) / 3)
  }
  const avg = gray.reduce((a, b) => a + b, 0) / gray.length
  return gray.map(v => (v >= avg ? '1' : '0')).join('')
}

/**
 * Downscale an image file to a small JPEG for use as a grid thumbnail.
 * Keeps aspect ratio, caps the longer edge at maxDim. This is what the
 * board/masonry grid should load instead of the full-resolution original —
 * it's typically 95%+ smaller, which is the difference between browsing
 * the archive costing kilobytes vs megabytes per card.
 */
export async function generateThumbnail(file, maxDim = 480, quality = 0.75) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, w, h)

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
  bitmap.close?.()
  return blob // null if the browser couldn't encode it — caller should fall back to the original
}

/** Number of differing bits between two same-length hash strings. */
export function hammingDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity
  let count = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++
  return count
}

/**
 * Looks for a plausible 4-digit year (1800–2099) in OCR'd text — cuttings
 * often have a printed date — to suggest as the estimated year. Returns
 * null if nothing plausible is found.
 */
export function guessYearFromText(text) {
  if (!text) return null
  const matches = text.match(/\b(18|19|20)\d{2}\b/g)
  if (!matches || matches.length === 0) return null
  const currentYear = new Date().getFullYear()
  const plausible = matches.map(Number).filter(y => y <= currentYear)
  return plausible.length ? plausible[0] : null
}
