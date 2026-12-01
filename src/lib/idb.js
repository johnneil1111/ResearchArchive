// Tiny IndexedDB key-value wrapper. Used to keep a local copy of the
// archive (for fast start-up and offline reading) and any edits not yet
// saved to OneDrive. IndexedDB rather than localStorage because the archive
// can be several MB, beyond localStorage's quota on some browsers.

const DB_NAME = 'research-archive'
const STORE = 'kv'

let dbPromise = null

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbPromise
}

async function run(mode, fn) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const req = fn(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(req?.result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export async function idbGet(key) {
  try { return await run('readonly', s => s.get(key)) } catch { return undefined }
}

export async function idbSet(key, value) {
  try { await run('readwrite', s => s.put(value, key)) } catch { /* storage unavailable — carry on without the cache */ }
}

export async function idbDelete(key) {
  try { await run('readwrite', s => s.delete(key)) } catch { /* ignore */ }
}
