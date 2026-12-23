#!/bin/bash
# Starts a throwaway Postgres and PostgREST (what Supabase runs) for the tests, in a folder of its own.
# Usage: server.sh start DIR PORT | server.sh stop DIR. Needs Postgres 16 and a postgrest binary at $POSTGREST.
set -e
cmd=$1; dir=${2:?folder}; port=${3:-3999}; bin=/usr/lib/postgresql/16/bin
as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
if [ "$cmd" = start ]; then
  mkdir -p "$dir/run"; [ "$(id -u)" = 0 ] && chown -R postgres "$dir"
  as "$bin/initdb -D '$dir/data' -A trust -U postgres >/dev/null && $bin/pg_ctl -D '$dir/data' -o \"-k '$dir/run' -c listen_addresses= -p 5439\" -l '$dir/pg.log' -w start >/dev/null"
  psql -h "$dir/run" -p 5439 -U postgres -qc "create role anon nologin; create role authenticated nologin; create role authenticator login noinherit; grant anon, authenticated to authenticator; grant usage on schema public to anon, authenticated; alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant all on functions to anon, authenticated;"
  printf 'db-uri = "postgres://authenticator@/postgres?host=%s&port=5439"\ndb-schemas = "public"\ndb-anon-role = "anon"\nserver-port = %s\n' "$dir/run" "$port" > "$dir/rest.conf"
  nohup "${POSTGREST:?path to postgrest}" "$dir/rest.conf" > "$dir/rest.log" 2>&1 & echo $! > "$dir/rest.pid"
  for i in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep .1; done
else
  kill "$(cat "$dir/rest.pid")" 2>/dev/null || true
  as "$bin/pg_ctl -D '$dir/data' -m immediate stop >/dev/null"
fi
