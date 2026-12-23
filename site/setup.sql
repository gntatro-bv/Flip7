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
alter table flip7.book enable row level security;
alter table flip7.docs enable row level security;
alter table flip7.codes enable row level security;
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
  return (select jsonb_build_object('ok', true, 'rev', b.rev,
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

-- Scorekeeper: what people who scan the code get to see.
create or replace function public.f7_share(p_key text, p_shown jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  if length(p_shown::text) > 2000000 then return jsonb_build_object('ok', false, 'why', 'bad'); end if;
  update flip7.book set shown = p_shown, shown_rev = shown_rev + 1 where one;
  return jsonb_build_object('ok', true);
end $f$;

-- Scorekeeper: a new random code, good until the next 4 AM. Codes already given out keep working.
create or replace function public.f7_newcode(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare c text; t timestamptz;
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  c := substr(flip7.hash(gen_random_uuid()::text || gen_random_uuid()::text), 1, 20);
  select ((((now() at time zone tz) - interval '4 hours')::date + 1)::timestamp + interval '4 hours') at time zone tz into t from flip7.book;
  delete from flip7.codes where until <= now();
  insert into flip7.codes values (flip7.hash(c), t);
  return jsonb_build_object('ok', true, 'code', c, 'until', (extract(epoch from t) * 1000)::bigint);
end $f$;

-- Scorekeeper: every code given out so far stops working now.
create or replace function public.f7_stopcodes(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  if not flip7.mine(p_key) then return jsonb_build_object('ok', false, 'why', 'key'); end if;
  delete from flip7.codes where true;
  return jsonb_build_object('ok', true);
end $f$;

-- Anyone with a code that's still good: look only. p_have is the copy they already hold, so nothing is sent twice.
create or replace function public.f7_view(p_code text, p_have bigint default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare b flip7.book; t timestamptz;
begin
  select until into t from flip7.codes where code_hash = flip7.hash(p_code) and until > now();
  if t is null then return jsonb_build_object('ok', false, 'why', 'old'); end if;
  select * into b from flip7.book;
  if p_have = b.shown_rev then return jsonb_build_object('ok', true, 'rev', b.shown_rev); end if;
  return jsonb_build_object('ok', true, 'rev', b.shown_rev, 'until', (extract(epoch from t) * 1000)::bigint, 'shown', b.shown);
end $f$;

revoke all on all functions in schema flip7 from public, anon, authenticated;
revoke all on function public.f7_sync(text, bigint, text), public.f7_put(text, text, jsonb, bigint), public.f7_share(text, jsonb), public.f7_newcode(text), public.f7_stopcodes(text), public.f7_view(text, bigint) from public;
grant execute on function public.f7_sync(text, bigint, text), public.f7_put(text, text, jsonb, bigint), public.f7_share(text, jsonb), public.f7_newcode(text), public.f7_stopcodes(text), public.f7_view(text, bigint) to anon;
notify pgrst, 'reload schema';
