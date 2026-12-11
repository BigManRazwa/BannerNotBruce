-- =====================================================================
--  Global Sale, Item Discounts & Discount Coupons Support on Orders
--  Run once in Supabase -> SQL Editor -> New query -> Run.
--  Safe to re-run (uses ADD COLUMN IF NOT EXISTS / CREATE OR REPLACE).
-- =====================================================================

-- 1. Add discount & coupon snapshot columns to public.orders
alter table public.orders add column if not exists sale_label      text;
alter table public.orders add column if not exists sale_discount   bigint not null default 0;
alter table public.orders add column if not exists coupon_code     text;
alter table public.orders add column if not exists coupon_discount bigint not null default 0;
alter table public.orders add column if not exists discount_amount bigint not null default 0;

-- 2. Update orders_before_insert trigger so server-side pricing accurately deducts discount_amount
create or replace function public.orders_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base_price     bigint;
  material_fee   bigint;
  turn_fee       bigint;
  v_raw_subtotal bigint;
  v_discount     bigint;
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.status := 'received';
  new.order_code := 'CB-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-'
                    || upper(substr(md5(gen_random_uuid()::text), 1, 5));

  -- Use the validated unit_price / discount_amount / turnaround_fee supplied by the app
  if coalesce(new.unit_price, 0) > 0 then
    turn_fee := coalesce(new.turnaround_fee, case new.turnaround
      when 'standard' then 0
      when 'express'  then 50000
      when 'same_day' then 95000
      else 0
    end);
    v_raw_subtotal     := new.unit_price * new.quantity;
    v_discount         := greatest(0, least(v_raw_subtotal, coalesce(new.discount_amount, coalesce(new.sale_discount, 0) + coalesce(new.coupon_discount, 0))));
    new.discount_amount := v_discount;
    new.subtotal       := greatest(0, v_raw_subtotal - v_discount);
    new.turnaround_fee := turn_fee;
    new.tax            := round(new.subtotal * 0.11);
    new.total          := new.subtotal + new.turnaround_fee + new.tax;
    new.created_at     := now();
    new.updated_at     := now();
    return new;
  end if;

  if new.is_custom then
    if new.width_cm not between 20 and 600 or new.height_cm not between 20 and 600 then
      raise exception 'Ukuran custom harus antara 20 dan 600 cm';
    end if;
    new.size_name := 'Ukuran Custom';
    base_price := greatest(50000, round((new.width_cm::numeric * new.height_cm / 10000) * 90000 / 5000) * 5000);
  else
    select s.price into base_price
    from (values (60, 120, 85000), (90, 180, 150000), (120, 240, 250000), (60, 300, 195000),
                 (150, 240, 350000), (240, 120, 320000), (75, 200, 275000)) as s(w, h, price)
    where s.w = new.width_cm and s.h = new.height_cm;
    if base_price is null then base_price := 150000; end if;
  end if;

  material_fee := coalesce(case new.material
    when '13oz Scrim Matte Vinyl'    then 0
    when '18oz Heavy Blockout Matte' then 35000
    when '9oz Mesh Tahan Angin'      then 25000
  end, 0);

  turn_fee := coalesce(case new.turnaround
    when 'standard' then 0
    when 'express'  then 50000
    when 'same_day' then 95000
  end, 0);

  new.unit_price     := base_price + material_fee;
  v_raw_subtotal     := new.unit_price * new.quantity;
  v_discount         := greatest(0, least(v_raw_subtotal, coalesce(new.discount_amount, 0)));
  new.discount_amount := v_discount;
  new.subtotal       := greatest(0, v_raw_subtotal - v_discount);
  new.turnaround_fee := turn_fee;
  new.tax            := round(new.subtotal * 0.11);
  new.total          := new.subtotal + new.turnaround_fee + new.tax;
  new.created_at     := now();
  new.updated_at     := now();
  return new;
end $$;

drop trigger if exists orders_before_insert on public.orders;
create trigger orders_before_insert before insert on public.orders
  for each row execute function public.orders_before_insert();

-- 3. Staff/Admin directory RPC: lists all user accounts in auth.users
--    so staff can directly assign generated coupons to logged/registered customers.
create or replace function public.list_registered_users()
returns table (
  user_id         uuid,
  email           text,
  full_name       text,
  last_sign_in_at timestamptz,
  created_at      timestamptz
)
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_staff() then
    raise exception 'Hanya staff atau admin yang dapat melihat daftar akun pelanggan' using errcode = '42501';
  end if;

  return query
  select
    u.id as user_id,
    u.email::text,
    coalesce(
      nullif(trim(u.raw_user_meta_data -> 'profile' ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(u.email, ''), '@', 1)
    )::text as full_name,
    u.last_sign_in_at,
    u.created_at
  from auth.users u
  where u.email is not null
  order by coalesce(u.last_sign_in_at, u.created_at) desc
  limit 200;
end $$;

revoke all on function public.list_registered_users() from public, anon;
grant execute on function public.list_registered_users() to authenticated;
