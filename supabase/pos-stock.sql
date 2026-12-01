-- Stock on the till (/pos) and in the owner's POS report (/rozhadmin/pos?tab=stock)
--
-- Each item and colour has one count: how many pieces were on the shelf at a
-- moment. What is left is worked out from it every time, never typed twice:
--
--   left = the count − pieces sold since the count + pieces returned since
--
-- so a sale, an edit, a return, a deleted sale and a sale put back all change
-- it by themselves. The owner changes a count on the stock page to what is on
-- the shelf; that becomes the new count from that moment. The old one is kept
-- in the row's history.
--
-- An item with no count has none left: the till shows it as out of stock.
--
-- Run once in the Supabase SQL editor, after pos.sql. Safe to run again: the
-- counts below are only put in where an item has no count yet.

-- ── Table ────────────────────────────────────────────────────────────────────
create table if not exists public.pos_stock (
  item_id    text not null check (length(item_id) between 1 and 80),
  -- '' for an item with one colour; else the colour as the till sells it.
  color      text not null default '' check (length(color) <= 40),
  counted    integer not null check (counted between 0 and 100000),
  counted_at timestamptz not null default now(),
  note       text not null default '',
  -- [{at, by, before, after}]
  history    jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (item_id, color)
);

alter table public.pos_stock enable row level security;
revoke all on public.pos_stock from anon, authenticated;

-- ── Internal: every count with what was sold and returned since ─────────────
create or replace function public.pos_stock_tally(p_day timestamptz default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with sold as (
    select l ->> 'itemId' as item_id,
           coalesce(l ->> 'color', '') as color,
           s.sold_at as at,
           (l ->> 'qty')::integer as qty
      from public.pos_sales as s
      cross join lateral jsonb_array_elements(s.lines) as l
     where s.deleted_at is null
  ),
  back as (
    select l ->> 'itemId' as item_id,
           coalesce(l ->> 'color', '') as color,
           (r ->> 'at')::timestamptz as at,
           (b ->> 'qty')::integer as qty
      from public.pos_sales as s
      cross join lateral jsonb_array_elements(s.returns) as r
      cross join lateral jsonb_array_elements(r -> 'lines') as b
      join lateral jsonb_array_elements(s.lines) as l on l ->> 'id' = b ->> 'id'
     where s.deleted_at is null
  ),
  tally as (
    select c.*,
           coalesce((select sum(x.qty) from sold as x
                      where x.item_id = c.item_id and x.color = c.color and x.at >= c.counted_at), 0)::integer as sold,
           coalesce((select sum(x.qty) from back as x
                      where x.item_id = c.item_id and x.color = c.color and x.at >= c.counted_at), 0)::integer as returned,
           coalesce((select sum(x.qty) from sold as x
                      where p_day is not null and x.item_id = c.item_id and x.color = c.color and x.at >= p_day), 0)::integer as sold_today
      from public.pos_stock as c
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'itemId', t.item_id,
           'color', t.color,
           'counted', t.counted,
           'countedAt', t.counted_at,
           'sold', t.sold,
           'returned', t.returned,
           'left', t.counted - t.sold + t.returned,
           'soldToday', t.sold_today,
           'note', t.note) order by t.item_id, t.color), '[]'::jsonb)
    from tally as t;
$$;

revoke all on function public.pos_stock_tally(timestamptz) from public, anon, authenticated;

-- ── Till and owner: what is on the shelf ─────────────────────────────────────
-- p_day: the start of today on the device, for what was sold today.
create or replace function public.pos_stock(p_day timestamptz default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.pos_stock_tally(p_day);
$$;

-- ── Owner: new counts ────────────────────────────────────────────────────────
-- p_rows: [{itemId, color, qty, note?}]. Each becomes that item's count from now.
create or replace function public.pos_stock_set(p_rows jsonb, p_day timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by    text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_now   jsonb := public.pos_stock_tally(null);
  v_row   jsonb;
  v_item  text;
  v_color text;
  v_qty   integer;
  v_left  integer;
begin
  if v_by in ('', 'feedback@gmail.com') then
    raise exception 'NOT_ALLOWED';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'STOCK_INVALID';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_item  := btrim(coalesce(v_row ->> 'itemId', ''));
    v_color := btrim(coalesce(v_row ->> 'color', ''));
    begin
      v_qty := (v_row ->> 'qty')::integer;
    exception when others then
      raise exception 'STOCK_INVALID';
    end;
    if v_item = '' or length(v_item) > 80 or length(v_color) > 40 or v_qty is null or v_qty not between 0 and 100000 then
      raise exception 'STOCK_INVALID';
    end if;

    select (e ->> 'left')::integer into v_left
      from jsonb_array_elements(v_now) as e
     where e ->> 'itemId' = v_item and e ->> 'color' = v_color;

    insert into public.pos_stock as p (item_id, color, counted, counted_at, note, history, updated_at)
    values (v_item, v_color, v_qty, now(), left(btrim(coalesce(v_row ->> 'note', '')), 300),
            jsonb_build_array(jsonb_build_object('at', now(), 'by', v_by, 'before', v_left, 'after', v_qty)), now())
    on conflict (item_id, color) do update
      set counted    = excluded.counted,
          counted_at = excluded.counted_at,
          note       = case when v_row ? 'note' then excluded.note else p.note end,
          history    = p.history || excluded.history,
          updated_at = excluded.updated_at;
  end loop;

  return public.pos_stock_tally(p_day);
end;
$$;

revoke all on function public.pos_stock(timestamptz)              from public;
revoke all on function public.pos_stock_set(jsonb, timestamptz)   from public, anon;
grant execute on function public.pos_stock(timestamptz)            to anon, authenticated;
grant execute on function public.pos_stock_set(jsonb, timestamptz) to authenticated;

-- ── The first counts ─────────────────────────────────────────────────────────
-- The stock moved to the winter market (گواستنەوەی کۆگا بازاری زستانە),
-- 30/11/2026 11:37 AM: 515 pieces. Sales from that moment on are taken off.
insert into public.pos_stock (item_id, color, counted, counted_at, note)
select v.item_id, v.color, v.qty, timestamptz '2026-11-30 11:37:00+03', v.note
  from (values
    ('v-400',   '',           4, ''),
    ('v-401',   '',           4, ''),
    ('v-402',   '',           2, ''),
    ('v-226',   '',           8, ''),
    ('v-510',   '',           3, ''),
    ('v-511',   '',           2, ''),
    ('v-512',   '',           2, ''),
    ('v-513',   '',           3, ''),
    ('v-514',   '',           3, ''),
    ('v-515',   '',           3, ''),
    ('v-517a',  '',           3, ''),
    ('v-518a',  '',           3, ''),
    ('v-519a',  '',           3, ''),
    ('v-200',   '',           6, ''),
    ('v-302',   'Black',      6, 'The transfer says 6 of V.302 without a colour.'),
    ('v-863',   'Black',      2, ''),
    ('v-863',   'White',      2, ''),
    ('v-801',   'Black',      8, ''),
    ('v-801',   'Beige',      8, ''),
    ('v-801',   'White',      8, ''),
    ('v-802',   'Black',      8, ''),
    ('v-802',   'Beige',      8, ''),
    ('v-803',   'Black',      6, ''),
    ('v-803',   'Beige',      6, ''),
    ('v-804',   'Black',      8, ''),
    ('v-805',   '',           8, ''),
    ('vmb01',   '',          16, ''),
    ('vmc03',   '',           8, ''),
    ('vmc04',   '',           8, ''),
    ('vmh01',   '',          16, ''),
    ('vmh04',   '',          12, ''),
    ('v-229',   '',           4, ''),
    ('v-308',   '',           6, ''),
    ('v-233',   'Black',     10, ''),
    ('v-233',   'Blue',      10, ''),
    ('v-233',   'Pink',      10, ''),
    ('v-233',   'White',     10, ''),
    ('v-807-a', '',           4, ''),
    ('v-900b',  '',           1, ''),
    ('v-228',   '',           4, ''),
    ('v-603',   '',           4, ''),
    ('v-232',   '',          20, ''),
    ('v-100',   'Black',      2, ''),
    ('v-100',   'Dark Grey',  2, ''),
    ('v-100',   'Light Grey', 2, ''),
    ('v-100',   'White',      2, ''),
    ('v-106',   'Grey',       2, ''),
    ('v-106',   'White',      2, ''),
    ('v-450',   '',           2, ''),
    ('v-306',   'Grey',       4, ''),
    ('v-306',   'Purple',     4, ''),
    ('v-307',   'Purple',     4, ''),
    ('v-307',   'Cream',      4, ''),
    ('v-309',   '',           6, ''),
    ('v-630',   '',           4, ''),
    ('v-231',   '',           4, ''),
    ('v-501',   '',           6, ''),
    ('v-502',   '',           6, ''),
    ('v-503',   '',           6, ''),
    ('v-507',   '',           8, ''),
    ('v-516',   '',           4, ''),
    ('v-517b',  '',           3, ''),
    ('v-518b',  '',           3, ''),
    ('v-519b',  '',           3, ''),
    ('v-625',   '',           4, ''),
    ('v-627',   '',           4, ''),
    ('v-628',   '',           4, ''),
    ('v-631',   '',           4, ''),
    ('v-632',   '',           4, ''),
    ('v-750',   '',           2, ''),
    ('v-751',   '',           2, ''),
    ('v-752',   '',           1, ''),
    ('v-753',   '',           1, ''),
    ('v-1101',  'Black',     10, ''),
    ('v-1101',  'White',     10, ''),
    ('v-520',   '',           2, ''),
    ('v-1001',  'Black',      4, ''),
    ('v-1001',  'Green',      4, ''),
    ('v-1001',  'Red',        4, ''),
    ('v-1002',  '',          12, 'In the transfer: V.1002 B 6, G 6.'),
    ('v-521',   'Grey',       2, ''),
    ('v-521',   'Black',      2, ''),
    ('v-522',   '',           4, ''),
    ('v-523',   '',           6, ''),
    ('v-525',   'Grey',       6, ''),
    ('v-525',   'Black',      6, ''),
    ('v-525',   'White',      6, ''),
    ('v-655',   'White',     20, ''),
    ('v-656',   'Black',     10, ''),
    ('v-657',   'Black',     10, ''),
    ('v-657',   'White',     10, ''),
    ('v-865',   '',           4, ''),
    ('v-866',   '',           4, '')
  ) as v(item_id, color, qty, note)
on conflict (item_id, color) do nothing;

-- Nescafé Dolce Gusto Lungo capsules, added to the till on 30/11/2026 at a
-- fixed 10,000 IQD: 40 boxes, counted from when this is run.
insert into public.pos_stock (item_id, color, counted, counted_at, note)
values ('dg-lungo', '', 40, now(), '')
on conflict (item_id, color) do nothing;

-- Stock transfer #96 (گواستنەوە #96) from the first warehouse to the winter
-- market, 01/12/2026 09:13 AM: 35 pieces, added to what is on the shelf. An
-- item with no count gets one from the transfer. An item with a count keeps it
-- with the pieces added, so what it sold since still comes off. A count the
-- owner made after the transfer already has these pieces and is left alone,
-- and the transfer is added once however often this is run.
with transfer (item_id, color, qty, note) as (
  values
    ('vpbj-01', '',       1, ''),
    ('v-302',   'Black', 30, 'Transfers #95 and #96 say 6 and 30 of V.302 without a colour.'),
    ('v-230',   '',       2, ''),
    ('v-225',   '',       2, '')
),
shelf as (
  select e ->> 'itemId' as item_id, e ->> 'color' as color, (e ->> 'left')::integer as left_now
    from jsonb_array_elements(public.pos_stock_tally(null)) as e
)
insert into public.pos_stock as p (item_id, color, counted, counted_at, note, history, updated_at)
select t.item_id, t.color, t.qty, timestamptz '2026-12-01 09:13:00+03', t.note,
       jsonb_build_array(jsonb_build_object('at', now(), 'by', 'transfer #96',
         'before', coalesce(s.left_now, 0), 'after', coalesce(s.left_now, 0) + t.qty)),
       now()
  from transfer as t
  left join shelf as s on s.item_id = t.item_id and s.color = t.color
on conflict (item_id, color) do update
   set counted    = p.counted + excluded.counted,
       note       = case when excluded.note = '' then p.note else excluded.note end,
       history    = p.history || excluded.history,
       updated_at = excluded.updated_at
 where p.counted_at < timestamptz '2026-12-01 09:13:00+03'
   and not p.history @> '[{"by": "transfer #96"}]'::jsonb;

notify pgrst, 'reload schema';
