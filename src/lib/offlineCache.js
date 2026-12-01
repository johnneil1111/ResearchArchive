// No longer used for storage: the whole archive is now kept on this device
// by store.js (in IndexedDB), which also covers working offline. These stay
// as harmless no-ops so existing callers don't need changing.

export function cacheGet() {
  return null
}

export function cacheSet() {}
