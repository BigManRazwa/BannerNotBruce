-- =====================================================================
--  STEP 2 OF 2: Sync orders_before_insert trigger + status RPC functions
--  Run THIS file AFTER Step 1 completes in Supabase -> SQL Editor -> Run.
--  Fixes:
--   1. Respects Admin/Staff-confirmed custom prices (e.g. Rp 10.000) & CMS prices
--      instead of overwriting with the fallback 90.000/m2 formula.
--   2. Ensures update_order_status & confirm_order_received match latest schema.
-- =====================================================================

create or replace function public.orders_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base_price bigint;
  material_fee bigint;
  turn_fee bigint;
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.status := 'received';
  new.order_code := 'CB-' || to_char(now() at time zone 'Asia/Jakarta', 'YYMMDD') || '-'
                    || upper(substr(md5(gen_random_uuid()::text), 1, 5));

  -- Use the validated unit_price / turnaround_fee supplied by the app (CMS / confirmed custom price)
  if coalesce(new.unit_price, 0) > 0 then
    turn_fee := coalesce(new.turnaround_fee, case new.turnaround
      when 'standard' then 0
      when 'express'  then 50000
      when 'same_day' then 95000
      else 0
    end);
    new.subtotal       := new.unit_price * new.quantity;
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
  new.subtotal       := new.unit_price * new.quantity;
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

create or replace function public.update_order_status(
  p_order_id uuid,
  p_status   public.order_status,
  p_note     text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  result public.orders;
begin
  if not public.is_staff() then
    raise exception 'Hanya staff yang dapat mengubah status pesanan' using errcode = '42501';
  end if;
  perform set_config('app.status_note', coalesce(p_note, ''), true);
  update public.orders set status = p_status where id = p_order_id returning * into result;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  return result;
end $$;

revoke all on function public.update_order_status(uuid, public.order_status, text) from public, anon;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;

create or replace function public.confirm_order_received(
  p_order_id uuid,
  p_note     text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  result public.orders;
begin
  perform set_config(
    'app.status_note',
    coalesce(nullif(trim(p_note), ''), 'Pelanggan mengonfirmasi pesanan telah diterima dengan baik'),
    true
  );
  update public.orders
  set status = 'completed'
  where id = p_order_id
    and (user_id = auth.uid() or public.is_staff())
  returning * into result;

  if not found then
    raise exception 'Pesanan tidak ditemukan atau Anda tidak memiliki akses' using errcode = '42501';
  end if;
  return result;
end $$;

revoke all on function public.confirm_order_received(uuid, text) from public, anon;
grant execute on function public.confirm_order_received(uuid, text) to authenticated;
