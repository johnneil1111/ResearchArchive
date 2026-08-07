# Research Archive

A private, Padlet-style tool for organising press cuttings, photographs, and
documents into Projects and Folders, with drag-and-drop filing and linked
original/cropped/modified versions.

## 1. Supabase setup

1. Open your Supabase project → **SQL Editor** → paste the contents of
   `supabase/schema.sql` → **Run**.
   This creates the `projects`, `folders`, `items` tables, row-level
   security policies, and a private `archive-items` storage bucket.
   (If you already ran an earlier version of `schema.sql`, instead run
   `supabase/migration_v2_search_ocr_hash.sql` — it just adds the new
   OCR/hash/search columns without touching your existing data.)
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
