#!/usr/bin/env bash
# The daily cleanup (slice 2.2.2; .github/workflows/cleanup.yml, decided 2026-12-19).
# 1. cleanup_daily() deletes past hours' join-code tries and join tickets and returns up to 1,000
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

# JSON on stdin (never argv: 1,000 paths are too long for a command line) → the list
# of paths as a JSON array; the length of a JSON array; its first item.
paths_of() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s).map(r=>r.path))))'; }
length_of() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).length))'; }
first_of() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.stringify(JSON.parse(s)[0] ?? null)))'; }

api() {
  curl -sS --fail-with-body --max-time 60 \
    -H "apikey: $SUPABASE_SECRET_KEY" -H "content-type: application/json" "$@"
}

deleted=0
previous_first=""
# At most 20 rounds of 1,000. A round that deletes nothing, or gets the same list again,
# stops the job with an error (the run goes red in Actions) instead of looping.
for _ in $(seq 1 20); do
  paths=$(api -X POST "$url/rest/v1/rpc/cleanup_daily" -d '{}' | paths_of)
  count=$(printf '%s' "$paths" | length_of)
  [ "$count" -eq 0 ] && break
  first=$(printf '%s' "$paths" | first_of)
  if [ "$first" = "$previous_first" ]; then
    echo "::error::cleanup: Storage returned the same files again; stopping after $deleted deleted"
    exit 1
  fi
  previous_first=$first
  removed=$(printf '{"prefixes":%s}' "$paths" \
    | api -X DELETE "$url/storage/v1/object/proof-of-office" --data-binary @- | length_of)
  if [ "$removed" -eq 0 ]; then
    echo "::error::cleanup: Storage deleted none of $count file(s); stopping after $deleted deleted"
    exit 1
  fi
  deleted=$((deleted + removed))
  [ "$count" -lt 1000 ] && break
done

forgotten=$(api -X POST "$url/rest/v1/rpc/forget_deleted_documents" -d '{}')
echo "cleanup: $deleted file(s) deleted, $forgotten document row(s) forgotten, past join-code tries and join tickets deleted"
