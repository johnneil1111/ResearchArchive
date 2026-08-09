-- NOTE: for a routine update, use apply_all_updates.sql instead (it includes
-- this file plus every other pending update, in the right order).
-- This individual file is kept only for reference.

-- Migration: adds a manual sort position so items can be dragged to a
-- specific spot on the board and stay there.
-- Run this once in the Supabase SQL editor.

alter table items add column if not exists sort_order integer;
