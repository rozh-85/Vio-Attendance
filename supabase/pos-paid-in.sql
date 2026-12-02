-- POS: how the customer paid — in dinars or in dollars.
--
-- Run once in the Supabase SQL editor, after pos.sql. Safe to run again.
-- Every sale saved before stays "paid in dinars". Until this has run the till
-- keeps working; it simply does not keep the choice.

alter table public.pos_sales
  add column if not exists paid_in text not null default 'iqd' check (paid_in in ('iqd', 'usd'));

create or replace function public.pos_sale_json(s public.pos_sales)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'saleNo', s.sale_no,
    'ref', s.ref,
    'soldAt', s.sold_at,
    'seller', s.seller,
    'customerName', s.customer_name,
    'customerPhone', s.customer_phone,
    'customerAddress', s.customer_address,
    'note', s.note,
    'lines', s.lines,
    'subtotal', s.subtotal,
    'discount', s.discount,
    'total', s.total,
    'rate', s.rate,
    'returns', s.returns,
    'refunded', s.refunded,
    'history', s.history,
    'device', s.device,
    'createdAt', s.created_at,
    'updatedAt', s.updated_at,
    'deletedAt', s.deleted_at,
    'deleteReason', s.delete_reason,
    'paidIn', s.paid_in);
$$;

create or replace function public.pos_save(p_sale jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id       uuid;
  v_row      public.pos_sales;
  v_lines    jsonb;
  v_subtotal numeric;
  v_discount numeric;
  v_rate     numeric;
  v_sold     timestamptz;
  v_name     text := left(btrim(coalesce(p_sale ->> 'customerName', '')), 120);
  v_phone    text := public.pos_phone(p_sale ->> 'customerPhone');
begin
  begin
    v_id   := (p_sale ->> 'id')::uuid;
    v_rate := nullif(p_sale ->> 'rate', '')::numeric;
    v_sold := coalesce(nullif(p_sale ->> 'soldAt', '')::timestamptz, now());
  exception when others then
    raise exception 'SALE_INVALID';
  end;
  if v_id is null then
    raise exception 'SALE_INVALID';
  end if;

  select * into v_row from public.pos_sales where id = v_id;
  if found then
    return public.pos_sale_json(v_row);
  end if;

  v_lines    := public.pos_clean_lines(p_sale -> 'lines');
  v_subtotal := public.pos_lines_sum(v_lines);
  v_discount := public.pos_lines_discount(v_lines);
  if v_rate is null or v_rate not between 1 and 100000 then
    raise exception 'SALE_INVALID';
  end if;
  if v_name = '' or length(v_phone) < 7 then
    raise exception 'CUSTOMER_REQUIRED';
  end if;
  -- A till that was offline sends the time it sold; never in the future.
  if v_sold > now() + interval '10 minutes' or v_sold < now() - interval '120 days' then
    v_sold := now();
  end if;

  insert into public.pos_sales
    (id, ref, sold_at, seller, customer_name, customer_phone, customer_address, note,
     lines, subtotal, discount, total, rate, device, paid_in)
  values
    (v_id,
     left(btrim(coalesce(p_sale ->> 'ref', '')), 20),
     v_sold,
     left(btrim(coalesce(p_sale ->> 'seller', '')), 60),
     v_name,
     v_phone,
     left(btrim(coalesce(p_sale ->> 'customerAddress', '')), 200),
     left(btrim(coalesce(p_sale ->> 'note', '')), 500),
     v_lines, v_subtotal, v_discount, v_subtotal - v_discount, v_rate,
     left(coalesce(p_sale ->> 'device', ''), 60),
     case when p_sale ->> 'paidIn' = 'usd' then 'usd' else 'iqd' end)
  on conflict (id) do nothing
  returning * into v_row;

  if v_row.id is null then
    select * into v_row from public.pos_sales where id = v_id;
  end if;
  return public.pos_sale_json(v_row);
end;
$$;

create or replace function public.pos_update(p_id uuid, p_sale jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row      public.pos_sales;
  v_lines    jsonb;
  v_subtotal numeric;
  v_discount numeric;
  v_name     text := left(btrim(coalesce(p_sale ->> 'customerName', '')), 120);
  v_phone    text := public.pos_phone(p_sale ->> 'customerPhone');
begin
  select * into v_row from public.pos_sales where id = p_id for update;
  if not found or v_row.deleted_at is not null then
    raise exception 'SALE_NOT_FOUND';
  end if;
  if jsonb_array_length(v_row.returns) > 0 then
    raise exception 'SALE_HAS_RETURNS';
  end if;

  v_lines    := public.pos_clean_lines(p_sale -> 'lines');
  v_subtotal := public.pos_lines_sum(v_lines);
  v_discount := public.pos_lines_discount(v_lines);
  if v_name = '' or length(v_phone) < 7 then
    raise exception 'CUSTOMER_REQUIRED';
  end if;

  update public.pos_sales
     set seller           = left(btrim(coalesce(p_sale ->> 'seller', '')), 60),
         customer_name    = v_name,
         customer_phone   = v_phone,
         customer_address = left(btrim(coalesce(p_sale ->> 'customerAddress', '')), 200),
         note             = left(btrim(coalesce(p_sale ->> 'note', '')), 500),
         lines            = v_lines,
         subtotal         = v_subtotal,
         discount         = v_discount,
         total            = v_subtotal - v_discount,
         -- Left as it was when the till does not say.
         paid_in          = case when p_sale ->> 'paidIn' in ('iqd', 'usd') then p_sale ->> 'paidIn' else paid_in end,
         updated_at       = now(),
         history          = history || jsonb_build_array(jsonb_build_object(
           'at', now(), 'action', 'edit',
           'by', left(btrim(coalesce(p_sale ->> 'by', '')), 60),
           'note', '',
           'before', jsonb_build_object(
             'total', v_row.total,
             'discount', v_row.discount,
             'customerName', v_row.customer_name,
             'lines', (select coalesce(jsonb_agg(jsonb_build_object(
                         'code', l ->> 'code', 'qty', (l ->> 'qty')::integer, 'price', (l ->> 'price')::numeric,
                         'discount', (l ->> 'discount')::numeric)), '[]'::jsonb)
                         from jsonb_array_elements(v_row.lines) as l))))
   where id = p_id
  returning * into v_row;
  return public.pos_sale_json(v_row);
end;
$$;

notify pgrst, 'reload schema';
