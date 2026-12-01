# Research Archive — version 2 (OneDrive)

A private, Padlet-style tool for organising press cuttings, photographs,
documents and biographies into Projects and Folders, with drag-and-drop
filing and linked original/cropped/modified versions.

**What changed in version 2:** Supabase and Netlify are no longer needed.

- **Your data lives in your own OneDrive**, in a folder called
  `Research Archive Data`: one file, `archive.json`, holds all the records
  (projects, folders, items, biographies), and a `files` folder holds the
  photos and documents.
- **The app is hosted free on GitHub Pages**, from the `ResearchArchive`
  repository you already have. GitHub only serves the app itself — none of
  your archive is stored there.
- **You sign in with your Microsoft account**, on both PC and iPad, and both
  always see the same archive.

---

## Moving over — do these once, in order

Allow about an hour, plus the time the file copy takes. Keep the old
Netlify site and Supabase project until step 5.

### 1. Set up Microsoft sign-in (Azure app registration)

This gives the app permission to read and write the `Research Archive Data`
folder in your OneDrive. **If you already did this for "Export to OneDrive"
in the old version, reuse that registration** — skip to 1b.

**1a. Register the app**
1. Go to **portal.azure.com** and sign in with the **personal Microsoft
   account whose OneDrive you want the archive in**.
2. Search for **App registrations** → **+ New registration**.
3. Name: `Research Archive`.
4. Supported account types: *"Accounts in any organizational directory and
   personal Microsoft accounts"*.
5. Redirect URI: platform **Single-page application (SPA)**, address
   `http://localhost:5173/`
6. **Register**. On the Overview page, copy the **Application (client) ID**
   (looks like `a1b2c3d4-…`) — you'll need it below.

**1b. Add the website's address**
1. On the app registration, open **Authentication**.
2. Under **Single-page application**, click **Add URI** and add
   `https://johnneil1111.github.io/ResearchArchive/`
   — exactly as shown, capital R and A, **including the final `/`**.
3. **Save**.

**1c. Check the permissions**
**API permissions** should list Microsoft Graph **Files.ReadWrite**,
**offline_access** and **User.Read** (delegated). If any are missing:
**+ Add a permission → Microsoft Graph → Delegated permissions**, tick them,
**Add permissions**.

### 2. Put the new version on GitHub

1. On your `ResearchArchive` repository, delete the old files (or simply
   upload over them): **Add file → Upload files**, drag in everything from
   this `archive-app` folder **except** `node_modules` and `.env`, and
   **Commit changes**. Afterwards, delete `netlify.toml` and the
   `supabase` folder from the repository if they're still there
   (open the file → **…** → **Delete file**).
2. Add the publishing instructions. The web uploader can skip folders whose
   names start with a dot, so create this one by hand: **Add file → Create
   new file**, type the name `.github/workflows/deploy.yml` (the slashes
   create the folders), paste in the whole contents of the
   `.github/workflows/deploy.yml` file from this zip, and **Commit changes**.
3. **Settings → Pages**: under *Build and deployment*, set **Source** to
   **GitHub Actions**.
   - GitHub Pages is free for **public** repositories. If yours is private,
     GitHub will say Pages needs a paid plan: either make the repository
     public (**Settings → General → Danger Zone → Change visibility**) — safe,
     since the code contains no passwords or data — or ask me about an
     alternative host.
4. *Optional but convenient:* **Settings → Secrets and variables → Actions →
   Variables tab → New repository variable**, name `VITE_MSAL_CLIENT_ID`,
   value = the client ID from step 1a. Then neither device asks for it. (If
   you skip this, the sign-in screen asks for it once on each device.)
5. Open the **Actions** tab. A "Deploy to GitHub Pages" run should be going
   (if not, click it → **Run workflow**). When it shows a green tick, your
   app is at `https://johnneil1111.github.io/ResearchArchive/`.

### 3. Copy your archive from Supabase (on the PC)

1. **Check the Supabase project is awake.** Free Supabase projects are
   paused after a period without use. Sign in at **supabase.com**; if the
   project says *Paused*, click **Restore** and wait for it to come up.
2. Open the new app address on the PC and **Sign in with Microsoft**
   (approve the permissions the first time).
3. The archive will be empty: click **Import from Supabase**. Enter the
   Supabase URL and anon key (both in your old `.env` file — the lines
   starting `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` — or in Supabase
   under **Project Settings → API**), plus the email and password you used
   to sign in to the old app. Click **Start import**.
4. Leave the tab open until it says **Done**. It copies every photo and
   document, so with ~1,600 files expect it to take a while. If it stops,
   or reports failed files, just click **Start import** again — files
   already copied are skipped.
5. Check a few projects, photos and biographies look right.

### 4. Set up the iPad

1. Open the app address in **Safari**, tap **Sign in with Microsoft**.
2. To make it feel like an app: **Share → Add to Home Screen**.

### 5. Retire the old services (when you're happy — no rush)

Once you've used the new version for a couple of weeks:
- **Netlify:** Site configuration → **Delete this site**.
- **Supabase:** Project Settings → General → **Delete project**.

---

## Day to day

- **Saving** is automatic. A small "Saved to OneDrive" note sits at the top
  right; if you're offline or a save fails, a yellow bar says so, and your
  changes are kept on the device and saved once the connection is back.
- **Using both devices:** when you switch back to the app it checks
  OneDrive for changes made on the other device and updates. If both
  devices changed things at the same time, both sets of changes are kept.
- **Offline:** the app opens and shows your records from the last time it
  was used on that device. Photos need a connection.
- **Microsoft sign-in** usually lasts for weeks. After a long gap the app
  may send you through Microsoft sign-in again — nothing is lost.

## Backups and undo

- **OneDrive keeps version history of `archive.json`.** To roll the whole
  archive back to an earlier state: in OneDrive on the web, open
  `Research Archive Data`, right-click `archive.json` → **Version history**
  → **Restore** the version you want, then reload the app.
- **Deleted items' files go to the OneDrive recycle bin**, where they can be
  restored for around 30 days.
- **Export to OneDrive** (sidebar) still works as before: it makes a tidy,
  human-readable copy — one folder per project and folder, original file
  names, and a `metadata.csv` per project — in a separate `Research Archive`
  folder. Worth running occasionally as an extra backup.

## What's different from version 1

- **Sign-in** is your Microsoft account instead of an email and password.
- **Sharing** now makes a view-only OneDrive link for each item's file and
  gives you the details as text to paste into an email. The old "shared
  page" links no longer work once Supabase is deleted.
- **Search** works the same way from the sidebar (items and people), now
  done within the app rather than by a database.
- Everything else — projects, folders, drag and drop, version links,
  biographies, OCR, Word documents, timeline, stats, subject index, print
  and figure lists — works as before.

## Running it on the PC without GitHub (optional)

In a Command Prompt in this folder: `npm install`, then `npm run dev`, and
open `http://localhost:5173/`. It uses the same OneDrive archive. To skip
typing the client ID, create a `.env` file containing
`VITE_MSAL_CLIENT_ID=<your client id>`.

## Where things are in the code

- `src/lib/onedrive.js` — reading and writing OneDrive
- `src/lib/store.js` — the in-memory archive, saving, merging changes from
  the other device, and the on-device copy
- `src/lib/db.js` — a stand-in for the old Supabase calls, so the screens
  didn't need rewriting
- `src/lib/msal.js` — Microsoft sign-in
- `src/components/ImportModal.jsx` — the one-off Supabase import
