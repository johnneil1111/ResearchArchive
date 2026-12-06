import { parse as exifParse } from 'exifr'
import { createWorker } from 'tesseract.js'

/** SHA-256 hash of a file's contents, used for duplicate detection. */
export async function hashFile(file) {
  // Very large files (videos) are fingerprinted from their size plus their
  // first and last 8 MB, rather than read whole into memory — enough to spot
  // the same file uploaded twice without risking a crash on a phone.
  const BIG = 100 * 1024 * 1024
  if (file.size > BIG) {
    const head = await file.slice(0, 8 * 1024 * 1024).arrayBuffer()
    const tail = await file.slice(file.size - 8 * 1024 * 1024).arrayBuffer()
    const sizeBytes = new TextEncoder().encode(`size:${file.size}`)
    const combined = new Uint8Array(head.byteLength + tail.byteLength + sizeBytes.length)
    combined.set(new Uint8Array(head), 0)
    combined.set(new Uint8Array(tail), head.byteLength)
    combined.set(sizeBytes, head.byteLength + tail.byteLength)
    const digest = await crypto.subtle.digest('SHA-256', combined)
    return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
  }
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

/**
 * Simple preprocessing before OCR — grayscale plus a contrast stretch —
 * which noticeably helps Tesseract on photographed press cuttings and
 * scans with uneven lighting or a slight colour cast. Not a substitute for
 * a dedicated OCR app on a difficult scan, but a real accuracy improvement
 * for the common case at no extra cost.
 */
async function preprocessForOcr(file) {
  try {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close?.()

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const d = imageData.data
    let min = 255, max = 0
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      d[i] = d[i + 1] = d[i + 2] = gray
      if (gray < min) min = gray
      if (gray > max) max = gray
    }
    const range = max - min || 1
    for (let i = 0; i < d.length; i += 4) {
      const stretched = ((d[i] - min) / range) * 255
      d[i] = d[i + 1] = d[i + 2] = stretched
    }
    ctx.putImageData(imageData, 0, 0)

    return new Promise(resolve => canvas.toBlob(blob => resolve(blob || file), 'image/png'))
  } catch {
    return file // fall back to the original if preprocessing fails for any reason
  }
}

/** Run OCR on an image file and return the extracted text. */
export async function ocrImage(file) {
  const worker = await getWorker()
  const preprocessed = await preprocessForOcr(file)
  const { data } = await worker.recognize(preprocessed)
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

/**
 * Rough, resolution-based estimate of image quality — low / medium / high
 * (print quality). Calibrated against a 6"x5" print at roughly 200 DPI,
 * a reasonable "looks properly sharp in a book" benchmark for a photo at
 * that size — not a much larger professional print. Always editable by
 * hand afterwards; this is a useful first pass, not a precise measurement.
 */
export async function estimateImageQuality(file) {
  try {
    const bitmap = await createImageBitmap(file)
    const megapixels = (bitmap.width * bitmap.height) / 1_000_000
    const longestEdge = Math.max(bitmap.width, bitmap.height)
    bitmap.close?.()

    // 6"x5" at ~200 DPI ≈ 1200x1000 (1.2MP) — comfortably sharp in print at
    // that size. ~150 DPI (0.7MP) is the low end of acceptable; below that
    // starts to look soft once printed, even at this modest size.
    if (megapixels >= 1.2 || longestEdge >= 1500) return 'high'
    if (megapixels >= 0.5 || longestEdge >= 1000) return 'medium'
    return 'low'
  } catch {
    return null // unreadable / unsupported format — leave for manual entry
  }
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

/**
 * A still frame from a video (about a second in), as a small JPEG for the
 * card. Returns null if the browser can't decode the video — the card then
 * just shows a "video" placeholder.
 */
export function generateVideoThumbnail(file, maxDim = 480, quality = 0.75) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let finished = false
    const done = (blob) => {
      if (finished) return
      finished = true
      URL.revokeObjectURL(url)
      resolve(blob || null)
    }
    const timer = setTimeout(() => done(null), 15000)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = () => { clearTimeout(timer); done(null) }
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(1, (video.duration || 0) / 10)
    }
    video.onseeked = () => {
      // Wait until the frame at that point is actually decoded — drawing
      // straight away can give a black picture.
      // (The frame callback may never fire for a video that isn't on screen,
      // so a short timer backs it up — whichever comes first wins.)
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => capture())
      setTimeout(capture, 400)
    }
    let captured = false
    const capture = () => {
      if (captured) return
      captured = true
      try {
        const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(video.videoWidth * scale)
        canvas.height = Math.round(video.videoHeight * scale)
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        canvas.toBlob((blob) => { clearTimeout(timer); done(blob) }, 'image/jpeg', quality)
      } catch {
        clearTimeout(timer); done(null)
      }
    }
    video.src = url
  })
}
