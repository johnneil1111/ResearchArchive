/**
 * Sends a single file using the device's native share sheet (email, Messages,
 * WhatsApp, AirDrop, etc.) where the browser supports it — this is the
 * Web Share API's file-sharing mode, available on most mobile browsers and
 * increasingly on desktop Chrome/Edge. Where it isn't supported, falls back
 * to a plain download so the person can attach the file themselves.
 *
 * Returns 'shared', 'downloaded', or 'cancelled' (user dismissed the share sheet).
 */
export async function shareOrDownloadFile(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type })

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: title || filename })
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled'
      // Fall through to download on any other share failure.
    }
  }

  downloadFile(blob, filename)
  return 'downloaded'
}

export function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
