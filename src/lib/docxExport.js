import { Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, Table, TableRow, TableCell, WidthType } from 'docx'
import { db, BUCKET } from './db'

/** Sniffs actual image format from its bytes rather than trusting the file
 * name — a mismatched declared type can make Word fail to render the image. */
function detectImageType(bytes) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'png'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg'
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return 'gif'
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp'
  return 'png'
}

async function tryGetImageBytes(item) {
  if (item.file_type !== 'image' || !item.file_path) return null
  try {
    const { data, error } = await db.storage.from(BUCKET).download(item.file_path)
    if (error || !data) return null
    const bytes = new Uint8Array(await data.arrayBuffer())
    return { bytes, type: detectImageType(bytes) }
  } catch {
    return null
  }
}

function imageParagraph(image) {
  if (!image) return null
  try {
    return new Paragraph({
      children: [new ImageRun({ data: image.bytes, transformation: { width: 260, height: 195 }, type: image.type })],
    })
  } catch {
    return null // a handful of formats (some HEIC/webp variants) may not embed cleanly
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export async function exportFigureList({ title, items, folderNameById, onProgress, download = true }) {
  const children = [
    new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
    new Paragraph({
      text: `${items.length} item(s) — generated ${new Date().toLocaleDateString()}`,
      spacing: { after: 300 },
    }),
  ]

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    onProgress?.(i + 1, items.length)

    const dateStr = item.date_precise || (item.date_estimated_year ? `c. ${item.date_estimated_year}` : 'Undated')
    const folderName = item.folder_id ? (folderNameById[item.folder_id] || '') : 'Unfiled'
    const caption = [item.subject, item.location, dateStr].filter(Boolean).join(' — ')

    children.push(new Paragraph({
      text: `Fig. ${i + 1}: ${item.title || 'Untitled'}`,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 300 },
    }))

    const image = await tryGetImageBytes(item)
    const imgPara = imageParagraph(image)
    if (imgPara) children.push(imgPara)

    const rows = [
      ['File name', item.original_filename || ''],
      ['Subject', item.subject || ''],
      ['Location', item.location || ''],
      ['Date', dateStr],
      ['Version', item.version_type || ''],
      ['Folder', folderName],
      ['Tags', (item.tags || []).join(', ')],
      ['Notes', item.notes || ''],
      ['Sources and accuracy', item.source_notes || ''],
    ]
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: rows.map(([label, value]) => new TableRow({
        children: [
          new TableCell({ width: { size: 20, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text: label, bold: true })] })] }),
          new TableCell({ width: { size: 80, type: WidthType.PERCENTAGE }, children: [new Paragraph(value)] }),
        ],
      })),
    }))

    if (caption) {
      children.push(new Paragraph({
        children: [new TextRun({ text: `Suggested caption: ${caption}`, italics: true })],
        spacing: { before: 100, after: 100 },
      }))
    }
  }

  const doc = new Document({ sections: [{ children }] })
  const blob = await Packer.toBlob(doc)
  if (download) downloadBlob(blob, `${title.replace(/[^\w\- ]+/g, '')}.docx`)
  return blob
}

/**
 * Rebuilds a text item's body text as a Word document, with any linked
 * images embedded at the end (ordered to match linkedImages), each with a
 * caption drawn from its own metadata.
 */
export async function regenerateTextDocx({ title, bodyText, linkedImages, onProgress }) {
  const children = [new Paragraph({ text: title || 'Untitled document', heading: HeadingLevel.TITLE })]

  const paragraphs = (bodyText || '').split(/\n+/).map(p => p.trim()).filter(Boolean)
  for (const para of paragraphs) {
    children.push(new Paragraph({ text: para, spacing: { after: 150 } }))
  }

  if (linkedImages.length > 0) {
    children.push(new Paragraph({ text: 'Figures', heading: HeadingLevel.HEADING_1, spacing: { before: 400 } }))
    for (let i = 0; i < linkedImages.length; i++) {
      const img = linkedImages[i]
      onProgress?.(i + 1, linkedImages.length)
      children.push(new Paragraph({
        text: `Fig. ${i + 1}: ${img.title || 'Untitled'}`,
        heading: HeadingLevel.HEADING_3,
        spacing: { before: 250 },
      }))
      const image = await tryGetImageBytes(img)
      const imgPara = imageParagraph(image)
      if (imgPara) children.push(imgPara)

      const caption = [img.subject, img.location, img.date_precise || (img.date_estimated_year ? `c. ${img.date_estimated_year}` : '')]
        .filter(Boolean).join(' — ')
      if (caption) {
        children.push(new Paragraph({ children: [new TextRun({ text: caption, italics: true })], spacing: { after: 100 } }))
      }
    }
  }

  const doc = new Document({ sections: [{ children }] })
  const blob = await Packer.toBlob(doc)
  downloadBlob(blob, `${(title || 'document').replace(/[^\w\- ]+/g, '')}.docx`)
  return blob
}
