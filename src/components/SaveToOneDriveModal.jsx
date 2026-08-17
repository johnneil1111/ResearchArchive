import { useState } from 'react'
import { supabase, BUCKET } from '../lib/supabase'
import { signInToOneDrive, signOutOfOneDrive, getGraphToken, getActiveAccount, isOneDriveConfigured } from '../lib/msal'
import { getOrCreateFolderPath, uploadFile } from '../lib/graphExport'

/**
 * Single-item version of the bulk OneDrive export — saves just this one
 * file into the same "Research Archive / <project> / <folder>" structure
 * the full export uses, so files end up in a consistent place either way.
 */
export default function SaveToOneDriveModal({ item, projectName, folderName, blob, filename, onClose }) {
  const [account, setAccount] = useState(getActiveAccount())
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [connectError, setConnectError] = useState('')
  const [done, setDone] = useState(false)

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

  async function handleSave() {
    setWorking(true)
    setError('')
    try {
      const token = await getGraphToken()
      const folderId = await getOrCreateFolderPath(
        token, ['Research Archive', projectName || 'Unfiled project', folderName || 'Unfiled'], new Map()
      )
      let fileBlob = blob
      let name = filename
      if (!fileBlob) {
        const { data, error: dlErr } = await supabase.storage.from(BUCKET).download(item.file_path)
        if (dlErr || !data) throw new Error(dlErr?.message || 'Could not download the file.')
        fileBlob = data
        name = item.original_filename || `${item.title || 'item'}.docx`
      }
      await uploadFile(token, folderId, name, fileBlob, fileBlob.type)
      if (item) {
        await supabase.from('items').update({
          onedrive_synced_at: new Date().toISOString(),
          onedrive_synced_hash: item.file_hash || null,
        }).eq('id', item.id)
      }
      setDone(true)
    } catch (e) {
      setError(e.message || 'Could not save to OneDrive.')
    }
    setWorking(false)
  }

  return (
    <div className="modal-backdrop" onClick={working ? undefined : onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <h3 className="serif">Save to OneDrive</h3>
        <p style={{ fontSize: 13, color: '#52544B', marginTop: -10 }}>
          Saves this file to Research Archive / {projectName || 'Unfiled project'} / {folderName || 'Unfiled'} in your OneDrive.
        </p>

        {!isOneDriveConfigured() ? (
          <p style={{ fontSize: 13, color: 'var(--slate)' }}>
            OneDrive isn't set up yet — see <code>ONEDRIVE_SETUP.md</code> in the project folder.
          </p>
        ) : !account ? (
          <>
            <button className="btn" onClick={handleConnect}>Connect to OneDrive</button>
            {connectError && <div className="login-error">{connectError}</div>}
          </>
        ) : done ? (
          <p style={{ fontSize: 13.5 }}>Saved to your OneDrive.</p>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: '#52544B' }}>
              Connected as {account.username}. <button onClick={handleDisconnect}
                style={{ background: 'none', border: 'none', color: '#A8432E', cursor: 'pointer', padding: 0, fontSize: 12.5 }}>
                Disconnect
              </button>
            </p>
            <button className="btn" onClick={handleSave} disabled={working}>
              {working ? 'Saving…' : 'Save this file'}
            </button>
            {error && <div className="login-error">{error}</div>}
          </>
        )}

        <div className="modal-actions">
          <div />
          <button className="btn btn-outline" onClick={onClose} disabled={working}>
            {done ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  )
}
