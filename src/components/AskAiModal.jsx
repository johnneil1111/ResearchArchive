import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { getSignedUrl } from '../lib/db'
import {
  AI_SERVICES, QUICK_QUESTIONS, buildPrompt, copyImage, isTouchDevice, prepareImage, serviceLink,
} from '../lib/askAi'
import { editRequest } from '../lib/faithfulEdit'
import EditedPicture from './EditedPicture'
import { answerLayout, readAnswer } from '../lib/aiAnswer'

/**
 * heading: what the entry is; details: [[label, value, maxLength?], …];
 * images: [{ path, label }] — the pictures that can go with the question.
 * fields: [{ key, label, hint, kind, current }] — boxes the answer can fill in.
 * onSaveEdited(file, { note, suffix }) keeps an edited picture as a new version.
 * onApply({ key: value, … }) puts the chosen parts of an answer into the entry.
 */
export default function AskAiModal({ heading, details, images = [], fields = [], notes = '', sources = '', firstImage, applyLabel, onApply, onSaveEdited, onClose }) {
  const [question, setQuestion] = useState('')
  const [edits, setEdits] = useState(null) // { crop, clarify, colour } while asking for an edited picture
  const [includeDetails, setIncludeDetails] = useState(true)
  const [imagePath, setImagePath] = useState(firstImage || images[0]?.path || '')
  const [image, setImage] = useState(null) // { file, png } once ready
  const [imageError, setImageError] = useState(false)
  const [notice, setNotice] = useState('')
  const [askedOf, setAskedOf] = useState('') // which service was opened, if known
  const [answer, setAnswer] = useState('')
  const [changed, setChanged] = useState({}) // rows ticked or unticked by hand
  const [answerNotice, setAnswerNotice] = useState('')
  const [applying, setApplying] = useState(false)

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

  const prompt = edits ? question.trim() : buildPrompt(question, details, includeDetails, answerLayout(fields))
  const result = answer.trim() ? readAnswer(answer, fields, notes, sources, askedOf || 'Claude or ChatGPT') : null
  const isTicked = r => changed[r.key] ?? r.ticked
  const chosen = result ? result.rows.filter(isTicked) : []
  const waiting = Boolean(imagePath) && !image && !imageError
  const canSend = Boolean(question.trim()) && !waiting && (!edits || (Boolean(image) && Object.values(edits).some(Boolean)))
  const shareData = image ? { files: [image.file], text: prompt } : { text: prompt }
  const showShare = isTouchDevice() && Boolean(navigator.canShare?.(shareData))

  function chooseEdits(next) {
    setEdits(next)
    setQuestion(editRequest(next))
    setNotice('')
    if (!imagePath) setImagePath(firstImage || images[0].path)
  }

  function takeAnswer(text) {
    setChanged({})
    setAnswerNotice('')
    // The question is still on the clipboard if the answer was never copied.
    if (/After your answer, finish with a summary in a code block/.test(text) && !/END SUMMARY[\s\S]*END SUMMARY/i.test(text)) {
      setAnswer('')
      setAnswerNotice('That is the question, not the answer. Copy the answer in Claude or ChatGPT, then try again.')
      return
    }
    setAnswer(text)
  }

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) takeAnswer(text)
      else setAnswerNotice('There is no copied text. Copy the answer in Claude or ChatGPT first.')
    } catch {
      setAnswerNotice('This browser wouldn’t allow that. Click in the box and paste the answer there instead.')
    }
  }

  async function handleApply() {
    setApplying(true)
    try {
      await onApply(Object.fromEntries(chosen.map(r => [r.key, r.value])))
      onClose()
    } catch (e) {
      setAnswerNotice(e.message || 'The entry could not be updated.')
      setApplying(false)
    }
  }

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
    setAskedOf(service.name)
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
            <button key={q.label} type="button" className="btn btn-outline ask-ai-small" onClick={() => { setEdits(null); setQuestion(q.text) }}>
              {q.label}
            </button>
          ))}
          {onSaveEdited && images.length > 0 && (
            <button type="button" className="btn btn-outline ask-ai-small"
              onClick={() => chooseEdits({ crop: true, clarify: true, colour: false })}>
              Improve picture
            </button>
          )}
        </div>

        {edits && (
          <div className="ask-ai-edits">
            {[['crop', 'Crop'], ['clarify', 'Clarify'], ['colour', 'Add natural colour']].map(([key, label]) => (
              <label key={key} className="ask-ai-check">
                <input type="checkbox" checked={edits[key]} onChange={e => chooseEdits({ ...edits, [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
        )}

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
              {!edits && <option value="">No picture</option>}
            </select>
            {imageError && <span className="login-error">The picture couldn’t be loaded, so only the question will go.</span>}
          </div>
        )}

        {!edits && <label className="ask-ai-check">
          <input type="checkbox" checked={includeDetails} onChange={e => setIncludeDetails(e.target.checked)} />
          Include this entry’s details and notes
        </label>}
        {edits && <p className="ask-ai-notice" style={{ marginBottom: 12 }}>ChatGPT only: Claude can look at photographs but can’t edit them.</p>}
        {!edits && includeDetails && question.trim() && (
          <details className="ask-ai-preview">
            <summary>See exactly what will be sent</summary>
            <div>{prompt}</div>
          </details>
        )}

        {showShare && (
          <button type="button" className="btn ask-ai-share" onClick={handleShare} disabled={!canSend}>
            {waiting ? 'Getting the picture ready…' : edits ? 'Share to the ChatGPT app' : 'Share to the Claude or ChatGPT app'}
          </button>
        )}
        <div className="ask-ai-row">
          {AI_SERVICES.filter(s => !edits || s.editsPictures).map(s => (
            <button key={s.name} type="button" className={showShare ? 'btn btn-outline' : 'btn'}
              onClick={() => handleOpen(s)} disabled={!canSend}>
              {waiting && !showShare ? 'Getting ready…' : `Open ${s.name}`}
            </button>
          ))}
          <button type="button" className="btn btn-outline" onClick={() => handleCopy('question')} disabled={!question.trim()}>Copy question</button>
          {image && <button type="button" className="btn btn-outline" onClick={() => handleCopy('picture')}>Copy picture</button>}
        </div>
        {notice && <p className="ask-ai-notice" role="status">{notice}</p>}

        {edits && imagePath ? (
          <EditedPicture imagePath={imagePath} wants={edits} onDone={onClose}
            onSave={(file, info) => onSaveEdited(file, info, imagePath)} />
        ) : (
        <div className="ask-ai-answer">
          <h4 className="serif">Put the answer in this entry</h4>
          <p>Copy the answer in Claude or ChatGPT (the summary box at the end is enough), then come back here.</p>
          <button type="button" className="btn btn-outline" onClick={handlePaste}>Paste answer</button>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="ask-ai-answer">Answer</label>
            <textarea id="ask-ai-answer" value={answer} onChange={e => takeAnswer(e.target.value)} style={{ minHeight: 70 }} />
          </div>
          {answerNotice && <p className="ask-ai-notice" role="status">{answerNotice}</p>}
          {result && (
            <>
              {!result.structured && <p>No summary box was found, so the whole answer will go into the notes.</p>}
              {result.rows.map(r => (
                <label key={r.key} className="ask-ai-result">
                  <input type="checkbox" checked={isTicked(r)}
                    onChange={e => setChanged(prev => ({ ...prev, [r.key]: e.target.checked }))} />
                  <span>
                    <strong>{r.label}</strong>
                    <span className="ask-ai-value">{r.shown}</span>
                    {r.now && <span className="ask-ai-now">Replaces: {r.now}</span>}
                  </span>
                </label>
              ))}
              {result.rows.length === 0 && <p>There is nothing new in this answer.</p>}
            </>
          )}
        </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Close</button>
          {result && !edits && (
            <button type="button" className="btn" onClick={handleApply} disabled={!chosen.length || applying}>
              {applying ? 'Saving…' : applyLabel}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
