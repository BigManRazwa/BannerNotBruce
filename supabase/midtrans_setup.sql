-- =====================================================================
--  Midtrans Core API Payment Gateway Setup (Single Database)
--  Run once in Supabase -> SQL Editor -> New query -> Run.
--  Safe to re-run (idempotent: IF NOT EXISTS / CREATE OR REPLACE).
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Add Midtrans payment columns to public.orders
alter table public.orders
  add column if not exists payment_status text not null default 'menunggu_pembayaran';

alter table public.orders
  add column if not exists payment_method text;

alter table public.orders
  add column if not exists payment_mode text;

alter table public.orders
  add column if not exists midtrans_order_id text;

alter table public.orders
  add column if not exists midtrans_transaction_id text;

alter table public.orders
  add column if not exists payment_payload jsonb not null default '{}'::jsonb;

alter table public.orders
  add column if not exists paid_at timestamptz;

alter table public.orders
  add column if not exists payment_updated_at timestamptz;

-- Enforce strictly the 3 agreed payment statuses
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'orders_payment_status_check'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_payment_status_check
      check (payment_status in ('menunggu_pembayaran', 'pembayaran_tertunda', 'pembayaran_berhasil'));
  end if;
end $$;

create index if not exists orders_payment_status_idx on public.orders (payment_status, created_at desc);
create index if not exists orders_midtrans_order_id_idx on public.orders (midtrans_order_id);

-- Backfill pre-existing orders that already progressed beyond 'received'
-- so active print/shipping/completed orders remain marked paid.
update public.orders
set
  payment_status = 'pembayaran_berhasil',
  paid_at = coalesce(paid_at, updated_at, created_at),
  payment_updated_at = coalesce(payment_updated_at, now())
where status in ('preflight', 'printing', 'finishing', 'ready', 'shipped', 'delivered', 'completed')
  and payment_status = 'menunggu_pembayaran'
  and midtrans_order_id is null;


-- 2. RLS-locked Payment Settings table (Sandbox <-> Production switcher & keys)
--    IMPORTANT: Server Keys are NEVER stored in public.site_settings (which is public-read).
create table if not exists public.payment_settings (
  id                     text primary key default 'midtrans',
  mode                   text not null default 'sandbox' check (mode in ('sandbox', 'production')),
  enabled                boolean not null default true,
  merchant_name          text not null default 'CetakBanner',
  sandbox_server_key     text not null default '',
  sandbox_client_key     text not null default '',
  production_server_key  text not null default '',
  production_client_key  text not null default '',
  enabled_methods        jsonb not null default '["qris","gopay","bca_va","bni_va","bri_va","mandiri_bill","permata_va"]'::jsonb,
  updated_at             timestamptz not null default now(),
  updated_by             uuid references auth.users on delete set null,
  constraint payment_settings_singleton check (id = 'midtrans')
);

alter table public.payment_settings enable row level security;

-- Lock down direct table access completely (only service_role or SECURITY DEFINER RPCs)
drop policy if exists "payment_settings: no direct client access" on public.payment_settings;
create policy "payment_settings: no direct client access" on public.payment_settings
  for all to anon, authenticated
  using (false)
  with check (false);

insert into public.payment_settings (id, mode, enabled, merchant_name)
values ('midtrans', 'sandbox', true, 'CetakBanner')
on conflict (id) do nothing;


-- 3. Public non-secret payment configuration RPC (safe for storefront & checkout)
create or replace function public.get_public_payment_config()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.payment_settings;
  v_active_key text;
begin
  select * into s from public.payment_settings where id = 'midtrans';
  if not found then
    return jsonb_build_object(
      'mode', 'sandbox',
      'enabled', true,
      'merchant_name', 'CetakBanner',
      'enabled_methods', '["qris","gopay","bca_va","bni_va","bri_va","mandiri_bill","permata_va"]'::jsonb,
      'has_active_key', false
    );
  end if;

  v_active_key := case when s.mode = 'production' then s.production_server_key else s.sandbox_server_key end;

  return jsonb_build_object(
    'mode', s.mode,
    'enabled', s.enabled,
    'merchant_name', coalesce(nullif(trim(s.merchant_name), ''), 'CetakBanner'),
    'enabled_methods', coalesce(s.enabled_methods, '["qris","gopay","bca_va","bni_va","bri_va","mandiri_bill","permata_va"]'::jsonb),
    'has_active_key', length(trim(coalesce(v_active_key, ''))) > 0,
    'updated_at', s.updated_at
  );
end $$;

grant execute on function public.get_public_payment_config() to anon, authenticated;


-- 4. Admin-only RPCs to read and update Sandbox / Production keys & mode
create or replace function public.admin_get_payment_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.payment_settings;
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin yang dapat mengakses kunci Payment Gateway';
  end if;

  select * into s from public.payment_settings where id = 'midtrans';
  if not found then
    insert into public.payment_settings (id) values ('midtrans') returning * into s;
  end if;

  return jsonb_build_object(
    'mode', s.mode,
    'enabled', s.enabled,
    'merchant_name', s.merchant_name,
    'sandbox_server_key', s.sandbox_server_key,
    'sandbox_client_key', s.sandbox_client_key,
    'production_server_key', s.production_server_key,
    'production_client_key', s.production_client_key,
    'enabled_methods', s.enabled_methods,
    'updated_at', s.updated_at
  );
end $$;

grant execute on function public.admin_get_payment_settings() to authenticated;


create or replace function public.admin_save_payment_settings(
  p_mode                   text,
  p_enabled                boolean,
  p_merchant_name          text,
  p_sandbox_server_key     text,
  p_sandbox_client_key     text default '',
  p_production_server_key  text default '',
  p_production_client_key  text default '',
  p_enabled_methods        jsonb default '["qris","gopay","bca_va","bni_va","bri_va","mandiri_bill","permata_va"]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.payment_settings;
begin
  if not public.is_admin() then
    raise exception 'Hanya Admin yang dapat menyimpan pengaturan Payment Gateway';
  end if;

  if p_mode not in ('sandbox', 'production') then
    raise exception 'Mode harus sandbox atau production';
  end if;

  insert into public.payment_settings (
    id,
    mode,
    enabled,
    merchant_name,
    sandbox_server_key,
    sandbox_client_key,
    production_server_key,
    production_client_key,
    enabled_methods,
    updated_at,
    updated_by
  )
  values (
    'midtrans',
    p_mode,
    coalesce(p_enabled, true),
    coalesce(nullif(trim(p_merchant_name), ''), 'CetakBanner'),
    trim(coalesce(p_sandbox_server_key, '')),
    trim(coalesce(p_sandbox_client_key, '')),
    trim(coalesce(p_production_server_key, '')),
    trim(coalesce(p_production_client_key, '')),
    coalesce(p_enabled_methods, '["qris","gopay","bca_va","bni_va","bri_va","mandiri_bill","permata_va"]'::jsonb),
    now(),
    auth.uid()
  )
  on conflict (id) do update set
    mode                  = excluded.mode,
    enabled               = excluded.enabled,
    merchant_name         = excluded.merchant_name,
    sandbox_server_key    = excluded.sandbox_server_key,
    sandbox_client_key    = excluded.sandbox_client_key,
    production_server_key = excluded.production_server_key,
    production_client_key = excluded.production_client_key,
    enabled_methods       = excluded.enabled_methods,
    updated_at            = now(),
    updated_by            = auth.uid()
  returning * into s;

  return jsonb_build_object(
    'ok', true,
    'mode', s.mode,
    'enabled', s.enabled,
    'updated_at', s.updated_at
  );
end $$;

grant execute on function public.admin_save_payment_settings(text, boolean, text, text, text, text, text, jsonb) to authenticated;


-- 5. Cryptographically verified server payment update RPC
--    Works even when SUPABASE_SERVICE_ROLE_KEY is not present locally by verifying
--    SHA-512(order_code:midtrans_order_id:payment_status:server_key) against the
--    Server Key stored in public.payment_settings.
create or replace function public.sync_order_payment_verified(
  p_order_code              text,
  p_midtrans_order_id       text,
  p_midtrans_transaction_id text,
  p_payment_status          text,
  p_payment_method          text,
  p_payment_mode            text,
  p_payment_payload         jsonb,
  p_proof_sha512            text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  s public.payment_settings;
  v_key text;
  v_expected text;
  v_prev_status text;
  v_ord public.orders;
begin
  if p_payment_status not in ('menunggu_pembayaran', 'pembayaran_tertunda', 'pembayaran_berhasil') then
    raise exception 'Status pembayaran tidak valid: %', p_payment_status;
  end if;

  select * into s from public.payment_settings where id = 'midtrans';
  if not found then
    raise exception 'Pengaturan Midtrans belum diinisialisasi di database';
  end if;

  v_key := case
    when p_payment_mode = 'production' then trim(coalesce(s.production_server_key, ''))
    else trim(coalesce(s.sandbox_server_key, ''))
  end;

  if length(v_key) = 0 then
    raise exception 'Server Key untuk mode % belum disimpan di database Admin', coalesce(p_payment_mode, 'sandbox');
  end if;

  v_expected := encode(
    digest(
      coalesce(p_order_code, '') || ':' ||
      coalesce(p_midtrans_order_id, '') || ':' ||
      coalesce(p_payment_status, '') || ':' ||
      v_key,
      'sha512'
    ),
    'hex'
  );

  if lower(coalesce(p_proof_sha512, '')) <> lower(v_expected) then
    raise exception 'Verifikasi tanda tangan pembayaran gagal';
  end if;

  select payment_status into v_prev_status
  from public.orders
  where order_code = p_order_code;

  if not found then
    raise exception 'Pesanan % tidak ditemukan', p_order_code;
  end if;

  -- Once an order is paid (pembayaran_berhasil), do not downgrade it from stale pending webhooks
  if v_prev_status = 'pembayaran_berhasil' and p_payment_status <> 'pembayaran_berhasil' then
    select * into v_ord from public.orders where order_code = p_order_code;
    return jsonb_build_object(
      'ok', true,
      'order_code', v_ord.order_code,
      'payment_status', v_ord.payment_status,
      'already_paid', true
    );
  end if;

  update public.orders
  set
    payment_status          = p_payment_status,
    payment_method          = coalesce(nullif(p_payment_method, ''), payment_method),
    payment_mode            = coalesce(nullif(p_payment_mode, ''), payment_mode),
    midtrans_order_id       = coalesce(nullif(p_midtrans_order_id, ''), midtrans_order_id),
    midtrans_transaction_id = coalesce(nullif(p_midtrans_transaction_id, ''), midtrans_transaction_id),
    payment_payload         = coalesce(p_payment_payload, payment_payload, '{}'::jsonb),
    paid_at                 = case
                                when p_payment_status = 'pembayaran_berhasil' then coalesce(paid_at, now())
                                else paid_at
                              end,
    payment_updated_at      = now(),
    updated_at              = now()
  where order_code = p_order_code
  returning * into v_ord;

  -- Record timeline note & optional customer notification on transition to Pembayaran Berhasil
  if p_payment_status = 'pembayaran_berhasil' and coalesce(v_prev_status, '') <> 'pembayaran_berhasil' then
    insert into public.order_events (order_id, status, note)
    values (
      v_ord.id,
      v_ord.status,
      'Pembayaran berhasil diverifikasi (' || upper(replace(coalesce(v_ord.payment_method, 'midtrans'), '_', ' ')) || ') — pesanan masuk Antrean Cetak'
    );

    begin
      insert into public.notifications (user_id, type, title, message, link)
      values (
        v_ord.user_id,
        'order_status',
        'Pembayaran Berhasil — #' || v_ord.order_code,
        'Pembayaran Anda sebesar Rp ' || to_char(v_ord.total, 'FM999G999G999G999') || ' telah diterima. Pesanan kini masuk ke Antrean Cetak!',
        '/pesanan/' || v_ord.order_code
      );
    exception when others then
      -- Ignore if notifications table has different schema or is not yet created
      null;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'order_code', v_ord.order_code,
    'payment_status', v_ord.payment_status,
    'paid_at', v_ord.paid_at
  );
end $$;

grant execute on function public.sync_order_payment_verified(text, text, text, text, text, text, jsonb, text) to anon, authenticated;


-- 6. Guard update_order_status so unpaid orders cannot be pushed into active production stages
create or replace function public.update_order_status(
  p_order_id uuid,
  p_status   public.order_status,
  p_note     text default null
)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  updated public.orders;
  v_cur   public.orders;
begin
  if not public.is_staff() then
    raise exception 'Hanya staf yang dapat mengubah status pesanan';
  end if;

  select * into v_cur from public.orders where id = p_order_id;
  if not found then
    raise exception 'Pesanan tidak ditemukan';
  end if;

  if p_status <> 'cancelled'
     and p_status <> 'received'
     and coalesce(v_cur.payment_status, 'menunggu_pembayaran') <> 'pembayaran_berhasil' then
    raise exception 'Pesanan belum lunas (status: %). Tunggu Pembayaran Berhasil sebelum memproses produksi.', coalesce(v_cur.payment_status, 'menunggu_pembayaran');
  end if;

  update public.orders
     set status = p_status, updated_at = now()
   where id = p_order_id
   returning * into updated;

  insert into public.order_events (order_id, status, note, actor_id)
  values (p_order_id, p_status, p_note, auth.uid());

  return updated;
end $$;

grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;
