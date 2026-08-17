-- Migration: adds an approximate quality rating (low / medium / high — print
-- quality) for image items, set automatically from resolution on upload and
-- editable by hand. Existing items are backfilled separately from within the
-- app (Sidebar → "Generate thumbnails" also fills this in, since it already
-- downloads each image once).
-- Run this once in the Supabase SQL editor.

alter table items add column if not exists image_quality text
  check (image_quality in ('low', 'medium', 'high'));
