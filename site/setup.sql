-- Flip 7 scorekeeper. Paste all of this into Supabase's SQL Editor and press Run.
-- Safe to run again: it never deletes scores. Running it from another phone's copy moves the
-- scorekeeping to that phone, and the old phone stops being able to read or change anything.

-- The tables sit in a schema of their own that the web address can't reach at all.
create schema if not exists flip7;
create table if not exists flip7.book (
  one boolean primary key default true check (one),
  key_hash text not null,                    -- the scorekeeper phone's key, hashed
  tz text not null default 'UTC',            -- where the phone is, so codes stop at 4 AM there
  rev bigint not null default 0,
  shown jsonb,                               -- what people who scan the code see
  shown_rev bigint not null default 0
);
create table if not exists flip7.docs (path text primary key, body jsonb, u bigint not null default 0, rev bigint not null);
create index if not exists docs_rev on flip7.docs (rev);
-- One row for each QR code shown: the code hashed, and when it stops working.
create table if not exists flip7.codes (code_hash text primary key, until timestamptz not null);
-- Added later: all-time stats and entering your own score can each be switched on or off, and a TV has its own code.
alter table flip7.book add column if not exists more jsonb;                             -- the all-time part
alter table flip7.book add column if not exists see_all boolean not null default true;  -- shown to people who scan?
alter table flip7.book add column if not exists self boolean not null default false;    -- may they enter their own score?
alter table flip7.codes add column if not exists tv boolean not null default false;
-- Which phone is entering for which player tonight, and scores sent in that the scorekeeper's phone hasn't picked up.
create table if not exists flip7.seats (pid text primary key, by_hash text not null, until timestamptz not null);
create table if not exists flip7.sent (pid text primary key, game text not null, round int not null, body jsonb not null, n bigserial);
alter table flip7.book enable row level security;
alter table flip7.docs enable row level security;
alter table flip7.codes enable row level security;
alter table flip7.seats enable row level security;
alter table flip7.sent enable row level security;
revoke all on schema flip7 from public, anon, authenticated;
revoke all on all tables in schema flip7 from public, anon, authenticated;

insert into flip7.book (key_hash) values ('{{KEY_HASH}}')
on conflict (one) do update set key_hash = excluded.key_hash;

create or replace function flip7.hash(p text) returns text
language sql immutable set search_path = '' as $f$ select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex') $f$;
-- Only this phone's key opens the scorebook.
create or replace function flip7.mine(p_key text) returns boolean
language sql stable set search_path = '' as $f$ select exists (select 1 from flip7.book where key_hash = flip7.hash(p_key)) $f$;

-- Scorekeeper: everything changed since p_since.
create or replace function public.f7_sync(p_key text, p_since bigint default 0, p_tz text default null) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  if p_tz is not null then
    begin
      perform now() at time zone p_tz;
      update flip7.book set tz = p_tz where tz <> p_tz;
    exception when others then null; -- a time zone this server doesn't know: keep the last one
    end;
  end if;
  return (select jsonb_build_object('ok', true, 'ver', 2, 'rev', b.rev,
    'docs', coalesce((select jsonb_agg(jsonb_build_object('p', d.path, 'b', d.body) order by d.rev) from flip7.docs d where d.rev > coalesce(p_since, 0)), '[]'::jsonb))
    from flip7.book b);
end $f$;

-- Scorekeeper: save one thing, or remove it (p_body null). An edit older than what's saved is not taken.
create or replace function public.f7_put(p_key text, p_path text, p_body jsonb, p_u bigint) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare r bigint; had bigint; b jsonb := nullif(p_body, 'null'::jsonb);
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  if coalesce(p_path, '') !~ '^(players|games|settings)/[A-Za-z0-9_-]{1,64}$' or length(b::text) > 500000 then
    return jsonb_build_object('ok', false, 'why', 'bad');
  end if;
  update flip7.book set rev = rev + 1 where one returning rev into r; -- also makes saves wait their turn
  select u into had from flip7.docs where path = p_path;
  if had > coalesce(p_u, 0) then return jsonb_build_object('ok', true, 'newer', true, 'rev', r); end if;
  insert into flip7.docs (path, body, u, rev) values (p_path, b, coalesce(p_u, 0), r)
  on conflict (path) do update set body = excluded.body, u = excluded.u, rev = excluded.rev;
  return jsonb_build_object('ok', true, 'rev', r);
end $f$;

-- Scorekeeper: what people who scan the code get to see. p_more is the all-time part, sent on only if p_all is on.
drop function if exists public.f7_share(text, jsonb);
create or replace function public.f7_share(p_key text, p_shown jsonb, p_more jsonb default null, p_all boolean default true, p_self boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  if length(p_shown::text) + coalesce(length(p_more::text), 0) > 2000000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  update flip7.book set shown = p_shown, more = p_more, see_all = coalesce(p_all, true), self = coalesce(p_self, false), shown_rev = shown_rev + 1 where one;
  -- Switching it off also forgets who picked which name.
  if not coalesce(p_self, false) then delete from flip7.seats where true; delete from flip7.sent where true; end if;
  return jsonb_build_object('ok', true);
end $f$;

-- Scorekeeper: a new random code, good until the next 4 AM. Codes already given out keep working.
-- A TV's code always gets the all-time part and can't enter scores. The code the TV puts on its screen is an
-- ordinary one worked out from its own, which can't be worked back.
drop function if exists public.f7_newcode(text);
create or replace function public.f7_newcode(p_key text, p_tv boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare c text; t timestamptz;
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  c := substr(flip7.hash(gen_random_uuid()::text || gen_random_uuid()::text), 1, 20);
  select ((((now() at time zone tz) - interval '4 hours')::date + 1)::timestamp + interval '4 hours') at time zone tz into t from flip7.book;
  delete from flip7.codes where until <= now();
  insert into flip7.codes (code_hash, until, tv) values (flip7.hash(c), t, coalesce(p_tv, false));
  if p_tv then insert into flip7.codes (code_hash, until) values (flip7.hash(substr(flip7.hash(c || 'scan'), 1, 20)), t); end if;
  return jsonb_build_object('ok', true, 'code', c, 'until', (extract(epoch from t) * 1000)::bigint);
end $f$;

-- Scorekeeper: every code given out so far stops working now.
create or replace function public.f7_stopcodes(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  delete from flip7.codes where true;
  delete from flip7.seats where true;
  delete from flip7.sent where true;
  return jsonb_build_object('ok', true);
end $f$;

-- Scorekeeper: scores people have sent in. p_done are the ones already picked up, which are cleared away.
create or replace function public.f7_inbox(p_key text, p_done bigint[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  delete from flip7.sent where n = any(p_done);
  return jsonb_build_object('ok', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('n', s.n, 'pid', s.pid, 'game', s.game, 'round', s.round, 'body', s.body) order by s.n) from flip7.sent s), '[]'::jsonb));
end $f$;

-- Anyone with a code that's still good: look. p_have is the copy they already hold, so nothing is sent twice.
create or replace function public.f7_view(p_code text, p_have bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare b flip7.book; c flip7.codes;
begin
  select * into c from flip7.codes where code_hash = flip7.hash(p_code) and until > now();
  if c.until is null then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  select * into b from flip7.book;
  if p_have = b.shown_rev then return jsonb_build_object('ok', true, 'rev', b.shown_rev); end if;
  return jsonb_build_object('ok', true, 'rev', b.shown_rev, 'until', (extract(epoch from c.until) * 1000)::bigint,
    'shown', b.shown || case when b.see_all or c.tv then coalesce(b.more, '{}'::jsonb) else '{}'::jsonb end || jsonb_build_object('self', b.self, 'tv', c.tv));
end $f$;

-- Someone who scanned says which player they are (or null for none), so two phones don't enter for the same person.
-- p_me is a random name their phone made up for itself. Only while the scorekeeper has this switched on.
create or replace function public.f7_sit(p_code text, p_me text, p_pid text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare t timestamptz; me text := flip7.hash(p_me);
begin
  select until into t from flip7.codes where code_hash = flip7.hash(p_code) and until > now() and not tv;
  if t is null then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  if not (select self from flip7.book) then return jsonb_build_object('ok', false, 'why', 'off'); end if;
  if coalesce(length(p_me), 0) not between 16 and 64 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  delete from flip7.seats where until <= now() or (by_hash = me and pid is distinct from p_pid);
  if p_pid is null then return jsonb_build_object('ok', true); end if;
  if not exists (select 1 from flip7.docs where path = 'players/' || p_pid and body is not null) then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  insert into flip7.seats as s values (p_pid, me, t) on conflict (pid) do update set until = excluded.until where s.by_hash = excluded.by_hash;
  if not found then return jsonb_build_object('ok', false, 'why', 'taken'); end if;
  return jsonb_build_object('ok', true);
end $f$;

-- Their score for the round being played. It waits here for the scorekeeper's phone, which checks it and has the last word.
create or replace function public.f7_enter(p_code text, p_me text, p_pid text, p_game text, p_round int, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare r jsonb; g jsonb; k bigint;
begin
  if p_pid is null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  r := public.f7_sit(p_code, p_me, p_pid);
  if not (r->>'ok')::boolean then return r; end if;
  if jsonb_typeof(p_entry) is distinct from 'object' or length(p_entry::text) > 1000 or p_round is null then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  select body into g from flip7.docs where path = 'games/' || p_game;
  if g is null or g->>'status' is distinct from 'active' or not (g->'ids') ? p_pid or p_round < jsonb_array_length(g->'rounds') then
    return jsonb_build_object('ok', false, 'why', 'late');
  end if;
  if p_round > jsonb_array_length(g->'rounds') then return jsonb_build_object('ok', false, 'why', 'wait'); end if;
  if coalesce(g->'draft', '{}'::jsonb) ? p_pid and not (g->'draft'->p_pid) ? 'me' then return jsonb_build_object('ok', false, 'why', 'theirs'); end if;
  insert into flip7.sent (pid, game, round, body) values (p_pid, p_game, p_round, p_entry)
  on conflict (pid) do update set game = excluded.game, round = excluded.round, body = excluded.body, n = excluded.n returning n into k;
  return jsonb_build_object('ok', true, 'n', k);
end $f$;

revoke all on all functions in schema flip7 from public, anon, authenticated;
revoke all on function public.f7_sync(text, bigint, text), public.f7_put(text, text, jsonb, bigint), public.f7_share(text, jsonb, jsonb, boolean, boolean), public.f7_newcode(text, boolean), public.f7_stopcodes(text), public.f7_inbox(text, bigint[]), public.f7_view(text, bigint), public.f7_sit(text, text, text), public.f7_enter(text, text, text, text, int, jsonb) from public;
grant execute on function public.f7_sync(text, bigint, text), public.f7_put(text, text, jsonb, bigint), public.f7_share(text, jsonb, jsonb, boolean, boolean), public.f7_newcode(text, boolean), public.f7_stopcodes(text), public.f7_inbox(text, bigint[]), public.f7_view(text, bigint), public.f7_sit(text, text, text), public.f7_enter(text, text, text, text, int, jsonb) to anon;
notify pgrst, 'reload schema';
