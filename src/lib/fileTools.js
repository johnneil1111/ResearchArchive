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
