-- Migration: adds perceptual-hash near-duplicate detection, and shareable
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
