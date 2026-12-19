#!/usr/bin/env bash
# Runs scripts/cleanup/daily.sh against the LOCAL Supabase stack (with Storage) and
# checks it: a file older than 24 hours with no row is deleted, a fresh one is kept,
# and past hours' join-code tries go. CI runs it in the e2e job; locally:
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

folder="ffffffff-0000-4000-8000-$(printf '%012d' $((RANDOM * RANDOM)))"
old="$folder/id-00000000-0000-4000-8000-000000000001.jpg"
new="$folder/id-00000000-0000-4000-8000-000000000002.jpg"
for path in "$old" "$new"; do
  printf '\xff\xd8\xff\xe0' | curl -sS --fail-with-body -X POST "$SUPABASE_URL/storage/v1/object/proof-of-office/$path" \
    -H "apikey: $SUPABASE_SECRET_KEY" -H "content-type: image/jpeg" --data-binary @- >/dev/null
done
sql "update storage.objects set created_at = now() - interval '25 hours' where bucket_id = 'proof-of-office' and name = '$old'"
sql "insert into app.join_code_tries (bucket, hour, tries) values ('$(printf 'e%.0s' {1..64})', date_trunc('hour', now()) - interval '2 hours', 1) on conflict do nothing"

bash scripts/cleanup/daily.sh

fail=0
[ "$(sql "select count(*) from storage.objects where bucket_id = 'proof-of-office' and name = '$old'")" = 0 ] \
  || { echo "FAIL: the old file is still there"; fail=1; }
[ "$(sql "select count(*) from storage.objects where bucket_id = 'proof-of-office' and name = '$new'")" = 1 ] \
  || { echo "FAIL: the fresh file was deleted"; fail=1; }
[ "$(sql "select count(*) from app.join_code_tries where hour < date_trunc('hour', now())")" = 0 ] \
  || { echo "FAIL: past join-code tries remain"; fail=1; }

# Tidy up the fresh file (through the API).
curl -sS --fail-with-body -X DELETE "$SUPABASE_URL/storage/v1/object/proof-of-office" \
  -H "apikey: $SUPABASE_SECRET_KEY" -H "content-type: application/json" -d "{\"prefixes\":[\"$new\"]}" >/dev/null
[ "$fail" = 0 ] && echo "daily.test: ok"
exit "$fail"
