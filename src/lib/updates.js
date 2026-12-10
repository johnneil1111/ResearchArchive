import { registerSW } from 'virtual:pwa-register'

// Keeps every device on the latest version of the app. A phone or iPad
// home-screen app can otherwise carry on running an old copy for days.
// We look for a new version when the app opens, every hour, and each time
// it comes back to the foreground; when one is found it is installed and
// the page reloads — but only when there are no unsaved changes waiting.
export function keepAppUpdated(hasPendingChanges) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      const tryReload = () => {
        if (hasPendingChanges()) { setTimeout(tryReload, 5000); return }
        updateSW(true)
      }
      tryReload()
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => { if (navigator.onLine) registration.update().catch(() => {}) }
      setInterval(check, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
    },
  })
}
