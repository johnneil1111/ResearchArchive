import { allowLeave } from './leaveGuard'
import { PublicClientApplication } from '@azure/msal-browser'

// Microsoft sign-in. This is now the app's only login: your archive lives
// in your own OneDrive, so signing in with that Microsoft account is what
// unlocks it.
//
// The Azure "Application (client) ID" can be baked in at build time
// (VITE_MSAL_CLIENT_ID) or typed into the sign-in screen once per device,
// where it's remembered in this browser. That way the hosted site needs no
// build settings at all.
//
// Redirect sign-in (not popups) is used throughout, because popups are
// unreliable on iPad — especially when the app is added to the home screen.

export const GRAPH_SCOPES = ['Files.ReadWrite', 'offline_access', 'User.Read']
const CLIENT_ID_KEY = 'research-archive:msal-client-id'

let msalInstance = null
let initPromise = null

export function getClientId() {
  return import.meta.env.VITE_MSAL_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || ''
}

export function setClientId(id) {
  localStorage.setItem(CLIENT_ID_KEY, id.trim())
  msalInstance = null
  initPromise = null
}

export function isClientIdBuiltIn() {
  return Boolean(import.meta.env.VITE_MSAL_CLIENT_ID)
}

export function isOneDriveConfigured() {
  return Boolean(getClientId())
}

/** The address Microsoft sends you back to after signing in — this page's folder. */
export function redirectUri() {
  const url = new URL('.', window.location.href)
  url.search = ''
  url.hash = ''
  return url.href
}

async function ready() {
  const clientId = getClientId()
  if (!clientId) throw new Error('No Microsoft client ID set yet.')
  if (!msalInstance) {
    msalInstance = new PublicClientApplication({
      auth: {
        clientId,
        authority: 'https://login.microsoftonline.com/common',
        redirectUri: redirectUri(),
        navigateToLoginRequestUrl: false,
      },
      cache: { cacheLocation: 'localStorage' },
    })
    initPromise = msalInstance.initialize().then(() => msalInstance.handleRedirectPromise())
  }
  await initPromise
  return msalInstance
}

/** Finishes any sign-in redirect and returns the signed-in account, or null. */
export async function initAuth() {
  if (!isOneDriveConfigured()) return null
  const instance = await ready()
  return getActiveAccount(instance)
}

export function getActiveAccount(instance = msalInstance) {
  if (!instance) return null
  return instance.getActiveAccount() || instance.getAllAccounts()[0] || null
}

export async function signIn() {
  const instance = await ready()
  allowLeave()
  await instance.loginRedirect({ scopes: GRAPH_SCOPES, prompt: 'select_account' })
}

export async function signOut() {
  const instance = await ready()
  const account = getActiveAccount(instance)
  allowLeave()
  await instance.logoutRedirect({ account, postLogoutRedirectUri: redirectUri() })
}

export async function getGraphToken() {
  const instance = await ready()
  const account = getActiveAccount(instance)
  if (!account) throw new Error('Not signed in to Microsoft')
  try {
    const result = await instance.acquireTokenSilent({ scopes: GRAPH_SCOPES, account })
    return result.accessToken
  } catch {
    // Session expired (e.g. after a long gap between uses) — sign in again.
    // Any unsaved edits are kept on this device and saved after the redirect.
    allowLeave()
    await instance.acquireTokenRedirect({ scopes: GRAPH_SCOPES, account })
    throw new Error('Signing in again…')
  }
}

// Kept for the "Export to OneDrive" window, which used to have its own
// separate connect step. You're always connected now.
export async function signInToOneDrive() { return getActiveAccount() }
export async function signOutOfOneDrive() { return signOut() }
