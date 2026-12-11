-- =====================================================================
--  Cross-Device Notifications (Order Updates, Sales/Promos, CS Replies)
--  & Live Customer Service Chat Schema
--  Run this once in Supabase -> SQL Editor -> New query -> Run.
--  Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Notifications table (user_id NULL = global Sale / Promo broadcast)
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete cascade,
  type       text not null check (type in ('order_status', 'custom_price', 'sale_promo', 'cs_reply', 'system')),
  title      text not null,
  message    text not null,
  link       text,
  meta       jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_created_idx
  on public.notifications (created_at desc);
alter table public.notifications enable row level security;

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);
alter table public.notification_reads enable row level security;

drop policy if exists "notifications: read own or broadcast or staff" on public.notifications;
create policy "notifications: read own or broadcast or staff" on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or user_id is null or public.is_staff());

drop policy if exists "notifications: staff or admin can insert" on public.notifications;
create policy "notifications: staff or admin can insert" on public.notifications
  for insert to authenticated
  with check (public.is_staff());

drop policy if exists "notifications: admin can delete" on public.notifications;
create policy "notifications: admin can delete" on public.notifications
  for delete to authenticated
  using (public.is_admin());

drop policy if exists "notification_reads: manage own" on public.notification_reads;
create policy "notification_reads: manage own" on public.notification_reads
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 2. Customer Service Support Tickets & Messages
-- ---------------------------------------------------------------------
create table if not exists public.support_tickets (
  id               uuid primary key default gen_random_uuid(),
  ticket_code      text not null unique,
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  user_name        text,
  user_email       text,
  order_code       text,
  subject          text not null,
  category         text not null default 'general'
    check (category in ('general', 'order', 'custom_price', 'complaint', 'promo')),
  status           text not null default 'open'
    check (status in ('open', 'answered', 'closed')),
  last_message     text,
  last_sender_role text not null default 'customer',
  last_message_at  timestamptz not null default now(),
  staff_opened_at  timestamptz,
  handled_by_id    uuid references auth.users(id) on delete set null,
  handled_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.support_tickets add column if not exists staff_opened_at timestamptz;
alter table public.support_tickets add column if not exists handled_by_id uuid references auth.users(id) on delete set null;
alter table public.support_tickets add column if not exists handled_by_name text;
create index if not exists support_tickets_user_idx
  on public.support_tickets (user_id, last_message_at desc);
create index if not exists support_tickets_status_idx
  on public.support_tickets (status, last_message_at desc);
alter table public.support_tickets enable row level security;

create table if not exists public.support_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets(id) on delete cascade,
  sender_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sender_name text,
  sender_role text not null check (sender_role in ('customer', 'staff', 'admin')),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists support_messages_ticket_idx
  on public.support_messages (ticket_id, created_at asc);
alter table public.support_messages enable row level security;

-- Generate ticket code CS-YYMMDD-XXXX on insert
create or replace function public.support_tickets_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.ticket_code := 'CS-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-'
                     || upper(substr(md5(gen_random_uuid()::text), 1, 4));
  new.created_at := now();
  new.updated_at := now();
  new.last_message_at := now();
  return new;
end $$;

drop trigger if exists support_tickets_before_insert on public.support_tickets;
create trigger support_tickets_before_insert before insert on public.support_tickets
  for each row execute function public.support_tickets_before_insert();

-- Policies for tickets & messages
drop policy if exists "support_tickets: read own or staff" on public.support_tickets;
create policy "support_tickets: read own or staff" on public.support_tickets
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists "support_tickets: customer or staff create" on public.support_tickets;
create policy "support_tickets: customer or staff create" on public.support_tickets
  for insert to authenticated
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists "support_tickets: owner or staff update" on public.support_tickets;
create policy "support_tickets: owner or staff update" on public.support_tickets
  for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists "support_messages: read with ticket" on public.support_messages;
create policy "support_messages: read with ticket" on public.support_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and (t.user_id = auth.uid() or public.is_staff())
    )
  );

drop policy if exists "support_messages: send in own ticket or staff" on public.support_messages;
create policy "support_messages: send in own ticket or staff" on public.support_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and (sender_role = 'customer' or public.is_staff())
    and exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and (t.user_id = auth.uid() or public.is_staff())
    )
  );


-- ---------------------------------------------------------------------
-- 3. Automatic Triggers -> Cross-Device Notifications
-- ---------------------------------------------------------------------

-- Order created -> notify customer
create or replace function public.notify_on_order_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, title, message, link, meta)
  values (
    new.user_id,
    'order_status',
    'Pesanan Diterima #' || new.order_code,
    'Banner ' || new.width_cm || '×' || new.height_cm || ' cm (' || new.quantity || ' pcs) telah masuk ke antrean produksi.',
    '/pesanan/' || new.order_code,
    jsonb_build_object('order_code', new.order_code, 'status', new.status::text)
  );
  return new;
end $$;

drop trigger if exists orders_notify_after_insert on public.orders;
create trigger orders_notify_after_insert after insert on public.orders
  for each row execute function public.notify_on_order_created();

-- Order status updated -> notify customer across all devices
create or replace function public.notify_on_order_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  status_label text;
  custom_note  text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  status_label := case new.status::text
    when 'received'  then 'Pesanan Diterima'
    when 'preflight' then 'Sedang Dicek (Preflight)'
    when 'printing'  then 'Banner Sedang Dicetak'
    when 'finishing' then 'Proses Finishing & Grommet'
    when 'ready'     then 'Siap Dikirim / Diambil'
    when 'shipped'   then 'Pesanan Sedang Dikirim'
    when 'delivered' then 'Pesanan Tiba — Mohon Konfirmasi'
    when 'completed' then 'Pesanan Selesai'
    when 'cancelled' then 'Pesanan Dibatalkan'
    else new.status::text
  end;

  custom_note := nullif(trim(coalesce(current_setting('app.status_note', true), '')), '');

  insert into public.notifications (user_id, type, title, message, link, meta)
  values (
    new.user_id,
    'order_status',
    '#' || new.order_code || ' — ' || status_label,
    coalesce(custom_note, 'Status pesanan Anda kini diperbarui menjadi: ' || status_label || '.'),
    '/pesanan/' || new.order_code,
    jsonb_build_object('order_code', new.order_code, 'status', new.status::text)
  );
  return new;
end $$;

drop trigger if exists orders_notify_after_update on public.orders;
create trigger orders_notify_after_update after update on public.orders
  for each row execute function public.notify_on_order_status_change();

-- Support message sent -> update ticket metadata + notify customer when Staff replies
create or replace function public.handle_support_message_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ticket public.support_tickets;
  v_next_status text;
begin
  v_next_status := case when new.sender_role in ('staff', 'admin') then 'answered' else 'open' end;

  update public.support_tickets
  set
    last_message = left(new.body, 220),
    last_sender_role = new.sender_role,
    last_message_at = new.created_at,
    updated_at = new.created_at,
    status = case when status = 'closed' and new.sender_role = 'customer' then 'open' else v_next_status end,
    staff_opened_at = case
      when new.sender_role in ('staff', 'admin') then coalesce(staff_opened_at, new.created_at)
      else null
    end,
    handled_by_id = case
      when new.sender_role in ('staff', 'admin') then new.sender_id
      else handled_by_id
    end,
    handled_by_name = case
      when new.sender_role in ('staff', 'admin') then coalesce(nullif(trim(new.sender_name), ''), handled_by_name)
      else handled_by_name
    end
  where id = new.ticket_id
  returning * into v_ticket;

  if found and new.sender_role in ('staff', 'admin') and v_ticket.user_id is not null then
    insert into public.notifications (user_id, type, title, message, link, meta)
    values (
      v_ticket.user_id,
      'cs_reply',
      'Balasan CS #' || v_ticket.ticket_code,
      coalesce(nullif(trim(new.sender_name), ''), 'Customer Service') || ': ' || left(new.body, 140),
      '#cs:' || v_ticket.id::text,
      jsonb_build_object('ticket_id', v_ticket.id, 'ticket_code', v_ticket.ticket_code)
    );
  end if;

  return new;
end $$;

drop trigger if exists support_messages_after_insert on public.support_messages;
create trigger support_messages_after_insert after insert on public.support_messages
  for each row execute function public.handle_support_message_insert();


-- ---------------------------------------------------------------------
-- 4. Enable Realtime
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notification_reads;
exception when duplicate_object or undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.support_tickets;
exception when duplicate_object or undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.support_messages;
exception when duplicate_object or undefined_object then null; end $$;
