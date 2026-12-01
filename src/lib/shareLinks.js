import { createViewLink } from './onedrive'

// Sharing without a server: each item's file gets a OneDrive view-only
// link (anyone with the link can open that one file, nothing else), and
// the items' details are put together as plain text to paste into an
// email or message. Links can be removed any time from OneDrive's
// "Manage access" on the file.

const EXPIRY_DAYS = { '7d': 7, '30d': 30, '90d': 90, never: null }

export async function createShareText({ title, items, expiryKey = '30d', onProgress }) {
  const days = EXPIRY_DAYS[expiryKey]
  const expiresAt = days ? new Date(Date.now() + days * 86400000).toISOString() : null
  const lines = [title, '']
  let expiryHonoured = true

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    onProgress?.(i + 1, items.length)
    const date = item.date_precise || (item.date_estimated_year ? `c. ${item.date_estimated_year}` : '')
    lines.push(`${items.length > 1 ? `${i + 1}. ` : ''}${item.title || 'Untitled'}`)
    const details = [item.subject, item.location, date].filter(Boolean).join(' — ')
    if (details) lines.push(details)
    if (item.notes) lines.push(item.notes)
    if (item.file_path) {
      const link = await createViewLink(item.file_path, expiresAt)
      if (expiresAt && !link.expires) expiryHonoured = false
      lines.push(link.url)
    }
    lines.push('')
  }
  return { text: lines.join('\n').trim(), expiryHonoured: !expiresAt || expiryHonoured }
}
