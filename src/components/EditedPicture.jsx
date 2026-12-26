import { useEffect, useState } from 'react'
import { getSignedUrl } from '../lib/db'
import { combineWithOriginal, editNote } from '../lib/faithfulEdit'

/** Brings a picture edited in ChatGPT back, checked against the original, and saves it as a new version. */
export default function EditedPicture({ imagePath, wants, onSave, onDone }) {
  const [original, setOriginal] = useState(null) // { blob, url }
  const [edited, setEdited] = useState(null) // the picture as it came back
  const [keepDetail, setKeepDetail] = useState(true)
  const [result, setResult] = useState(null) // { file, url } ready to save
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    let url
    setOriginal(null)
    setEdited(null)
    getSignedUrl(imagePath).then(fetch).then(r => { if (!r.ok) throw new Error(); return r.blob() })
      .then(blob => { if (active) { url = URL.createObjectURL(blob); setOriginal({ blob, url }) } })
      .catch(() => { if (active) setStatus('The original picture couldn’t be loaded.') })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [imagePath])

  const { crop, clarify, colour } = wants
  useEffect(() => {
    let active = true
    let url
    setResult(null)
    if (!original || !edited) return
    const show = (blob, message) => {
      if (!active) return
      url = URL.createObjectURL(blob)
      const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg'
      setResult({ file: new File([blob], `ai-edit.${ext}`, { type: blob.type || 'image/jpeg' }), url })
      setStatus(message)
    }
    if (!keepDetail) {
      show(edited, 'This is ChatGPT’s own picture. Compare the faces and detail closely with the original.')
    } else {
      setStatus('Matching it to your original…')
      setTimeout(() => { // lets the message appear before the work starts
        if (!active) return
        combineWithOriginal(original.blob, edited, { crop, clarify, colour }).then(r => {
          if (!active) return
          if (r.matched) show(r.blob, r.cropped === false && crop ? 'No crop was found in the edited picture, so the whole original is shown.' : '')
          else setStatus('This picture differs too much from your original to match them up, so nothing has been made. Ask ChatGPT to try again, or untick the box to use its picture as it is.')
        }).catch(() => { if (active) setStatus('That picture couldn’t be read.') })
      }, 30)
    }
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [original, edited, keepDetail, crop, clarify, colour])

  async function handlePaste() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find(t => t.startsWith('image/'))
        if (type) { setEdited(await item.getType(type)); return }
      }
      setStatus('There is no copied picture. Download it from ChatGPT and choose the file instead.')
    } catch {
      setStatus('This browser wouldn’t allow that. Download the picture from ChatGPT and choose the file instead.')
    }
  }

  async function handleSave() {
    setBusy(true)
    try {
      await onSave(result.file, {
        note: editNote({ crop, clarify, colour }, keepDetail),
        suffix: colour ? 'AI coloured' : 'AI edited',
      })
      onDone()
    } catch (e) {
      setStatus(e.message || 'The picture could not be saved.')
      setBusy(false)
    }
  }

  return (
    <div className="ask-ai-answer">
      <h4 className="serif">Save the edited picture</h4>
      <p>Save the picture from ChatGPT to your device, then choose it here. Your original is always kept.</p>
      <div className="ask-ai-row">
        <label className="btn btn-outline">
          Choose edited picture
          <input type="file" accept="image/*" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) setEdited(f); e.target.value = '' }} />
        </label>
        <button type="button" className="btn btn-outline" onClick={handlePaste}>Paste picture</button>
      </div>
      <label className="ask-ai-check">
        <input type="checkbox" checked={keepDetail} onChange={e => setKeepDetail(e.target.checked)} />
        Keep all faces and detail from my original
      </label>
      {status && <p className="ask-ai-notice" role="status">{status}</p>}
      {result && original && (
        <>
          <div className="ask-ai-compare">
            <figure><img src={original.url} alt="Original" /><figcaption>Original</figcaption></figure>
            <figure><img src={result.url} alt="Edited" /><figcaption>New version</figcaption></figure>
          </div>
          <button type="button" className="btn" onClick={handleSave} disabled={busy}>
            {busy ? 'Saving…' : 'Save as a new version'}
          </button>
        </>
      )}
    </div>
  )
}
