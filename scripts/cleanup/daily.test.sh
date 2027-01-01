#!/usr/bin/env bash
# Runs scripts/cleanup/daily.sh against the LOCAL Supabase stack and checks it: an
# event older than 13 months is deleted, a newer one is kept. CI runs it in the e2e
# job; locally:
#   bash scripts/cleanup/daily.test.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

status=$(npx supabase status -o json 2>/dev/null)
field() { node -e 'console.log(JSON.parse(process.argv[1])[process.argv[2]])' "$status" "$1"; }
export SUPABASE_URL=$(field API_URL)
export SUPABASE_SECRET_KEY=$(field SECRET_KEY)
db_url=$(field DB_URL)
case "$SUPABASE_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo "local stack only" >&2; exit 1 ;; esac

# psql if installed (CI), else the local database container (Windows).
sql() {
  if command -v psql >/dev/null 2>&1; then
    psql "$db_url" -tAq -v ON_ERROR_STOP=1 -c "$1"
  else
    container=$(docker ps --filter publish=55322 --format '{{.Names}}' | head -1)
    docker exec "$container" psql -U postgres -tAq -v ON_ERROR_STOP=1 -c "$1"
  fi
}

# Two events this test can recognise by their count (a value real events never reach).
marker=$((900000 + RANDOM))
old=$(sql "insert into public.events (at, kind, count) values (now() - interval '13 months 1 day', 'sign_up', $marker) returning id")
new=$(sql "insert into public.events (at, kind, count) values (now() - interval '12 months', 'sign_up', $marker) returning id")

bash scripts/cleanup/daily.sh

fail=0
[ "$(sql "select count(*) from public.events where id = $old")" = 0 ] \
  || { echo "FAIL: the event older than 13 months is still there"; fail=1; }
[ "$(sql "select count(*) from public.events where id = $new")" = 1 ] \
  || { echo "FAIL: the newer event was deleted"; fail=1; }

# Tidy up.
sql "delete from public.events where count = $marker" >/dev/null
[ "$fail" = 0 ] && echo "daily.test: ok"
exit "$fail"
