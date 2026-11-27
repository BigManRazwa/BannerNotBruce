-- =====================================================================
--  Google Drive Archive & Supabase Storage Offload Migration
--  Run this once in Supabase -> SQL Editor -> New query -> Run.
--  Safe to re-run (uses IF NOT EXISTS).
-- =====================================================================

alter table public.orders add column if not exists gdrive_folder_id  text;
alter table public.orders add column if not exists gdrive_folder_url text;
alter table public.orders add column if not exists gdrive_file_id    text;
alter table public.orders add column if not exists gdrive_file_url   text;
alter table public.orders add column if not exists gdrive_synced_at  timestamptz;
alter table public.orders add column if not exists gdrive_error      text;

create index if not exists orders_gdrive_pending_idx
  on public.orders (status, gdrive_synced_at)
  where status = 'completed';
