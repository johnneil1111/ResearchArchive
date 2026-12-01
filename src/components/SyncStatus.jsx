import { useEffect, useState } from 'react'
import { subscribe, getStatus, flush } from '../lib/store'

// A small line at the top of the page saying whether your latest changes
// have reached OneDrive. Stays out of the way when everything is saved.
export default function SyncStatus() {
  const [status, setStatus] = useState(getStatus())

  useEffect(() => subscribe((kind, s) => { if (kind === 'status') setStatus({ ...s }) }), [])

  if (status.state === 'saved' || status.state === 'idle') {
    return <div className="sync-status sync-ok" title="All changes saved to OneDrive">Saved to OneDrive</div>
  }
  if (status.state === 'saving') {
    return <div className="sync-status">Saving…</div>
  }
  return (
    <div className={`sync-status sync-warn`}>
      {status.message || 'Not saved yet.'}
      {status.state === 'error' && (
        <button className="btn btn-outline" style={{ marginLeft: 10, padding: '2px 8px', fontSize: 11 }} onClick={() => flush()}>
          Try again now
        </button>
      )}
    </div>
  )
}
