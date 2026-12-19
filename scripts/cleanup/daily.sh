#!/usr/bin/env bash
# The daily cleanup (slice 2.2.2; .github/workflows/cleanup.yml, decided 2026-12-19).
# 1. cleanup_daily() deletes past hours' join-code tries and returns up to 1,000
#    proof-of-office paths older than 24 hours (unfinished applications, or no row).
# 2. Those files are deleted through the Storage API: a SQL delete is refused (it
#    would leave the file behind), and only a key that bypasses RLS may delete
#    another person's files.
# 3. forget_deleted_documents() drops the rows whose file is gone.
# Needs SUPABASE_URL and SUPABASE_SECRET_KEY. curl and the runner's own Node (for
# JSON) only: no npm install runs next to the secret key. Prints counts only, never paths.
set -euo pipefail

: "${SUPABASE_URL:?SUPABASE_URL is missing}"
: "${SUPABASE_SECRET_KEY:?SUPABASE_SECRET_KEY is missing}"
url=${SUPABASE_URL%/}

# JSON on stdin → the list of paths as a JSON array; its length.
paths_of() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s).map(r=>r.path))))'; }
length_of() { node -e 'console.log(JSON.parse(process.argv[1]).length)' "$1"; }

api() {
  curl -sS --fail-with-body --max-time 60 \
    -H "apikey: $SUPABASE_SECRET_KEY" -H "content-type: application/json" "$@"
}

deleted=0
# At most 20 rounds of 1,000: a Storage delete that keeps failing can't loop for ever.
for _ in $(seq 1 20); do
  paths=$(api -X POST "$url/rest/v1/rpc/cleanup_daily" -d '{}' | paths_of)
  count=$(length_of "$paths")
  [ "$count" -eq 0 ] && break
  api -X DELETE "$url/storage/v1/object/proof-of-office" -d "{\"prefixes\":$paths}" >/dev/null
  deleted=$((deleted + count))
  [ "$count" -lt 1000 ] && break
done

forgotten=$(api -X POST "$url/rest/v1/rpc/forget_deleted_documents" -d '{}')
echo "cleanup: $deleted file(s) deleted, $forgotten document row(s) forgotten, past join-code tries deleted"
