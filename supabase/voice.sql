-- Employee voice (/voice/<room>)
--
-- The owner makes a room for a meeting at /rozhadmin/voice and sends its link.
-- Whoever has the link writes their points about the company: no sign-in, no
-- name. The owner reads them on the same private page.
--
-- Nothing that says who wrote a point is kept: no name, phone, account or
-- device, and only the DAY it was written, never the time. Points sent
-- together are not tied to each other either.
--
-- The tables are closed to everybody. The link reaches them only through
-- voice_room and voice_send, and neither can read a point back.
--
-- Run once in the Supabase SQL editor. Safe to run again — run the whole file
-- again after it changes.

-- Stops here, changing nothing, when the owner's login below does not exist:
-- the rooms would then be closed to everybody.
do $$
begin
  if not exists (select 1 from auth.users where lower(email) = 'vioadmin@gmail.com') then
    raise exception 'There is no login vioadmin@gmail.com. The logins are: %',
      (select string_agg(email, ', ') from auth.users);
  end if;
end;
$$;

-- ── Tables ───────────────────────────────────────────────────────────────────
create table if not exists public.voice_rooms (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (btrim(title) <> '' and length(title) <= 120),
  -- Shown to the employees above the form.
  question   text not null default '' check (length(question) <= 1000),
  -- Closed: the link says so and takes no more points.
  is_open    boolean not null default true,
  created_at timestamptz not null default now()
);

-- Do not add who, from where, or what time to this table: the page promises
-- the employees that none of it is saved.
create table if not exists public.voice_points (
  -- Made at random by the page, so sending twice never saves twice.
  id         uuid primary key,
  room_id    uuid not null references public.voice_rooms(id) on delete cascade,
  -- '' when the employee did not say.
  kind       text not null default '' check (kind in ('', 'problem', 'idea', 'good')),
  body       text not null check (btrim(body) <> '' and length(body) <= 2000),
  written_on date not null default ((now() at time zone 'Asia/Baghdad')::date)
);

create index if not exists voice_points_room_idx on public.voice_points (room_id);

alter table public.voice_rooms  enable row level security;
alter table public.voice_points enable row level security;
revoke all on public.voice_rooms  from anon, authenticated;
revoke all on public.voice_points from anon, authenticated;

-- ── Who may see and manage the rooms ─────────────────────────────────────────
-- Only this login. It is the one supervisors sign in with at /VioAdmin, so
-- between them and the points stands the owner password of the page, which
-- hides the page and does not guard the database. For a real lock, make a login
-- of the owner's own (Authentication -> Users), put its email here and in the
-- check at the top (small letters), and run this file again.
create or replace function public.voice_can_read()
returns boolean
language sql
stable
set search_path = ''
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'vioadmin@gmail.com';
$$;

-- ── The employee's link ──────────────────────────────────────────────────────
-- What the page shows above the form; null when there is no such room.
create or replace function public.voice_room(p_room uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('title', r.title, 'question', r.question, 'open', r.is_open)
    from public.voice_rooms as r
   where r.id = p_room;
$$;

-- p_points: [{id, kind, body}]
create or replace function public.voice_send(p_room uuid, p_points jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open boolean;
begin
  -- Locked, so two sends at once cannot both slip under the limit below.
  select r.is_open into v_open from public.voice_rooms as r where r.id = p_room for update;
  if v_open is null then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if not v_open then
    raise exception 'ROOM_CLOSED';
  end if;
  if jsonb_typeof(p_points) is distinct from 'array' or jsonb_array_length(p_points) not between 1 and 50 then
    raise exception 'POINTS_INVALID';
  end if;
  -- The link has no sign-in: a room cannot be filled without end.
  if (select count(*) from public.voice_points as v where v.room_id = p_room) >= 3000 then
    raise exception 'ROOM_FULL';
  end if;

  insert into public.voice_points (id, room_id, kind, body)
  select (p ->> 'id')::uuid,
         p_room,
         case when p ->> 'kind' in ('problem', 'idea', 'good') then p ->> 'kind' else '' end,
         left(btrim(p ->> 'body'), 2000)
    from jsonb_array_elements(p_points) as p
   where btrim(coalesce(p ->> 'body', '')) <> ''
  on conflict (id) do nothing;
end;
$$;

-- ── The owner's page ─────────────────────────────────────────────────────────
create or replace function public.voice_rooms_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.voice_can_read() then
    raise exception 'NOT_ALLOWED';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object(
              'id', r.id,
              'title', r.title,
              'question', r.question,
              'open', r.is_open,
              'createdAt', r.created_at,
              'points', (select count(*) from public.voice_points as v where v.room_id = r.id))
            order by r.created_at desc)
       from public.voice_rooms as r),
    '[]'::jsonb);
end;
$$;

-- Newest day first; inside a day the order is random (by id), so it does not
-- give away who wrote first or which points came together.
create or replace function public.voice_points_list(p_room uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.voice_can_read() then
    raise exception 'NOT_ALLOWED';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'body', v.body, 'day', v.written_on)
                      order by v.written_on desc, v.id)
       from public.voice_points as v
      where v.room_id = p_room),
    '[]'::jsonb);
end;
$$;

-- Makes the room, or changes the one with this id.
create or replace function public.voice_save_room(p_id uuid, p_title text, p_question text, p_open boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.voice_can_read() then
    raise exception 'NOT_ALLOWED';
  end if;
  insert into public.voice_rooms (id, title, question, is_open)
  values (p_id, btrim(p_title), btrim(coalesce(p_question, '')), p_open)
  on conflict (id) do update
     set title = excluded.title, question = excluded.question, is_open = excluded.is_open;
end;
$$;

-- Its points go with it.
create or replace function public.voice_delete_room(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.voice_can_read() then
    raise exception 'NOT_ALLOWED';
  end if;
  delete from public.voice_rooms where id = p_id;
end;
$$;

create or replace function public.voice_delete_point(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.voice_can_read() then
    raise exception 'NOT_ALLOWED';
  end if;
  delete from public.voice_points where id = p_id;
end;
$$;

-- ── Who may call what ────────────────────────────────────────────────────────
revoke all on function public.voice_can_read()                             from public, anon;
revoke all on function public.voice_room(uuid)                             from public;
revoke all on function public.voice_send(uuid, jsonb)                      from public;
revoke all on function public.voice_rooms_list()                           from public, anon;
revoke all on function public.voice_points_list(uuid)                      from public, anon;
revoke all on function public.voice_save_room(uuid, text, text, boolean)   from public, anon;
revoke all on function public.voice_delete_room(uuid)                      from public, anon;
revoke all on function public.voice_delete_point(uuid)                     from public, anon;

grant execute on function public.voice_room(uuid)                           to anon, authenticated;
grant execute on function public.voice_send(uuid, jsonb)                    to anon, authenticated;
grant execute on function public.voice_rooms_list()                         to authenticated;
grant execute on function public.voice_points_list(uuid)                    to authenticated;
grant execute on function public.voice_save_room(uuid, text, text, boolean) to authenticated;
grant execute on function public.voice_delete_room(uuid)                    to authenticated;
grant execute on function public.voice_delete_point(uuid)                   to authenticated;

notify pgrst, 'reload schema';
