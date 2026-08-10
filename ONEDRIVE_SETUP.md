# Setting up OneDrive export

The app pushes files and metadata straight to your OneDrive, which means it
needs Microsoft's permission to act on your behalf. That permission comes
from registering the app once in Azure — a five-minute, one-time setup.

## 1. Register the app

1. Go to **portal.azure.com** and sign in with the Microsoft account you
   want the archive to export to (personal OneDrive account, or your work
   M365 account — either works).
2. Search for **"App registrations"** in the top search bar → click it.
3. Click **+ New registration**.
4. **Name**: `Research Archive` (or anything you'll recognise).
5. **Supported account types**: choose *"Accounts in any organizational
   directory and personal Microsoft accounts"* — this lets it work with
   either a personal or a work OneDrive.
6. **Redirect URI**: set the platform dropdown to **Single-page
   application (SPA)**. If you'll only ever run this locally, add
   `http://localhost:5173` here now (you can skip step 2 below). If you
   also deploy it somewhere (e.g. Netlify), use that site's address
   instead, e.g. `https://your-site-name.netlify.app`
7. Click **Register**.

## 2. Add a second redirect URI for local testing (only needed if you also deploy this somewhere)

1. On the app's page, go to **Authentication** in the left menu.
2. Under the SPA platform you just added, click **Add URI** and add:
   `http://localhost:5173`
3. Save.

## 3. Grant the permissions it needs

1. Go to **API permissions** in the left menu.
2. Click **+ Add a permission → Microsoft Graph → Delegated permissions**.
3. Search for and tick: **Files.ReadWrite**, **offline_access**,
   **User.Read** → click **Add permissions**.
4. If you're using a personal Microsoft account, that's it — no further
   consent step needed; you'll approve access the first time you connect
   from the app. If you're using a work/M365 account and see "admin
   consent required" next to any permission, you may need your IT admin
   to click **Grant admin consent** here — worth checking with them if
   the in-app connect step fails with a permissions error.

## 4. Copy your Client ID

1. Go back to **Overview** in the left menu.
2. Copy the **Application (client) ID** — a GUID like
   `a1b2c3d4-...`.

## 5. Add it to the app

- **Locally**: add a line to your `.env` file:
  `VITE_MSAL_CLIENT_ID=<the-guid-you-copied>`
- **Netlify**: Site configuration → Environment variables → add
  `VITE_MSAL_CLIENT_ID` with the same value → then Deploys → Trigger
  deploy → Deploy site (env vars only take effect on the next build).

## Using it

In the app, click **Export to OneDrive** in the sidebar, then **Connect
to OneDrive** — a Microsoft sign-in popup appears once. After that,
choose "All projects" or a single project, and click **Start export**.

It creates a **Research Archive** folder in your OneDrive root, with one
subfolder per Project, one per Folder inside that, your files alongside
them, and a `metadata.csv` per project listing every item's subject,
location, date, version type, linked source, tags, and notes — open that
straight in Excel.

Running the export again later only uploads files that are new or have
changed since the last run, so it's safe to use as a regular backup
routine rather than a one-off.
