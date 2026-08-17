/**
 * Client-side image editing: crop + basic adjustments (brightness, contrast,
 * saturation, warmth) + a sharpen ("clarify") filter. Everything runs on a
 * <canvas> in the browser — nothing is uploaded until the user chooses to
 * save, download, or send the result.
 */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/**
 * Crops imageSrc to the pixel area described by cropPixels (the shape
 * react-easy-crop's onCropComplete callback gives you: {x, y, width, height}),
 * returning a canvas containing just that region at full original resolution.
 */
export async function getCroppedCanvas(imageSrc, cropPixels) {
  const img = await loadImage(imageSrc)
  const canvas = document.createElement('canvas')
  canvas.width = cropPixels.width
  canvas.height = cropPixels.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(
    img,
    cropPixels.x, cropPixels.y, cropPixels.width, cropPixels.height,
    0, 0, cropPixels.width, cropPixels.height
  )
  return canvas
}

/** Loads imageSrc onto a canvas at its natural size, with no cropping. */
export async function getFullCanvas(imageSrc) {
  const img = await loadImage(imageSrc)
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  return canvas
}

/**
 * Returns a new canvas with brightness/contrast/saturation/warmth applied.
 * brightness/contrast/saturation are 0-200 (100 = unchanged, matching the
 * CSS filter scale). warmth is -50..50 (0 = unchanged; positive = warmer).
 */
export function applyColourAdjustments(sourceCanvas, { brightness = 100, contrast = 100, saturation = 100, warmth = 0 }) {
  const canvas = document.createElement('canvas')
  canvas.width = sourceCanvas.width
  canvas.height = sourceCanvas.height
  const ctx = canvas.getContext('2d')

  // Brightness/contrast/saturation via the browser's built-in filter — fast
  // and matches what a live CSS preview shows, so what you see is what you get.
  ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`
  ctx.drawImage(sourceCanvas, 0, 0)
  ctx.filter = 'none'

  // Warmth isn't a standard CSS filter, so nudge the red/blue channels
  // directly — a simple, well-understood approximation of white-balance
  // adjustment ("natural colour").
  if (warmth !== 0) {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const data = imageData.data
    const shift = warmth * 1.2
    for (let i = 0; i < data.length; i += 4) {
      data[i] = Math.min(255, Math.max(0, data[i] + shift))       // R
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] - shift)) // B
    }
    ctx.putImageData(imageData, 0, 0)
  }

  return canvas
}

/**
 * "Clarify" — a mild unsharp mask. amount is 0-100 (0 = no change).
 * Works by blurring a copy of the image, then pushing each pixel further
 * away from its blurred version, which is what makes edges and text look
 * crisper without the harsh halos a naive sharpen kernel produces.
 */
export function applySharpen(sourceCanvas, amount = 0) {
  if (!amount) return sourceCanvas

  const w = sourceCanvas.width
  const h = sourceCanvas.height

  const blurred = document.createElement('canvas')
  blurred.width = w
  blurred.height = h
  const bctx = blurred.getContext('2d')
  bctx.filter = 'blur(1.6px)'
  bctx.drawImage(sourceCanvas, 0, 0)

  const sharp = document.createElement('canvas')
  sharp.width = w
  sharp.height = h
  const sctx = sharp.getContext('2d')
  sctx.drawImage(sourceCanvas, 0, 0)

  const sharpData = sctx.getImageData(0, 0, w, h)
  const blurData = bctx.getImageData(0, 0, w, h)
  const s = sharpData.data
  const b = blurData.data
  const strength = (amount / 100) * 0.9 // keep the max effect gentle

  for (let i = 0; i < s.length; i += 4) {
    s[i] = clamp8(s[i] + (s[i] - b[i]) * strength)
    s[i + 1] = clamp8(s[i + 1] + (s[i + 1] - b[i + 1]) * strength)
    s[i + 2] = clamp8(s[i + 2] + (s[i + 2] - b[i + 2]) * strength)
  }
  sctx.putImageData(sharpData, 0, 0)
  return sharp
}

function clamp8(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v
}

/** Rotates a canvas by 90, 180, or 270 degrees clockwise. */
export function rotateCanvas(sourceCanvas, degrees) {
  const rad = (degrees * Math.PI) / 180
  const swap = degrees === 90 || degrees === 270
  const canvas = document.createElement('canvas')
  canvas.width = swap ? sourceCanvas.height : sourceCanvas.width
  canvas.height = swap ? sourceCanvas.width : sourceCanvas.height
  const ctx = canvas.getContext('2d')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate(rad)
  ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2)
  return canvas
}

/**
 * One-tap "auto enhance" — stretches each colour channel's histogram to use
 * the full 0-255 range. This is the same basic idea as "auto levels" in a
 * photo editor: it tends to fix flat, hazy, or slightly under/over-exposed
 * scans without needing to fiddle with sliders. Always safe to undo via Reset.
 */
export function autoEnhance(sourceCanvas) {
  const canvas = document.createElement('canvas')
  canvas.width = sourceCanvas.width
  canvas.height = sourceCanvas.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(sourceCanvas, 0, 0)

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = imageData.data
  let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] < minR) minR = d[i]; if (d[i] > maxR) maxR = d[i]
    if (d[i + 1] < minG) minG = d[i + 1]; if (d[i + 1] > maxG) maxG = d[i + 1]
    if (d[i + 2] < minB) minB = d[i + 2]; if (d[i + 2] > maxB) maxB = d[i + 2]
  }
  const rangeR = maxR - minR || 1
  const rangeG = maxG - minG || 1
  const rangeB = maxB - minB || 1
  for (let i = 0; i < d.length; i += 4) {
    d[i] = clamp8(((d[i] - minR) / rangeR) * 255)
    d[i + 1] = clamp8(((d[i + 1] - minG) / rangeG) * 255)
    d[i + 2] = clamp8(((d[i + 2] - minB) / rangeB) * 255)
  }
  ctx.putImageData(imageData, 0, 0)
  return canvas
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality))
}
