# Research Archive

A private, Padlet-style tool for organising press cuttings, photographs, and
documents into Projects and Folders, with drag-and-drop filing and linked
original/cropped/modified versions.

## Updating your existing app (do this)

You already have this running — this section is everything needed to bring
it up to date with today's changes. Six steps, in order.

**1. Update the database**
In Supabase: **SQL Editor** → open `supabase/apply_all_updates.sql` from
this zip, copy its entire contents, paste into the SQL editor, click **Run**.
It's safe to run even things it contains were already applied — every
statement checks first, so nothing gets duplicated or breaks.

**2. Replace your project files**
Open your existing `archive-app` folder. Copy your `.env` file somewhere
safe for a moment (e.g. your desktop) — everything else in that folder can
be deleted and replaced with the contents of this zip. Then put your `.env`
back in.

**3. Reinstall**
Command Prompt, in that folder:
```
npm install
```

**4. Test locally**
```
npm run dev
```
Open `http://localhost:5173`, sign in, click around — try the filter bar,
drag a card, select a few items and try a bulk action.

**5. Push to GitHub**
On your `research-archive` repo: **Add file → Upload files**, drag in
everything from `archive-app` **except** `node_modules` and `.env`, scroll
down, **Commit changes**. This overwrites the old files with today's.

**6. Let Netlify redeploy**
Netlify picks up the GitHub commit automatically within a minute or so.
Check **Deploys** until it shows "Published", then open your `*.netlify.app`
site and hard-refresh (`Ctrl+Shift+R`).

That's it — no other steps needed. **OneDrive export is optional** and can
be set up any time later (see `ONEDRIVE_SETUP.md`) — everything else works
fully without it, nothing will break if you skip it for now.

---

## Fresh install (only if starting from scratch)

## 1. Supabase setup

1. Open your Supabase project → **SQL Editor** → paste the contents of
   `supabase/schema.sql` → **Run**.
   This creates the `projects`, `folders`, `items`, and `saved_views`
   tables, row-level security policies, and a private `archive-items`
   storage bucket — everything, already up to date.
2. Go to **Authentication → Users → Add user** and create yourself an
   account (email + password). This is the single account the app logs
   in with — there's no public sign-up screen.
3. Go to **Project Settings → API** and copy:
   - **Project URL**
   - **anon public** key

## 2. Local setup

```bash
npm install
cp .env.example .env
# edit .env and paste in your Project URL and anon key
npm run dev
```

## 3. Deploy to Netlify

1. Push this folder to a GitHub repo.
2. In Netlify: **Add new site → Import an existing project**, pick the repo.
   Build command `npm run build`, publish directory `dist` (already set in
   `netlify.toml`).
3. In **Site settings → Environment variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy. Log in with the Supabase user you created in step 1.2.

## How it's organised

- **Projects** (up to 20) — top-level collections, with a description,
  date range, and free-text notes.
- **Folders** — live inside a Project. Also carry a name/description.
- **Items** — the press cuttings, photos, and documents themselves.
  Each has: subject, location, a precise date *or* an estimated year,
  a version type (`original` / `cropped` / `modified`), and an optional
  link to the source item it was cropped or modified from. Click any
  item to edit its metadata or see its full version chain.

Drag any card in the board onto a folder chip at the top to refile it.
Use **+ Add items** to upload one file or select many at once — each
becomes a new item titled from its filename, ready to describe.

## The five added features

- **EXIF auto-fill** — on photo upload, capture date and GPS coordinates
  (if present in the file) are read automatically and pre-fill the
  item's precise date and location. Nothing is written back to the file.
- **OCR on cuttings** — tick "Run OCR" in the upload dialog and each
  image's text is extracted in the browser (via Tesseract) and stored
  as searchable `ocr_text`, shown read-only on the item. Off by default
  since it adds a few seconds per image — best for batches of cuttings
  rather than ordinary photos.
- **Duplicate detection** — every upload is hashed (SHA-256) client-side
  before it touches storage. If a file's contents exactly match an item
  already in your archive, it's flagged and unchecked by default in the
  upload list, with the name of the existing item it matches.
- **Full-text search** — the search box in the sidebar searches title,
  subject, location, tags, notes, and OCR text together, across every
  project, ranked by relevance (Postgres full-text search). Click a
  result to jump straight to that item.
- **Side-by-side version diff** — in an item's version chain, click
  **Compare** next to a linked original/cropped/modified version to see
  both images side by side with a field-by-field difference table
  (differing fields highlighted).

## Capacity

The schema comfortably holds 5,000+ items — the practical limits are
your Supabase plan's storage quota (file uploads) and database row
count, both well above what 5,000 archive items need on the free tier
for text/metadata, though large image libraries may need the paid
storage tier.

## Notes on OCR performance

OCR runs entirely in the browser and downloads its language model from
a CDN the first time it's used in a session, so it needs an internet
connection and will be slower on the first image of a batch. For large
bulk uploads of cuttings, expect roughly 2–5 seconds per image.

## Backup and OneDrive export

See `ONEDRIVE_SETUP.md` for the one-time Azure setup. Once connected,
**Export to OneDrive** in the sidebar copies every item's file and
metadata into a "Research Archive" folder in your OneDrive, organised
by Project and Folder, with a `metadata.csv` per project. It's
incremental — re-running it only uploads what's new or changed — so
it's safe to run regularly as your actual backup.

## Filtering, sorting, and saved views

Above the board, filter by version type, file type, tag, a date range,
and whether an item is linked to a source version — combine as many as
you like. Sort manually (drag to arrange, the default) or by title,
subject, date, or date added.

**Save view…** stores the current combination — filters, sort, and
which folder you're in — under a name, scoped to that Project, the
same way SharePoint list views work. Pick it again later from the
dropdown at the left of the filter bar. **Delete view** removes it.
Manual drag-reordering is disabled while a non-manual sort is active,
since the two would conflict — switch back to "Manual order" to
rearrange cards by hand again.

## Bulk edit, stats, printing, and touch dragging

**Select items** (in a project's header) turns on checkboxes on each
card. With one or more selected, a bar appears letting you set version
type, add a tag, move to a folder, or move to a different project —
all in one action — or delete the selection. **Exit select** turns it
off again.

**Archive stats** (sidebar) shows counts by project, by decade, by
version type, and by file type across your whole archive — useful for
spotting gaps.

**Print / export list** (in the filter bar) opens your browser's print
dialog with the currently filtered/sorted items as a clean table —
choose "Save as PDF" there for a shareable handlist, or print it
directly. It reflects whatever filters and sort are active, so a saved
view doubles as a reusable report definition.

**Dragging on touch devices** (iPad etc.) now uses a small grip handle
in the corner of each card rather than the whole card — press and
briefly hold the handle to drag. The rest of the card scrolls and taps
normally, so it won't fight with normal page scrolling the way
whole-card dragging could on a touchscreen.
