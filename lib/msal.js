import { PublicClientApplication } from '@azure/msal-browser'

// Built lazily (not at module load) so that deploying without the OneDrive
// Azure setup done yet never breaks the rest of the app — the whole app
// used to import this file at startup, and constructing MSAL eagerly with
// a missing client ID risked crashing the entire page on load, the same
// way an invalid Supabase URL once did. Now it only matters if/when
// someone actually clicks "Connect to OneDrive".

export const GRAPH_SCOPES = ['Files.ReadWrite', 'offline_access', 'User.Read']

let msalInstance = null
let initPromise = null

function configured() {
  return Boolean(import.meta.env.VITE_MSAL_CLIENT_ID)
}

async function ready() {
  if (!configured()) {
    throw new Error('OneDrive export isn\'t set up yet — see ONEDRIVE_SETUP.md to add VITE_MSAL_CLIENT_ID.')
  }
  if (!msalInstance) {
    msalInstance = new PublicClientApplication({
      auth: {
        clientId: import.meta.env.VITE_MSAL_CLIENT_ID,
        authority: 'https://login.microsoftonline.com/common',
        redirectUri: window.location.origin,
      },
      cache: { cacheLocation: 'localStorage' },
    })
  }
  if (!initPromise) initPromise = msalInstance.initialize()
  await initPromise
  return msalInstance
}

export function isOneDriveConfigured() {
  return configured()
}

export function getActiveAccount() {
  if (!msalInstance) return null
  const accounts = msalInstance.getAllAccounts()
  return accounts[0] || null
}

export async function signInToOneDrive() {
  const instance = await ready()
  const result = await instance.loginPopup({ scopes: GRAPH_SCOPES })
  return result.account
}

export async function signOutOfOneDrive() {
  const instance = await ready()
  const account = getActiveAccount()
  if (account) await instance.logoutPopup({ account })
}

export async function getGraphToken() {
  const instance = await ready()
  const account = getActiveAccount()
  if (!account) throw new Error('Not signed in to OneDrive')
  try {
    const result = await instance.acquireTokenSilent({ scopes: GRAPH_SCOPES, account })
    return result.accessToken
  } catch {
    const result = await instance.acquireTokenPopup({ scopes: GRAPH_SCOPES, account })
    return result.accessToken
  }
}
