#!/usr/bin/env bash
# Spustí dočasný PostgreSQL, aplikuje migrácie a spustí testy prístupových práv.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
DATA=$(mktemp -d)
PORT=${TEST_PG_PORT:-54329}
chown -R postgres "$DATA" 2>/dev/null || true
RUN="runuser -u postgres --"
[ "$(id -u)" != "0" ] && RUN=""
$RUN "$PGBIN/initdb" -D "$DATA" -U postgres -A trust >/dev/null
$RUN "$PGBIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp -c timezone=Europe/Bratislava" -l "$DATA/log" start >/dev/null
trap '$RUN "$PGBIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null; rm -rf "$DATA"' EXIT
PSQL="psql -q -v ON_ERROR_STOP=1 -h /tmp -p $PORT -U postgres -d postgres"
$PSQL -f test/db/supabase-shim.sql
$PSQL -f supabase/setup.sql   # ten istý súbor, ktorý sa vkladá do Supabase
# prvý registrovaný účet (bez akýchkoľvek údajov) sa stane trénerom
$PSQL -c "do \$\$ declare v uuid; r text; begin
  if public.trainer_exists() then raise exception 'trainer_exists má byť false'; end if;
  insert into auth.users (email) values ('prvy@test.sk') returning id into v;
  select role into r from public.profiles where id = v;
  if r <> 'trainer' then raise exception 'prvý účet nie je tréner: %', r; end if;
  delete from auth.users where id = v; delete from public.profiles where id = v;
  raise notice 'OK: prvý účet = tréner';
end \$\$;"
TEST_DATABASE_URL="postgres://postgres@localhost:$PORT/postgres" npx vitest run --config vitest.db.config.ts
