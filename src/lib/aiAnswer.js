// Brings an answer from Claude or ChatGPT back into an entry. The question
// asks for a short summary in a fixed layout; this reads that layout out of
// whatever has been copied, and falls back to plain notes if it isn't there.

const START = 'ARCHIVE SUMMARY'
const END = 'END SUMMARY'
const BLANK = /^(unknown|not known|not found|not stated|none|n\/?a|unclear|-+|—+|\?+)?\.?$/i

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

/** What the answer should end with. fields: [{ key, label, hint, kind, current }] */
export function answerLayout(fields) {
  return [
    'After your answer, finish with a summary in a code block, in exactly the layout below, so that I can copy it back into my archive. Leave out any line you found no evidence for. Keep the summary to a clean narrative: put every source, citation and doubt in the two lines after it.',
    '',
    START,
    ...fields.filter(f => f.key !== 'ocr').map(f => `${f.label}: ${f.hint}`),
    'Summary: the main findings in one or two short paragraphs',
    'Uncertain: anything you assumed, inferred or could not confirm',
    'Sources: the names and web addresses of your sources',
    ...(fields.some(f => f.key === 'ocr') ? ['Text: the full text in the image, only if I asked you to transcribe it'] : []),
    END,
  ].join('\n')
}

/** '1952-03-14', '14 March 1952', 'about 1952', '1950s' → { precise, year, exact } or null */
export function parseDate(text) {
  const t = text.trim()
  let y, m, d
  let hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  if (hit) [y, m, d] = hit.slice(1).map(Number)
  else {
    hit = /^(?:[a-z]+,?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+),?\s+(\d{4})$/i.exec(t)
    const month = hit ? MONTHS.findIndex(n => n === hit[2].toLowerCase() || n.slice(0, 3) === hit[2].toLowerCase()) : -1
    if (month >= 0) { d = Number(hit[1]); m = month + 1; y = Number(hit[3]) }
  }
  if (y) {
    const check = new Date(Date.UTC(y, m - 1, d))
    if (check.getUTCMonth() === m - 1 && check.getUTCDate() === d) {
      return { precise: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, year: null, exact: true }
    }
  }
  const year = /(?<!\d)(1\d{3}|20\d{2})(?!\d)/.exec(t)
  if (!year) return null
  return { precise: null, year: Number(year[1]), exact: /^(about|around|circa|c\.?|ca\.?)?\s*\d{4}$/i.test(t) }
}

const showDate = v => v.precise || `about ${v.year}`

function readBlock(text, labels) {
  const upper = text.toUpperCase()
  const start = upper.lastIndexOf(START, upper.lastIndexOf(END) > 0 ? upper.lastIndexOf(END) - END.length : undefined)
  if (start < 0) return null
  const after = text.slice(start + START.length)
  const end = after.toUpperCase().indexOf(END)
  const lines = (end < 0 ? after : after.slice(0, end)).split(/\r?\n/)
  const byName = new Map(labels.map(l => [l.toLowerCase(), l]))
  const found = {}
  let open = null
  for (const line of lines) {
    // Allows for "**Date:** 1952" and "- Date: 1952"
    const m = open === 'Text' ? null : /^[\s>*•-]*([A-Za-z][A-Za-z ]*?)\s*\**\s*:\s*\**\s*(.*)$/.exec(line)
    const label = m && byName.get(m[1].toLowerCase())
    if (label) { open = label; found[label] = m[2] }
    else if (open && !/^\s*```/.test(line)) found[open] += `\n${line}`
  }
  for (const k of Object.keys(found)) {
    found[k] = found[k].trim()
    if (BLANK.test(found[k])) delete found[k]
  }
  return Object.keys(found).length ? found : null
}

/**
 * Returns { structured, rows } — rows: [{ key, label, value, shown, now, ticked }].
 * Blank boxes are ticked to be filled; ones that already say something
 * different are left for the person to choose.
 */
export function readAnswer(text, fields, notesNow, sourcesNow, from) {
  const found = readBlock(text, [...fields.filter(f => f.key !== 'ocr').map(f => f.label), 'Summary', 'Uncertain', 'Sources', 'Text'])
  const rows = []
  const extra = []
  if (found) {
    for (const f of fields) {
      const raw = f.key !== 'ocr' && found[f.label]
      if (!raw) continue
      const now = String(f.current ?? '').trim()
      let value = raw
      let shown = raw
      if (f.kind === 'date') {
        value = parseDate(raw)
        if (!value?.exact) extra.push(`${f.label}: ${raw}`) // e.g. "1950s": keep the wording as well as the year
        if (!value) continue
        shown = showDate(value)
      } else if (f.kind === 'year') {
        value = /(?<!\d)(1\d{3}|20\d{2})(?!\d)/.exec(raw)?.[1]
        if (!value) continue
        shown = value
      } else {
        value = shown = raw.replace(/\s*\n\s*/g, ' ')
      }
      if (shown.toLowerCase() === now.toLowerCase()) continue
      rows.push({ key: f.key, label: f.label, value, shown, now, ticked: !now })
    }
    if (found.Text && fields.some(f => f.key === 'ocr')) {
      const now = String(fields.find(f => f.key === 'ocr').current || '').trim()
      if (now !== found.Text) {
        rows.push({ key: 'ocr', label: 'Text read from the image', value: found.Text, shown: found.Text, now, ticked: !now })
      }
    }
  }
  // The findings go in the notes; where they came from and any doubts go in the sources box.
  const add = (before, text) => [(before || '').trimEnd(), text].filter(Boolean).join('\n\n')
  const body = found ? found.Summary : text.trim()
  if (body) rows.push({ key: 'notes', label: 'Add to notes', value: add(notesNow, body), shown: body, now: '', ticked: true })
  if (rows.length || found?.Sources || found?.Uncertain) {
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    const origin = [
      `From ${from}, ${date} (not checked).`,
      ...extra,
      found?.Uncertain && `Uncertain: ${found.Uncertain}`,
      found?.Sources && `Sources: ${found.Sources}`,
    ].filter(Boolean).join('\n')
    rows.push({ key: 'sources', label: 'Add to sources and accuracy', value: add(sourcesNow, origin), shown: origin, now: '', ticked: true })
  }
  return { structured: Boolean(found), rows }
}
