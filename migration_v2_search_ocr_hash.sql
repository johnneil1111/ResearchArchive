-- NOTE: for a routine update, use apply_all_updates.sql instead (it includes
-- this file plus every other pending update, in the right order).
-- This individual file is kept only for reference.

-- Migration: adds OCR text, duplicate-detection hash, and full-text search
-- to an archive that already has the original schema.sql applied.
-- Run this once in the Supabase SQL editor.
--
-- Note: search_vector is a plain column kept in sync by a trigger, not a
-- generated column — to_tsvector('english', ...) is only STABLE, not
-- IMMUTABLE, so Postgres won't allow it as a generation expression.

alter table items add column if not exists ocr_text text;
alter table items add column if not exists file_hash text;
alter table items add column if not exists search_vector tsvector;

create or replace function items_search_vector_update()
returns trigger as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.subject, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.location, '')), 'B') ||
    setweight(to_tsvector('english', array_to_string(new.tags, ' ')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.notes, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.ocr_text, '')), 'C');
  return new;
end;
$$ language plpgsql;

drop trigger if exists items_search_vector_trigger on items;
create trigger items_search_vector_trigger
  before insert or update on items
  for each row execute function items_search_vector_update();

create index if not exists items_hash_idx   on items(owner_id, file_hash);
create index if not exists items_search_idx on items using gin(search_vector);

-- Backfill search_vector for any rows that already existed before this
-- migration (the trigger only fires on new inserts/updates from here on).
update items set search_vector =
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(subject, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(location, '')), 'B') ||
  setweight(to_tsvector('english', array_to_string(tags, ' ')), 'B') ||
  setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
  setweight(to_tsvector('english', coalesce(ocr_text, '')), 'C');
