import { useRef, useState } from 'react'
import { uploadStoredFile } from '../lib/onedrive'
import { replaceAll, getTables, TABLES } from '../lib/store'
import { idbGet, idbSet } from '../lib/idb'

// One-off move from the old Supabase version. Reads every table from
// Supabase, copies every stored file into OneDrive, then writes the
// metadata as archive.json. Safe to re-run: files already copied are
// remembered on this device and skipped, so if it's interrupted (or a
// few files fail) just run it again.

const DONE_KEY = 'import:done-paths'
const BUCKET = 'archive-items'
const PARALLEL = 3

async function fetchAll(supa, table, log) {
  let all = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supa.from(table).select('*').range(from, from + 999)
    if (error) {
      // Tables from later versions (e.g. biographies) may not exist in older setups.
      if (from === 0) { log(`  ${table}: not found — skipped (${error.message})`); return [] }
      throw new Error(`${table}: ${error.message}`)
    }
    all = all.concat(data || [])
    if (!data || data.length < 1000) break
  }
  return all
}

export default function ImportModal({ onClose, onDone }) {
  const [url, setUrl] = useState(import.meta.env.VITE_SUPABASE_URL || '')
  const [anonKey, setAnonKey] = useState(import.meta.env.VITE_SUPABASE_ANON_KEY || '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState('')
  const [log, setLog] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const cancelled = useRef(false)

  const existing = getTables()
  const existingCount = existing.items.length + existing.projects.length + existing.biographies.length

  function addLog(line) { setLog(prev => [...prev.slice(-400), line]) }

  async function run() {
    setError('')
    setResult(null)
    setLog([])
    if (!url || !anonKey || !email || !password) { setError('All four boxes are needed.'); return }
    if (existingCount > 0 && !confirm('This replaces everything currently in the OneDrive archive with the Supabase data. Continue?')) return

    cancelled.current = false
    setRunning(true)
    let wakeLock = null
    try { wakeLock = await navigator.wakeLock?.request('screen') } catch { /* not supported — fine */ }

    try {
      addLog('Connecting to Supabase…')
      const { createClient } = await import('@supabase/supabase-js')
      const supa = createClient(url.trim(), anonKey.trim())
      const { error: authErr } = await supa.auth.signInWithPassword({ email: email.trim(), password })
      if (authErr) throw new Error(`Supabase sign-in failed: ${authErr.message}`)

      addLog('Reading records…')
      const tables = {}
      for (const t of TABLES) {
        tables[t] = await fetchAll(supa, t, addLog)
        addLog(`  ${t}: ${tables[t].length}`)
      }
      for (const item of tables.items) delete item.search_vector // rebuilt in the app, not stored

      const paths = new Set()
      for (const i of tables.items) {
        if (i.file_path) paths.add(i.file_path)
        if (i.thumbnail_path) paths.add(i.thumbnail_path)
      }
      for (const f of tables.biography_files) if (f.file_path) paths.add(f.file_path)

      const done = new Set((await idbGet(DONE_KEY)) || [])
      const todo = [...paths].filter(p => !done.has(p))
      addLog(`Files: ${paths.size} in total, ${paths.size - todo.length} already copied, ${todo.length} to copy.`)

      let copied = 0, failed = 0, next = 0
      const failures = []
      async function worker() {
        while (next < todo.length && !cancelled.current) {
          const path = todo[next++]
          try {
            const { data: blob, error: dlErr } = await supa.storage.from(BUCKET).download(path)
            if (dlErr || !blob) throw new Error(dlErr?.message || 'download failed')
            await uploadStoredFile(path, blob)
            done.add(path)
            copied++
            if (copied % 10 === 0) idbSet(DONE_KEY, [...done])
          } catch (e) {
            failed++
            failures.push(path)
            addLog(`  Failed: ${path.split('/').pop()} — ${e.message}`)
          }
          setProgress(`Copying files: ${copied + failed} / ${todo.length}${failed ? ` (${failed} failed)` : ''}`)
        }
      }
      await Promise.all(Array.from({ length: PARALLEL }, worker))
      await idbSet(DONE_KEY, [...done])

      if (cancelled.current) {
        addLog('Stopped. Run the import again to carry on — copied files will be skipped.')
        setResult({ stopped: true, copied, failed })
        return
      }

      addLog('Saving records to OneDrive…')
      setProgress('Saving records…')
      await replaceAll(tables)
      addLog('Done.')
      setResult({ copied, failed, items: tables.items.length, biographies: tables.biographies.length })
      onDone?.()
    } catch (e) {
      setError(e.message || String(e))
      addLog(`Stopped: ${e.message}`)
    } finally {
      setRunning(false)
      setProgress('')
      try { await wakeLock?.release() } catch { /* ignore */ }
    }
  }

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <h3 className="serif">Import from Supabase</h3>
        <p style={{ fontSize: 13, color: 'var(--slate)', marginTop: -10 }}>
          Copies everything from the old Supabase version — projects, folders, items, biographies
          and all their files — into your OneDrive. Do this once, on your PC, and leave the tab
          open until it finishes; with around 1,600 photos expect it to take a while. If it stops
          part-way, just run it again: files already copied are skipped.
        </p>

        <div className="field">
          <label>Supabase project URL</label>
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" disabled={running} />
        </div>
        <div className="field">
          <label>Supabase anon (public) key</label>
          <input value={anonKey} onChange={e => setAnonKey(e.target.value)} disabled={running} />
        </div>
        <div className="field-row">
          <div className="field">
            <label>Your old app email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} disabled={running} />
          </div>
          <div className="field">
            <label>Your old app password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} disabled={running} />
          </div>
        </div>
        <p style={{ fontSize: 11, color: 'var(--slate)', marginTop: -4 }}>
          The URL and anon key are in your old <span className="mono">.env</span> file, or in Supabase under
          Project Settings → API. Nothing typed here is saved.
        </p>

        {progress && <p className="mono" style={{ fontSize: 12.5 }}>{progress}</p>}
        {log.length > 0 && <div className="import-log">{log.join('\n')}</div>}
        {error && <div className="login-error">{error}</div>}
        {result && !result.stopped && (
          <p style={{ fontSize: 13, color: result.failed ? 'var(--rust)' : 'var(--original)' }}>
            Imported {result.items} items and {result.biographies} biographies; {result.copied} files copied this run.
            {result.failed > 0 && ` ${result.failed} file(s) failed — run the import again to retry them.`}
          </p>
        )}

        <div className="modal-actions">
          <div>
            {running && <button className="btn btn-outline" onClick={() => { cancelled.current = true }}>Stop</button>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline" onClick={onClose} disabled={running}>Close</button>
            <button className="btn" onClick={run} disabled={running}>{running ? 'Importing…' : 'Start import'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
