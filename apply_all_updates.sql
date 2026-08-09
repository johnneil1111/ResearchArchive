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
