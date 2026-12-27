// Combines a picture edited by AI with the original scan so that nothing in
// it can be invented. The edited picture is lined up against the original,
// and only two things are taken from it: where it was cropped, and its
// colours. All the detail (faces included) comes from the original.

const MAX_PIXELS = 16_000_000 // the most an iPad will draw at once
const COLOUR_SIDE = 500 // colours are taken softly, so a slightly shifted edit leaves no fringes
const GOOD_MATCH = 0.8

async function draw(source, width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)
  return canvas
}

async function load(blob) {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)))
  const canvas = await draw(bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  bitmap.close?.()
  return canvas
}

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b
const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data

/** A small greyscale copy. Halving in steps keeps fine print and film grain from upsetting the match. */
async function grey(canvas, side) {
  const scale = Math.min(1, side / Math.max(canvas.width, canvas.height))
  const w = Math.max(8, Math.round(canvas.width * scale))
  const h = Math.max(8, Math.round(canvas.height * scale))
  let from = canvas
  while (from.width > w * 2 && from.height > h * 2) from = await draw(from, from.width >> 1, from.height >> 1)
  const d = pixels(await draw(from, w, h))
  const data = new Float32Array(w * h)
  for (let i = 0; i < data.length; i++) data[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])
  return { w, h, data }
}

function sample(img, u, v) {
  const x = Math.min(img.w - 1, Math.max(0, u * img.w - 0.5))
  const y = Math.min(img.h - 1, Math.max(0, v * img.h - 0.5))
  const x0 = x | 0, y0 = y | 0
  const x1 = Math.min(img.w - 1, x0 + 1), y1 = Math.min(img.h - 1, y0 + 1)
  const fx = x - x0, fy = y - y0
  const d = img.data
  return (d[y0 * img.w + x0] * (1 - fx) + d[y0 * img.w + x1] * fx) * (1 - fy)
    + (d[y1 * img.w + x0] * (1 - fx) + d[y1 * img.w + x1] * fx) * fy
}

/** How alike the edited picture and one area of the original are: 1 is the same, 0 is unrelated. */
function likeness(original, edited, box, n) {
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, count = 0
  for (let j = 0; j < n; j++) {
    const v = (j + 0.5) / n
    const oy = box.y + v * box.h
    if (oy < 0 || oy > 1) continue
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n
      const ox = box.x + u * box.w
      if (ox < 0 || ox > 1) continue
      const a = sample(original, ox, oy)
      const b = sample(edited, u, v)
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; count++
    }
  }
  if (count < n * n * 0.75) return -1
  const va = saa - sa * sa / count, vb = sbb - sb * sb / count
  return va > 1 && vb > 1 ? (sab - sa * sb / count) / Math.sqrt(va * vb) : -1
}

/** Finds which part of the original the edited picture shows, as fractions of its width and height. */
async function lineUp(originalCanvas, editedCanvas) {
  const [o1, e1, o2, e2] = await Promise.all([
    grey(originalCanvas, 72), grey(editedCanvas, 48), grey(originalCanvas, 320), grey(editedCanvas, 320),
  ])
  // An edit's shape often differs a little from the area it came from, so shape varies as well as size.
  const shape = (originalCanvas.width / originalCanvas.height) / (editedCanvas.width / editedCanvas.height)
  const found = []
  for (let w = 1.06; w > 0.28; w *= 0.94) {
    for (const stretch of [0.88, 1, 1.13]) {
      const h = w * shape * stretch
      if (h > 1.12 || h < 0.2) continue
      const step = 0.03
      for (let y = Math.min(0, 1 - h); y <= Math.max(0, 1 - h) + 1e-6; y += step) {
        for (let x = Math.min(0, 1 - w); x <= Math.max(0, 1 - w) + 1e-6; x += step) {
          const box = { x, y, w, h }
          found.push({ box, score: likeness(o1, e1, box, 14) })
        }
      }
    }
  }
  // The whole picture, in case the edit was squashed into another shape.
  found.push({ box: { x: 0, y: 0, w: 1, h: 1 }, score: likeness(o1, e1, { x: 0, y: 0, w: 1, h: 1 }, 14) })
  found.sort((a, b) => b.score - a.score)

  let best = { score: -1, box: { x: 0, y: 0, w: 1, h: 1 } }
  for (const start of found.slice(0, 12)) {
    let { box } = start
    let score = likeness(o2, e2, box, 48)
    for (let step = 0.03; step > 0.0008; ) {
      let improved = false
      for (const [dx, dy, dw, dh] of [
        [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [-1, 0, 1, 0], [0, -1, 0, 1], [-1, -1, 2, 2], [-1, 0, 2, 0], [0, -1, 0, 2],
      ]) {
        for (const s of [step, -step]) {
          const next = { x: box.x + dx * s, y: box.y + dy * s, w: box.w + dw * s, h: box.h + dh * s }
          const nextScore = likeness(o2, e2, next, step > 0.006 ? 48 : 96)
          const now = step > 0.006 ? score : likeness(o2, e2, box, 96)
          if (nextScore > now + 1e-5) { box = next; score = nextScore; improved = true }
        }
      }
      if (!improved) step /= 2
    }
    score = likeness(o2, e2, box, 128)
    if (score > best.score) best = { box, score }
  }
  return best
}

/** Evens out a flat scan and crisps the edges already in it. Works on brightness only, in place. */
function clarify(Y, w, h) {
  const counts = new Uint32Array(256)
  for (let i = 0; i < Y.length; i++) counts[Y[i]]++
  const at = share => {
    let sum = 0
    for (let v = 0; v < 256; v++) { sum += counts[v]; if (sum >= Y.length * share) return v }
    return 255
  }
  const low = Math.min(60, at(0.005)), high = Math.max(195, at(0.995)) // limits stop a dark or pale picture being forced
  const gain = 255 / (high - low)
  const r = Math.max(1, Math.round(Math.max(w, h) / 1500))
  const span = 2 * r + 1
  const across = new Uint8Array(Y.length)
  for (let y = 0; y < h; y++) {
    let sum = 0
    const row = y * w
    for (let x = -r; x <= r; x++) sum += Y[row + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      across[row + x] = sum / span
      sum += Y[row + Math.min(w - 1, x + r + 1)] - Y[row + Math.max(0, x - r)]
    }
  }
  const sums = new Float32Array(w)
  for (let y = -r; y <= r; y++) {
    const row = Math.min(h - 1, Math.max(0, y)) * w
    for (let x = 0; x < w; x++) sums[x] += across[row + x]
  }
  for (let y = 0; y < h; y++) {
    const add = Math.min(h - 1, y + r + 1) * w, drop = Math.max(0, y - r) * w, row = y * w
    for (let x = 0; x < w; x++) {
      const v = Y[row + x] + (Y[row + x] - sums[x] / span) * 0.5
      sums[x] += across[add + x] - across[drop + x]
      const out = (v - low) * gain
      Y[row + x] = out < 0 ? 0 : out > 255 ? 255 : out
    }
  }
}

/**
 * wants: { crop, clarify, colour }. Returns { matched: false } when the edited
 * picture isn't close enough to the original to be used this way, otherwise
 * { matched: true, blob, cropped }.
 */
export async function combineWithOriginal(originalBlob, editedBlob, wants) {
  const original = await load(originalBlob)
  const edited = await load(editedBlob)
  const { box, score } = await lineUp(original, edited)
  if (score < GOOD_MATCH) return { matched: false, score }

  const inside = {
    x0: Math.max(0, box.x), y0: Math.max(0, box.y), x1: Math.min(1, box.x + box.w), y1: Math.min(1, box.y + box.h),
  }
  const trimmed = (inside.x1 - inside.x0) * (inside.y1 - inside.y0) < 0.985
  // With no crop asked for, a sliver lost at the edges is kept; a large part missing has no colour to give.
  const cropped = trimmed && (wants.crop || (wants.colour && (inside.x1 - inside.x0) * (inside.y1 - inside.y0) < 0.85))
  const area = cropped ? inside : { x0: 0, y0: 0, x1: 1, y1: 1 }

  const px = Math.round(area.x0 * original.width), py = Math.round(area.y0 * original.height)
  const w = Math.max(1, Math.round(area.x1 * original.width) - px)
  const h = Math.max(1, Math.round(area.y1 * original.height) - py)
  const image = original.getContext('2d').getImageData(px, py, w, h)
  const d = image.data

  const before = new Uint8Array(w * h)
  for (let i = 0; i < before.length; i++) before[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) + 0.5
  const Y = before.slice()
  if (wants.clarify) clarify(Y, w, h)

  if (wants.colour) {
    const scale = Math.min(1, COLOUR_SIDE / Math.max(edited.width, edited.height))
    const small = await draw(edited, Math.max(2, Math.round(edited.width * scale)), Math.max(2, Math.round(edited.height * scale)))
    const c = pixels(small)
    const reds = { w: small.width, h: small.height, data: new Float32Array(small.width * small.height) }
    const blues = { ...reds, data: new Float32Array(reds.data.length) }
    for (let i = 0; i < reds.data.length; i++) {
      const y = luma(c[i * 4], c[i * 4 + 1], c[i * 4 + 2])
      reds.data[i] = c[i * 4] - y
      blues.data[i] = c[i * 4 + 2] - y
    }
    for (let y = 0, i = 0; y < h; y++) {
      const v = ((py + y + 0.5) / original.height - box.y) / box.h
      for (let x = 0; x < w; x++, i++) {
        const u = ((px + x + 0.5) / original.width - box.x) / box.w
        const r = sample(reds, u, v), b = sample(blues, u, v)
        d[i * 4] = Y[i] + r
        d[i * 4 + 1] = Y[i] - (0.299 * r + 0.114 * b) / 0.587
        d[i * 4 + 2] = Y[i] + b
      }
    }
  } else if (wants.clarify) {
    for (let i = 0; i < Y.length; i++) {
      const shift = Y[i] - before[i]
      d[i * 4] += shift; d[i * 4 + 1] += shift; d[i * 4 + 2] += shift
    }
  }

  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  out.getContext('2d').putImageData(image, 0, 0)
  const blob = await new Promise((resolve, reject) =>
    out.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/jpeg', 0.94))
  return { matched: true, blob, cropped, score }
}

/** The request sent with the picture. */
export function editRequest({ crop, clarify: clear, colour }) {
  const steps = [
    crop && 'Crop away the borders, mount, album page and empty surroundings. Do not cut into any person, caption or printed text.',
    clear && 'Clarify it gently: improve faded contrast and exposure and reduce dust and scratches.',
    colour ? 'Add natural, restrained colour that suits the period.' : 'Do not add or change any colour.',
  ].filter(Boolean)
  return `Please edit the attached picture and give me the finished picture to download.

${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}

This is historical evidence, so please keep to these rules:
- Do not invent, redraw or fill in any detail. Leave anything blurred, damaged or missing as it is.
- Do not change any face, expression, hair, body, pose, clothing, lettering or background.
- Do not rotate, stretch or extend the picture, or add borders or text.`
}

/** What was done, for the new version's sources. */
export function editNote({ crop, clarify: clear, colour }, usedOriginalDetail) {
  const done = [crop && 'cropped', clear && 'clarified', colour && 'coloured'].filter(Boolean).join(', ')
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return [
    `Edited with AI, ${date}: ${done}.`,
    usedOriginalDetail
      ? 'All detail, including faces, comes from the original scan.'
      : 'Warning: this is the AI’s own picture, so faces and detail may differ from the original.',
    colour && 'The colours are the AI’s guess, not evidence.',
  ].filter(Boolean).join(' ')
}
