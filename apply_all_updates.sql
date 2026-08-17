-- =============================================================
-- ONE-TIME UPDATE SCRIPT — run this once in the Supabase SQL editor.
-- Combines every update made today. Safe to run even if some of
-- these were already applied — every statement checks first.
-- Skip this entirely only if you are setting up a brand-new
-- Supabase project — in that case run schema.sql instead, which
-- already includes everything below.
-- =============================================================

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

-- ---- from migration_v3_onedrive.sql ----
alter table items add column if not exists original_filename text;
alter table items add column if not exists onedrive_synced_at timestamptz;
alter table items add column if not exists onedrive_synced_hash text;

-- ---- from migration_v4_sort_order.sql ----

alter table items add column if not exists sort_order integer;

-- ---- from migration_v5_saved_views.sql ----

create table if not exists saved_views (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  project_id  uuid not null references projects(id) on delete cascade,
  name        text not null,
  filters     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists saved_views_project_idx on saved_views(project_id);

alter table saved_views enable row level security;

drop policy if exists "owner full access - saved_views" on saved_views;
create policy "owner full access - saved_views" on saved_views
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---- from migration_v6_enhancements.sql ----
-- read-only links (item/folder sharing without requiring the viewer to
-- have an account).
-- Run this once in the Supabase SQL editor.

-- ---- near-duplicate detection ----
alter table items add column if not exists phash text; -- 64-bit average-hash, as a string of 0/1

-- ---- shareable links ----
create table if not exists share_links (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  token       text not null unique,
  title       text not null,
  payload     jsonb not null,       -- pre-generated item metadata + signed file URLs
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists share_links_token_idx on share_links(token);

alter table share_links enable row level security;

-- Only the owner can manage (create/list/delete) their own share links directly.
-- Anonymous visitors never query this table directly — they go through the
-- get_share_link() function below, which only ever returns the one matching,
-- non-expired row for the exact token they provide. This keeps the table
-- itself un-enumerable (no policy grants anon a broad SELECT).
drop policy if exists "owner full access - share_links" on share_links;
create policy "owner full access - share_links" on share_links
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create or replace function get_share_link(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  select jsonb_build_object('title', title, 'payload', payload, 'expires_at', expires_at)
  into result
  from share_links
  where token = p_token and expires_at > now();
  return result; -- null if not found or expired
end;
$$;

revoke all on function get_share_link(text) from public;
grant execute on function get_share_link(text) to anon, authenticated;

-- ---- from migration_v7_text_documents.sql ----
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

-- ---- from migration_v8_image_quality.sql ----
alter table items add column if not exists image_quality text
  check (image_quality in ('low', 'medium', 'high'));
