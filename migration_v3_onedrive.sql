-- NOTE: for a routine update, use apply_all_updates.sql instead (it includes
-- this file plus every other pending update, in the right order).
-- This individual file is kept only for reference.

-- Migration: adds fields needed for the OneDrive export/backup feature.
-- Run this once in the Supabase SQL editor.

alter table items add column if not exists original_filename text;
alter table items add column if not exists onedrive_synced_at timestamptz;
alter table items add column if not exists onedrive_synced_hash text;
