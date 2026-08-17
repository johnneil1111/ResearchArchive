-- Research Archive schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- PROJECTS  (up to 50)
-- ---------------------------------------------------------------------------
create table if not exists projects (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  name         text not null,
  description  text,
  date_start   date,
  date_end     date,
  metadata     jsonb not null default '{}'::jsonb,   -- free-form extra fields
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- FOLDERS  (nested under a Project)
-- ---------------------------------------------------------------------------
create table if not exists folders (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  project_id   uuid not null references projects(id) on delete cascade,
  name         text not null,
  description  text,
  metadata     jsonb not null default '{}'::jsonb,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- ITEMS  (up to 5000) — press cuttings, photos, documents
-- ---------------------------------------------------------------------------
create table if not exists items (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references auth.users(id) on delete cascade,
  project_id         uuid references projects(id) on delete set null,
  folder_id          uuid references folders(id) on delete set null,

  title              text,
  subject            text,
  location            text,
  date_precise       date,          -- use when an exact date is known
  date_estimated_year int,          -- use when only an approximate year is known

  version_type       text not null default 'original'
                       check (version_type in ('original', 'cropped', 'modified')),
  parent_item_id     uuid references items(id) on delete set null,
  -- parent_item_id links a cropped/modified item back to its source original,
  -- so the full version chain can be walked in either direction.

  file_path          text,          -- path within the Supabase Storage bucket
  file_type          text,          -- image / pdf / text / other
  thumbnail_path     text,

  notes              text,
  tags               text[] not null default '{}',

  ocr_text           text,          -- extracted text from scanned cuttings
  file_hash          text,          -- sha-256 of the uploaded file, for duplicate detection
  phash              text,          -- 64-bit average-hash, for near-duplicate detection
  search_vector      tsvector,      -- kept in sync by the trigger below

  original_filename    text,        -- the file name as originally uploaded, used for exports
  onedrive_synced_at   timestamptz, -- last time this item's file was pushed to OneDrive
  onedrive_synced_hash text,        -- file_hash at the time it was last pushed, to skip re-uploading unchanged files
  sort_order           integer,     -- manual position on the board, set by dragging

  body_text            text,        -- editable text content, for Word-document items
  linked_image_ids     uuid[] not null default '{}', -- images associated with a text item, in order

  image_quality        text check (image_quality in ('low', 'medium', 'high')),
  -- Approximate resolution-based estimate (low / medium / high = print quality),
  -- set automatically on upload and editable by hand.

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists items_project_idx  on items(project_id);
create index if not exists items_folder_idx   on items(folder_id);
create index if not exists items_parent_idx   on items(parent_item_id);
create index if not exists items_tags_idx     on items using gin(tags);
create index if not exists items_hash_idx     on items(owner_id, file_hash);
create index if not exists items_search_idx   on items using gin(search_vector);
create index if not exists folders_project_idx on folders(project_id);

-- to_tsvector() is not IMMUTABLE (it depends on a text-search-config lookup),
-- so search_vector can't be a generated column — it's kept in sync by trigger instead.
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

create trigger items_search_vector_trigger
  before insert or update on items
  for each row execute function items_search_vector_update();

-- ---------------------------------------------------------------------------
-- SAVED VIEWS — named filter/sort combinations per project, SharePoint-style
-- ---------------------------------------------------------------------------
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

create policy "owner full access - saved_views" on saved_views
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- SHAREABLE LINKS — read-only links to items/folders, no account required
-- ---------------------------------------------------------------------------
create table if not exists share_links (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  token       text not null unique,
  title       text not null,
  payload     jsonb not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create index if not exists share_links_token_idx on share_links(token);

alter table share_links enable row level security;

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
  return result;
end;
$$;

revoke all on function get_share_link(text) from public;
grant execute on function get_share_link(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security — everything is scoped to the signed-in owner
-- ---------------------------------------------------------------------------
alter table projects enable row level security;
alter table folders  enable row level security;
alter table items    enable row level security;

create policy "owner full access - projects" on projects
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owner full access - folders" on folders
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owner full access - items" on items
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger projects_updated_at before update on projects
  for each row execute function set_updated_at();
create trigger folders_updated_at before update on folders
  for each row execute function set_updated_at();
create trigger items_updated_at before update on items
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Storage bucket for the actual files (photos, PDFs, cuttings, docs)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('archive-items', 'archive-items', false)
on conflict (id) do nothing;

create policy "owner read own files"
  on storage.objects for select
  using (bucket_id = 'archive-items' and owner = auth.uid());

create policy "owner upload own files"
  on storage.objects for insert
  with check (bucket_id = 'archive-items' and owner = auth.uid());

create policy "owner delete own files"
  on storage.objects for delete
  using (bucket_id = 'archive-items' and owner = auth.uid());
