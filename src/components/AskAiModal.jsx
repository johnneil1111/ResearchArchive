import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getSignedUrl } from '../lib/db'
import {
  AI_SERVICES, QUICK_QUESTIONS, buildPrompt, copyImage, isTouchDevice, prepareImage, serviceLink,
} from '../lib/askAi'

/**
 * heading: what the entry is; details: [[label, value, maxLength?], …];
 * images: [{ path, label }] — the pictures that can go with the question.
 */
export default function AskAiModal({ heading, details, images = [], onClose }) {
  const [question, setQuestion] = useState('')
  const [includeDetails, setIncludeDetails] = useState(true)
  const [imagePath, setImagePath] = useState(images[0]?.path || '')
  const [image, setImage] = useState(null) // { file, png } once ready
  const [imageError, setImageError] = useState(false)
  const [notice, setNotice] = useState('')

  // Got ready in advance, because browsers only allow copying and sharing
  // for a moment after a tap.
  useEffect(() => {
    let active = true
    setImage(null)
    setImageError(false)
    if (!imagePath) return
    getSignedUrl(imagePath).then(prepareImage)
      .then(ready => { if (active) setImage(ready) })
      .catch(() => { if (active) setImageError(true) })
    return () => { active = false }
  }, [imagePath])

  useEffect(() => {
    function onKey(e) {
      if (e.key !== 'Escape') return
      e.stopPropagation() // closes this window only, not the viewer underneath
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const prompt = buildPrompt(question, details, includeDetails)
  const waiting = Boolean(imagePath) && !image && !imageError
  const canSend = Boolean(question.trim()) && !waiting
  const shareData = image ? { files: [image.file], text: prompt } : { text: prompt }
  const showShare = isTouchDevice() && Boolean(navigator.canShare?.(shareData))

  async function handleShare() {
    // Some apps take the picture but ignore the words, so the question is copied as well.
    const copied = navigator.clipboard?.writeText(prompt).then(() => true, () => false)
    try {
      await navigator.share(shareData)
      setNotice((await copied) ? 'If the question didn’t arrive with the picture, paste it in — it has been copied.' : '')
    } catch (e) {
      if (e?.name !== 'AbortError') setNotice('Sharing didn’t open. Please tap again, or use the buttons below.')
    }
  }

  async function handleOpen(service) {
    const { url, prefilled } = serviceLink(service, prompt)
    let copied = true
    try {
      if (image) await copyImage(image.png)
      else await navigator.clipboard.writeText(prompt)
    } catch { copied = false }
    window.open(url, '_blank', 'noopener')

    if (image) {
      setNotice(`${copied
        ? `The picture is copied: click in ${service.name}’s message box and paste it (Ctrl+V).`
        : `The picture couldn’t be copied: use Copy picture below, or download it and drag it into ${service.name}.`
      } ${prefilled
        ? 'If the question isn’t already there, come back and press Copy question.'
        : 'Then come back, press Copy question, and paste that too.'}`)
    } else {
      setNotice(copied ? `The question is copied: if it isn’t already in ${service.name}, paste it in.` : 'Press Copy question below, then paste it in.')
    }
  }

  async function handleCopy(what) {
    try {
      if (what === 'picture') await copyImage(image.png)
      else await navigator.clipboard.writeText(prompt)
      setNotice(what === 'picture' ? 'Picture copied.' : 'Question copied.')
    } catch {
      setNotice(`The ${what} couldn’t be copied on this device.`)
    }
  }

  // Drawn at the end of the page, so it sits above the viewer or edit window it was opened from.
  return createPortal(
    <div className="modal-backdrop" style={{ zIndex: 70 }} onClick={e => { e.stopPropagation(); onClose() }}>
      <div className="modal ask-ai" role="dialog" aria-label="Ask Claude or ChatGPT" onClick={e => e.stopPropagation()}>
        <h3 className="serif" style={{ marginBottom: 6 }}>Ask Claude or ChatGPT</h3>
        <p className="ask-ai-heading">{heading}</p>

        <div className="ask-ai-row">
          {QUICK_QUESTIONS.filter(q => !q.needsImage || images.length > 0).map(q => (
            <button key={q.label} type="button" className="btn btn-outline ask-ai-small" onClick={() => setQuestion(q.text)}>
              {q.label}
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="ask-ai-question">Your question</label>
          <textarea id="ask-ai-question" value={question} onChange={e => setQuestion(e.target.value)}
            placeholder="Type a question, or choose one above" style={{ minHeight: 120 }} />
        </div>

        {images.length > 0 && (
          <div className="field">
            <label htmlFor="ask-ai-picture">Picture to send</label>
            <select id="ask-ai-picture" value={imagePath} onChange={e => setImagePath(e.target.value)}>
              {images.map((im, i) => <option key={im.path} value={im.path}>{im.label || `Picture ${i + 1}`}</option>)}
              <option value="">No picture</option>
            </select>
            {imageError && <span className="login-error">The picture couldn’t be loaded, so only the question will go.</span>}
          </div>
        )}

        <label className="ask-ai-check">
          <input type="checkbox" checked={includeDetails} onChange={e => setIncludeDetails(e.target.checked)} />
          Include this entry’s details and notes
        </label>
        {includeDetails && question.trim() && (
          <details className="ask-ai-preview">
            <summary>See exactly what will be sent</summary>
            <div>{prompt}</div>
          </details>
        )}

        {showShare && (
          <button type="button" className="btn ask-ai-share" onClick={handleShare} disabled={!canSend}>
            {waiting ? 'Getting the picture ready…' : 'Share to the Claude or ChatGPT app'}
          </button>
        )}
        <div className="ask-ai-row">
          {AI_SERVICES.map(s => (
            <button key={s.name} type="button" className={showShare ? 'btn btn-outline' : 'btn'}
              onClick={() => handleOpen(s)} disabled={!canSend}>
              {waiting && !showShare ? 'Getting ready…' : `Open ${s.name}`}
            </button>
          ))}
          <button type="button" className="btn btn-outline" onClick={() => handleCopy('question')} disabled={!question.trim()}>Copy question</button>
          {image && <button type="button" className="btn btn-outline" onClick={() => handleCopy('picture')}>Copy picture</button>}
        </div>
        {notice && <p className="ask-ai-notice" role="status">{notice}</p>}

        <div className="modal-actions">
          <span />
          <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
