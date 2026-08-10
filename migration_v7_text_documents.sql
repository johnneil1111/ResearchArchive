-- Migration: adds support for Word documents as editable text items,
-- linked to images, with a regenerate-as-Word-doc export.
-- Run this once in the Supabase SQL editor.

alter table items add column if not exists body_text text;
alter table items add column if not exists linked_image_ids uuid[] not null default '{}';

-- Extend full-text search to include document body text.
create or replace function items_search_vector_update()
returns trigger as $$
begin
  new.search_vector :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.subject, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.location, '')), 'B') ||
    setweight(to_tsvector('english', array_to_string(new.tags, ' ')), 'B') ||
    setweight(to_tsvector('english', coalesce(new.notes, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.ocr_text, '')), 'C') ||
    setweight(to_tsvector('english', coalesce(new.body_text, '')), 'C');
  return new;
end;
$$ language plpgsql;

-- Backfill search_vector for rows that already existed (the trigger only
-- fires on new inserts/updates from here on).
update items set search_vector =
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(subject, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(location, '')), 'B') ||
  setweight(to_tsvector('english', array_to_string(tags, ' ')), 'B') ||
  setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
  setweight(to_tsvector('english', coalesce(ocr_text, '')), 'C') ||
  setweight(to_tsvector('english', coalesce(body_text, '')), 'C');
