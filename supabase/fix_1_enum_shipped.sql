-- =====================================================================
--  STEP 1 OF 2: Add 'shipped' & 'delivered' to public.order_status enum
--  Run THIS file ALONE first in Supabase -> SQL Editor -> New query -> Run.
--  (PostgreSQL requires ALTER TYPE ... ADD VALUE to commit on its own
--   before other statements use the enum.)
-- =====================================================================

alter type public.order_status add value if not exists 'shipped' after 'ready';
alter type public.order_status add value if not exists 'delivered' after 'shipped';
