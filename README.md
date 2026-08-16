# Research Archive

A private, single-user archive for organising research material — press
cuttings, photos, and documents — into projects and folders, with search,
OCR, version tracking (original/cropped/modified), a timeline view, and
export to Word or OneDrive. Built as a Vite + React PWA backed by Supabase.

## Prerequisites

- Node.js 18+ and npm
- A [Supabase](https://supabase.com) project (free tier is fine)

## 1. Install dependencies

```
npm install
```

## 2. Set up Supabase

In your Supabase project's **SQL Editor**, run `supabase/schema.sql` once.
It creates the `projects`, `folders`, and `items` tables, full-text search,
row-level security (everything is scoped to the signed-in owner), and the
`archive-items` storage bucket used for uploaded files.

(The `supabase/migration_v*.sql` files and `apply_all_updates.sql` are
historical incremental updates for archives that were already running an
older copy of `schema.sql` — a brand-new project doesn't need them, since
`schema.sql` already includes everything. `apply_all_updates.sql` exists
for bringing an existing project up to date without a full reset; it's
safe to re-run.)

You'll also need at least one user to sign in as — create one under
**Authentication → Users**, or enable whichever sign-in method you prefer
and register through the app's own login screen (`src/components/Login.jsx`).

## 3. Configure environment variables

```
cp .env.example .env
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from your
Supabase project's **Settings → API** page.

`VITE_MSAL_CLIENT_ID` is optional and only needed for the OneDrive export
features — see [`ONEDRIVE_SETUP.md`](./ONEDRIVE_SETUP.md). Everything else
works without it.

## 4. Run it

```
npm run dev
```

Opens at `http://localhost:5173`.

```
npm run build      # production build, output in dist/
npm run preview    # serve the production build locally
```

## Notes on scale

The app is built for a bounded personal archive, not unlimited scale: the
sidebar caps out at 20 projects, and each project is treated as holding up
to 5,000 items (shown in the sidebar as "N / 5000"). Item and folder
fetches are paged past Supabase's default 1,000-row API limit, so archives
within that range load correctly either way.

## Project structure

```
src/
  App.jsx              top-level state: auth, projects/folders/items, all modals
  components/          one file per modal/view (see names)
  lib/
    supabase.js         Supabase client + signed URL helper
    fileTools.js         hashing, EXIF, OCR (tesseract.js), thumbnails
    imageEditing.js      crop/adjust/sharpen canvas helpers (ImageEditor)
    docxExport.js        Word document generation/regeneration (docx, mammoth)
    printExport.js       printable handlist
    shareLinks.js        public read-only share links
    shareFile.js          Web Share API / download fallback
    offlineCache.js      localStorage cache used when offline
    msal.js / graphExport.js   OneDrive sign-in and upload via MS Graph
supabase/
  schema.sql            full current schema — run this for a new project
  migration_v*.sql      historical incremental migrations
  apply_all_updates.sql  catch-up script for an existing project
```

## Sharing items without an account

A share link (created via **Share…** on an item or selection) looks like
`https://yourapp/?share=TOKEN`. `src/main.jsx` detects the `share` query
param and renders the read-only `SharedView` component instead of the
normal authenticated app, so recipients don't need a login.
