import { useState } from 'react'
import { supabase, BUCKET } from '../lib/supabase'
import { signInToOneDrive, signOutOfOneDrive, getGraphToken, getActiveAccount, isOneDriveConfigured } from '../lib/msal'
import { getOrCreateFolderPath, uploadFile, buildProjectCsv, guessExtension } from '../lib/graphExport'

async function fetchAllFolders(projectIds) {
  const { data } = await supabase.from('folders').select('*').in('project_id', projectIds)
  return data || []
}

async function fetchAllItems(projectIds) {
  let all = []
  let from = 0
  const pageSize = 1000
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { data } = await supabase
      .from('items').select('*')
      .in('project_id', projectIds)
      .range(from, from + pageSize - 1)
    if (!data || data.length === 0) break
    all = all.concat(data)
    if (data.length < pageSize) break
    from += pageSize
  }
  return all
}

export default function OneDriveExportModal({ projects, onClose }) {
  const [account, setAccount] = useState(getActiveAccount())
  const [scope, setScope] = useState('all')
  const [running, setRunning] = useState(false)
  const [progressLabel, setProgressLabel] = useState('')
  const [log, setLog] = useState([])
  const [summary, setSummary] = useState(null)
  const [connectError, setConnectError] = useState('')

  function addLog(line) {
    setLog(prev => [...prev.slice(-300), line])
  }

  async function handleConnect() {
    setConnectError('')
    try {
      const acc = await signInToOneDrive()
      setAccount(acc)
    } catch (e) {
      setConnectError(e.message || 'Sign-in failed')
    }
  }

  async function handleDisconnect() {
    await signOutOfOneDrive()
    setAccount(null)
  }

  async function runExport() {
    setRunning(true)
    setSummary(null)
    setLog([])
    let uploaded = 0, skipped = 0, failed = 0

    try {
      const token = await getGraphToken()
      const folderCache = new Map()

      const scopedProjects = scope === 'all' ? projects : projects.filter(p => p.id === scope)
      const projectIds = scopedProjects.map(p => p.id)

      addLog('Fetching folders and items…')
      const allFolders = await fetchAllFolders(projectIds)
      const allItems = await fetchAllItems(projectIds)
      const folderNameById = Object.fromEntries(allFolders.map(f => [f.id, f.name]))
      const itemTitleById = Object.fromEntries(allItems.map(i => [i.id, i.title || 'Untitled']))

      for (const project of scopedProjects) {
        const projectItems = allItems.filter(i => i.project_id === project.id)
        addLog(`“${project.name}” — ${projectItems.length} item(s)`)

        for (let i = 0; i < projectItems.length; i++) {
          const item = projectItems[i]
          setProgressLabel(`${project.name}: item ${i + 1} / ${projectItems.length}`)
          const folderName = item.folder_id ? (folderNameById[item.folder_id] || 'Unfiled') : 'Unfiled'

          try {
            if (item.file_path) {
              const alreadySynced = item.file_hash && item.onedrive_synced_hash === item.file_hash
              if (!alreadySynced) {
                const folderId = await getOrCreateFolderPath(
                  token, ['Research Archive', project.name, folderName], folderCache
                )
                const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(item.file_path)
                if (dlErr || !blob) throw new Error(dlErr?.message || 'could not download file')
                const filename = item.original_filename || `${item.title || 'item'}${guessExtension(item.file_type)}`
                await uploadFile(token, folderId, filename, blob, blob.type)
                await supabase.from('items').update({
                  onedrive_synced_at: new Date().toISOString(),
                  onedrive_synced_hash: item.file_hash || null,
                }).eq('id', item.id)
                uploaded++
              } else {
                skipped++
              }
            }
          } catch (e) {
            failed++
            addLog(`Failed: “${item.title || 'untitled item'}” — ${e.message}`)
          }
        }

        try {
          const csv = buildProjectCsv(projectItems, folderNameById, itemTitleById)
          const projectFolderId = await getOrCreateFolderPath(token, ['Research Archive', project.name], folderCache)
          await uploadFile(token, projectFolderId, 'metadata.csv', new Blob([csv], { type: 'text/csv' }), 'text/csv')
        } catch (e) {
          addLog(`Could not write metadata.csv for “${project.name}” — ${e.message}`)
        }
      }

      addLog('Done.')
      setSummary({ uploaded, skipped, failed })
    } catch (e) {
      addLog(`Export stopped: ${e.message}`)
    }
    setRunning(false)
    setProgressLabel('')
  }

  return (
    <div className="modal-backdrop" onClick={running ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <h3 className="serif">Export to OneDrive</h3>
        <p style={{ fontSize: 13, color: '#52544B', marginTop: -10 }}>
          Creates a "Research Archive" folder in your OneDrive, mirroring your
          Projects and Folders, with each item's file alongside a metadata.csv
          per project. Re-running only uploads files that are new or changed.
        </p>

        {!isOneDriveConfigured() ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>
            OneDrive export isn't set up yet. See <code>ONEDRIVE_SETUP.md</code> in
            the project folder for the one-time steps (a quick, free Azure app
            registration), then add <code>VITE_MSAL_CLIENT_ID</code> to your
            environment variables and redeploy. Everything else in the app
            works fine without this — it's entirely optional.
          </p>
        ) : !account ? (
          <>
            <button className="btn" onClick={handleConnect}>Connect to OneDrive</button>
            {connectError && <div className="login-error">{connectError}</div>}
          </>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: '#52544B' }}>
              Connected as {account.username}. <button onClick={handleDisconnect}
                style={{ background: 'none', border: 'none', color: '#A8432E', cursor: 'pointer', padding: 0, fontSize: 12.5 }}>
                Disconnect
              </button>
            </p>

            <div className="field">
              <label>What to export</label>
              <select value={scope} onChange={e => setScope(e.target.value)} disabled={running}>
                <option value="all">All projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name} only</option>)}
              </select>
            </div>

            <button className="btn" onClick={runExport} disabled={running}>
              {running ? 'Exporting…' : 'Start export'}
            </button>

            {progressLabel && <p className="mono" style={{ fontSize: 12.5, marginTop: 10 }}>{progressLabel}</p>}

            {summary && (
              <p style={{ fontSize: 13, marginTop: 10 }}>
                {summary.uploaded} uploaded, {summary.skipped} already up to date, {summary.failed} failed.
              </p>
            )}

            {log.length > 0 && (
              <div className="mono" style={{
                fontSize: 11, maxHeight: 140, overflowY: 'auto', marginTop: 10,
                border: '1px solid #D8D2C2', borderRadius: 6, padding: 8, background: '#F2EEE4',
              }}>
                {log.map((line, i) => <div key={i}>{line}</div>)}
              </div>
            )}
          </>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose} disabled={running}>
            {running ? 'Exporting…' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  )
}
