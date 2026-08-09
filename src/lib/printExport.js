function esc(value) {
  return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
}

export function printHandlist({ title, items, folderNameById }) {
  const rows = items.map(item => {
    const dateStr = item.date_precise || (item.date_estimated_year ? `c. ${item.date_estimated_year}` : '')
    const folderName = item.folder_id ? (folderNameById[item.folder_id] || '') : 'Unfiled'
    return `
      <tr>
        <td>${esc(item.title || 'Untitled')}</td>
        <td>${esc(item.subject)}</td>
        <td>${esc(folderName)}</td>
        <td>${esc(item.location)}</td>
        <td>${esc(dateStr)}</td>
        <td>${esc(item.version_type)}</td>
        <td>${esc((item.tags || []).join(', '))}</td>
        <td>${esc(item.notes)}</td>
      </tr>`
  }).join('')

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<style>
  body { font-family: Georgia, serif; color: #23241F; margin: 32px; }
  h1 { font-size: 20px; margin-bottom: 2px; }
  p.meta { font-size: 12px; color: #52544B; margin-top: 0; margin-bottom: 22px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th, td { border: 1px solid #D8D2C2; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #F2EEE4; font-family: Arial, sans-serif; text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.04em; }
  tr { break-inside: avoid; }
  @media print {
    body { margin: 12mm; }
  }
</style>
</head>
<body>
  <h1>${esc(title)}</h1>
  <p class="meta">${items.length} item(s) — generated ${new Date().toLocaleDateString()}</p>
  <table>
    <thead>
      <tr>
        <th>Title</th><th>Subject</th><th>Folder</th><th>Location</th>
        <th>Date</th><th>Version</th><th>Tags</th><th>Notes</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`

  const win = window.open('', '_blank')
  if (!win) {
    alert('Please allow pop-ups to print or export this list.')
    return
  }
  win.document.write(html)
  win.document.close()
  win.focus()
  // Give the new document a moment to lay out before invoking print.
  setTimeout(() => win.print(), 300)
}
