import { db, BUCKET } from './db'
import { buildProjectCsv } from './graphExport'
import { downloadFile } from './shareFile'

// ---- a small "stored" (uncompressed) zip writer — photos and PDFs are
// already compressed, so there's nothing to gain from deflating them. ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(bytes) {
  let c = ~0
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return ~c >>> 0
}

export function makeZip(files) {
  const enc = new TextEncoder()
  const parts = [], central = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.bytes)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // file names are UTF-8
    local.setUint32(14, crc, true)
    local.setUint32(18, f.bytes.length, true)
    local.setUint32(22, f.bytes.length, true)
    local.setUint16(26, name.length, true)
    parts.push(local, name, f.bytes)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint16(8, 0x0800, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, f.bytes.length, true)
    cen.setUint32(24, f.bytes.length, true)
    cen.setUint16(28, name.length, true)
    cen.setUint32(42, offset, true)
    central.push(cen, name)
    offset += 30 + name.length + f.bytes.length
  }
  const size = central.reduce((s, x) => s + x.byteLength, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, end], { type: 'application/zip' })
}

function safeName(s) {
  return (s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)
}

/**
 * Downloads the chosen items as one zip: each item's file, named after its
 * subject (or title), plus a spreadsheet-ready list of their details.
 * onProgress(done, total) is called as files are fetched.
 * Returns { added, missing } — items with no file, or whose file couldn't be read.
 */
export async function exportItemsZip({ items, folderNameById, title, onProgress }) {
  const files = []
  const used = new Set()
  let missing = 0
  let done = 0
  for (const item of items) {
    done++
    if (!item.file_path) { missing++; onProgress?.(done, items.length); continue }
    const { data: blob } = await db.storage.from(BUCKET).download(item.file_path)
    if (!blob) { missing++; onProgress?.(done, items.length); continue }
    const extMatch = (item.original_filename || item.file_path).match(/\.[A-Za-z0-9]{1,5}$/)
    const ext = extMatch ? extMatch[0].toLowerCase() : ''
    const base = safeName(item.subject || item.title || item.original_filename) || 'item'
    let name = base + ext, n = 2
    while (used.has(name.toLowerCase())) name = `${base} (${n++})${ext}`
    used.add(name.toLowerCase())
    files.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) })
    onProgress?.(done, items.length)
  }
  const titleById = Object.fromEntries(items.map(i => [i.id, i.title || i.subject || '']))
  const csv = '﻿' + buildProjectCsv(items, folderNameById, titleById)
  files.push({ name: 'Item details.csv', bytes: new TextEncoder().encode(csv) })
  downloadFile(makeZip(files), `${safeName(title) || 'Research Archive'}.zip`)
  return { added: files.length - 1, missing }
}
