-- NOTE: for a routine update, use apply_all_updates.sql instead (it includes
-- this file plus every other pending update, in the right order).
-- This individual file is kept only for reference.

-- Migration: adds saved views (named filter/sort combinations per project,
-- similar to SharePoint views).
-- Run this once in the Supabase SQL editor.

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
