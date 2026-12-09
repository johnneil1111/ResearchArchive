// Stops the app being closed by accident (a stray back-swipe, the back
// button, or closing the tab). Pages the app itself sends you to — such as
// the Microsoft sign-in page — call allowLeave() first so they aren't blocked.
let leaving = false

export function allowLeave() { leaving = true }

/**
 * Installs the guard. closeTopWindow() should close whatever window is open
 * on top (an edit window, the photo viewer, the phone menu) and return true,
 * or return false if nothing was open. Returns a function that removes the guard.
 */
export function installLeaveGuard(closeTopWindow) {
  const mark = { researchArchiveGuard: true }
  history.pushState(mark, '')

  function onPopState() {
    // The back gesture first closes any open window, as it would in a native app.
    if (closeTopWindow()) { history.pushState(mark, ''); return }
    if (window.confirm('Leave the Research Archive?')) {
      leaving = true
      history.back()
      return
    }
    history.pushState(mark, '')
  }
  function onBeforeUnload(e) {
    if (leaving) return
    e.preventDefault()
    e.returnValue = '' // the browser shows its own "Leave site?" message
  }
  window.addEventListener('popstate', onPopState)
  window.addEventListener('beforeunload', onBeforeUnload)
  return () => {
    window.removeEventListener('popstate', onPopState)
    window.removeEventListener('beforeunload', onBeforeUnload)
  }
}
