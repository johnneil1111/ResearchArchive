# OneDrive export setup

The "Export to OneDrive" (sidebar) and "Save to OneDrive" (single item, in
the item modal) features push files from the archive into the signed-in
user's own OneDrive, using Microsoft's identity library (`@azure/msal-browser`,
see `src/lib/msal.js`) and the Graph API (`src/lib/graphExport.js`). Until
it's configured, those buttons show an explanatory message instead of
breaking the rest of the app — everything else in the archive works fine
without this.

## 1. Register an app in Azure

1. Go to [entra.microsoft.com](https://entra.microsoft.com) → **Identity →
   Applications → App registrations → New registration**.
2. Name it anything (e.g. "Research Archive").
3. Under **Supported account types**, choose the option that matches who'll
   use this — "Accounts in any organizational directory and personal
   Microsoft accounts" is the broadest, and matches the `common` authority
   already hard-coded in `src/lib/msal.js`.
4. Under **Redirect URI**, choose platform **Single-page application
   (SPA)** and add:
   - `http://localhost:5173` (Vite's default dev port)
   - your production URL, once you have one (e.g.
     `https://yourapp.netlify.app`)
5. Register, then copy the **Application (client) ID** from the app's
   overview page — that's `VITE_MSAL_CLIENT_ID`.

## 2. API permissions

Under **API permissions → Add a permission → Microsoft Graph → Delegated
permissions**, add:

- `Files.ReadWrite`
- `offline_access`
- `User.Read`

These match `GRAPH_SCOPES` in `src/lib/msal.js` — if you ever change the
scopes in code, update the permissions here to match. No admin consent
should be required for these three; they're standard user-delegated scopes.

## 3. Configure the app

Add the client ID to `.env` (see `.env.example`):

```
VITE_MSAL_CLIENT_ID=00000000-0000-0000-0000-000000000000
```

Restart the dev server (`npm run dev`) after adding it — Vite only reads
`.env` at startup.

## 4. Try it

Open an item → **Save to OneDrive** (or the sidebar's **Export to
OneDrive** for a whole project) → **Connect to OneDrive**. A Microsoft
popup should ask you to sign in and consent to the three scopes above,
then the export options become available.

If the popup is blocked, allow popups for the app's origin — `loginPopup`/
`acquireTokenPopup` (in `src/lib/msal.js`) both depend on it.
