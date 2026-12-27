// A small stand-in for the parts of the Supabase client this app used,
// backed by the in-memory archive (store.js) and OneDrive. Keeping the
// same shape — db.from('items').select('*').eq('project_id', id) — means
// the rest of the app's screens didn't need rewriting.
//
// Only what the app actually uses is implemented: select (with the few
// related-table expansions used), insert, update, delete, eq, in,
// not-is-null, or(...ilike...), textSearch, order, range, limit, single.

import * as store from './store'
import {
  uploadStoredFile, deleteStoredFile, downloadStoredFile, getFileUrl, getThumbnailUrl,
} from './onedrive'
import { initAuth, signOut, getActiveAccount } from './msal'

export const BUCKET = 'archive-items'

// Related-table expansions used in select() strings.
const RELATIONS = {
  biographies: {
    biography_files: { kind: 'many', fk: 'biography_id' },
    biography_items: { kind: 'many', fk: 'biography_id' },
  },
  biography_items: {
    items: { kind: 'one', fk: 'item_id' },
    biographies: { kind: 'one', fk: 'biography_id' },
  },
  locations: {
    location_files: { kind: 'many', fk: 'location_id' },
    location_items: { kind: 'many', fk: 'location_id' },
  },
  location_items: {
    items: { kind: 'one', fk: 'item_id' },
    locations: { kind: 'one', fk: 'location_id' },
  },
}

function clone(v) { return v === null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)) }

/** Splits "a, b, rel(x, y), other(count)" at top-level commas. */
function splitTopLevel(str) {
  const parts = []
  let depth = 0, cur = ''
  for (const ch of str) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

function parseSelect(str) {
  const cols = []
  const embeds = []
  for (const part of splitTopLevel(str || '*')) {
    const m = part.match(/^(\w+)\((.*)\)$/)
    if (m) embeds.push({ table: m[1], cols: m[2].trim() })
    else cols.push(part)
  }
  return { cols, embeds }
}

function pick(row, cols) {
  if (!cols.length || cols.includes('*')) return clone(row)
  const out = {}
  for (const c of cols) out[c] = clone(row[c])
  return out
}

function shape(table, rows, selectStr) {
  const { cols, embeds } = parseSelect(selectStr)
  const T = store.getTables()
  return rows.map(row => {
    const out = pick(row, cols)
    for (const e of embeds) {
      const rel = RELATIONS[table]?.[e.table]
      if (!rel) continue
      if (rel.kind === 'many') {
        const related = T[e.table].filter(r => r[rel.fk] === row.id)
        out[e.table] = e.cols === 'count' ? [{ count: related.length }] : related.map(r => pick(r, parseSelect(e.cols).cols))
      } else {
        const target = T[e.table].find(r => r.id === row[rel.fk])
        out[e.table] = target ? pick(target, parseSelect(e.cols).cols) : null
      }
    }
    return out
  })
}

// ---- search (replaces Postgres full-text search) ----

const SEARCH_FIELDS = [
  ['title', 4], ['subject', 4], ['location', 2], ['tags', 2],
  ['notes', 1], ['source_notes', 1], ['ocr_text', 1], ['body_text', 1],
]

function parseSearch(q) {
  const terms = []
  const re = /(-?)"([^"]+)"|(-?)(\S+)/g
  let m
  while ((m = re.exec(q))) {
    const neg = (m[1] || m[3]) === '-'
    const text = (m[2] || m[4] || '').toLowerCase()
    if (!text || text === 'or' || text === 'and') continue
    terms.push({ text, neg })
  }
  return terms
}

function searchScore(row, terms) {
  let score = 0
  for (const t of terms) {
    let hit = 0
    for (const [field, weight] of SEARCH_FIELDS) {
      const v = row[field]
      const text = Array.isArray(v) ? v.join(' ') : (v || '')
      if (text.toLowerCase().includes(t.text)) hit += weight
    }
    if (t.neg && hit) return 0
    if (!t.neg && !hit) return 0
    score += hit
  }
  return score || (terms.every(t => t.neg) ? 1 : 0)
}

function likeToTest(pattern) {
  const body = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*')
  const re = new RegExp(`^${body}$`, 'is')
  return (v) => v != null && re.test(String(v))
}

class Query {
  constructor(table) {
    this.table = table
    this.action = 'select'
    this.selectStr = '*'
    this.returning = false
    this.filters = []
    this.orders = []
    this.rangeFrom = null
    this.rangeTo = null
    this.limitN = null
    this.singleRow = false
    this.payload = null
    this.search = null
  }

  select(cols = '*') {
    if (this.action === 'select') this.selectStr = cols
    else { this.returning = true; this.selectStr = cols }
    return this
  }
  insert(rows) { this.action = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this }
  update(fields) { this.action = 'update'; this.payload = fields; return this }
  delete() { this.action = 'delete'; return this }

  eq(col, val) {
    // Single-user archive: ownership filters always match.
    if (col !== 'owner_id') this.filters.push(r => r[col] === val)
    return this
  }
  in(col, vals) { const set = new Set(vals); this.filters.push(r => set.has(r[col])); return this }
  not(col, op, val) {
    if (op === 'is' && val === null) this.filters.push(r => r[col] !== null && r[col] !== undefined)
    else this.filters.push(r => r[col] !== val)
    return this
  }
  or(expr) {
    const tests = expr.split(',').map(part => {
      const [col, op, ...rest] = part.split('.')
      const value = rest.join('.')
      if (op === 'ilike') { const t = likeToTest(value); return r => t(r[col]) }
      if (op === 'eq') return r => String(r[col]) === value
      return () => false
    })
    this.filters.push(r => tests.some(t => t(r)))
    return this
  }
  textSearch(_col, q) { this.search = parseSearch(q); return this }
  order(col, { ascending = true, nullsFirst } = {}) { this.orders.push({ col, ascending, nullsFirst: nullsFirst ?? !ascending }); return this }
  range(from, to) { this.rangeFrom = from; this.rangeTo = to; return this }
  limit(n) { this.limitN = n; return this }
  single() { this.singleRow = true; return this }

  matching() {
    let rows = store.getTables()[this.table] || []
    for (const f of this.filters) rows = rows.filter(f)
    return rows
  }

  run() {
    try {
      const T = this.table
      let rows

      if (this.action === 'insert') {
        const ownerId = getActiveAccount()?.homeAccountId || 'owner'
        rows = store.insertRows(T, this.payload, ownerId)
        if (!this.returning) return { data: null, error: null }
      } else if (this.action === 'update') {
        const targets = this.matching()
        store.updateRows(T, targets.map(r => store.rowKey(T, r)), this.payload)
        if (!this.returning) return { data: null, error: null }
        const keys = new Set(targets.map(r => store.rowKey(T, r)))
        rows = store.getTables()[T].filter(r => keys.has(store.rowKey(T, r)))
      } else if (this.action === 'delete') {
        const targets = this.matching()
        store.deleteRows(T, targets.map(r => store.rowKey(T, r)))
        return { data: null, error: null }
      } else {
        rows = this.matching()
        if (this.search) {
          const scored = rows.map(r => [r, searchScore(r, this.search)]).filter(([, s]) => s > 0)
          scored.sort((a, b) => b[1] - a[1])
          rows = scored.map(([r]) => r)
        }
        if (this.orders.length) {
          rows = [...rows].sort((a, b) => {
            for (const { col, ascending, nullsFirst } of this.orders) {
              const av = a[col], bv = b[col]
              const an = av === null || av === undefined, bn = bv === null || bv === undefined
              if (an && bn) continue
              if (an) return nullsFirst ? -1 : 1
              if (bn) return nullsFirst ? 1 : -1
              if (av < bv) return ascending ? -1 : 1
              if (av > bv) return ascending ? 1 : -1
            }
            return 0
          })
        }
        if (this.rangeFrom !== null) rows = rows.slice(this.rangeFrom, this.rangeTo + 1)
        if (this.limitN !== null) rows = rows.slice(0, this.limitN)
      }

      const data = shape(T, rows, this.selectStr)
      if (this.singleRow) {
        return data.length ? { data: data[0], error: null } : { data: null, error: { message: 'No matching record' } }
      }
      return { data, error: null }
    } catch (e) {
      return { data: null, error: { message: e.message || String(e) } }
    }
  }

  then(resolve, reject) {
    return Promise.resolve().then(() => this.run()).then(resolve, reject)
  }
}

// ---- files ----

const storage = {
  from() {
    return {
      async upload(path, file) {
        try { await uploadStoredFile(path, file); return { data: { path }, error: null } }
        catch (e) { return { data: null, error: { message: e.message } } }
      },
      async remove(paths) {
        try { await Promise.all(paths.map(p => deleteStoredFile(p))); return { data: null, error: null } }
        catch (e) { return { data: null, error: { message: e.message } } }
      },
      async download(path) {
        try { return { data: await downloadStoredFile(path), error: null } }
        catch (e) { return { data: null, error: { message: e.message } } }
      },
      async createSignedUrl(path) {
        try { return { data: { signedUrl: await getFileUrl(path) }, error: null } }
        catch (e) { return { data: null, error: { message: e.message } } }
      },
    }
  },
}

// ---- sign-in ----

const authListeners = new Set()
let sessionPromise = null

function sessionFor(account) {
  return account ? { user: { id: account.homeAccountId, email: account.username, name: account.name } } : null
}

const auth = {
  /** Resolves once sign-in is checked and (if signed in) the archive is loaded. */
  getSession() {
    if (!sessionPromise) {
      sessionPromise = (async () => {
        const account = await initAuth()
        if (account) await store.load(account.homeAccountId)
        return { data: { session: sessionFor(account) } }
      })()
    }
    return sessionPromise
  },
  onAuthStateChange(cb) {
    authListeners.add(cb)
    return { data: { subscription: { unsubscribe: () => authListeners.delete(cb) } } }
  },
  async signOut() {
    await store.flush()
    await signOut()
  },
}

export const db = {
  from: (table) => new Query(table),
  storage,
  auth,
}

export async function getSignedUrl(path) {
  if (!path) return null
  try { return await getFileUrl(path) } catch (e) { console.error('file url error', e); return null }
}

export async function getThumbUrl(path) {
  if (!path) return null
  try { return await getThumbnailUrl(path) } catch (e) { console.error('thumbnail url error', e); return null }
}
