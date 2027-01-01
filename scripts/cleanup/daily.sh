#!/usr/bin/env bash
# The daily cleanup (slice 2.2.2; .github/workflows/cleanup.yml, decided 2026-12-19).
# Since slice P.1.1: cleanup_daily() deletes product events older than 13 months
# (docs/phases/phase-pivot.md section 7) and returns how many. The Storage step
# (deleting unfinished uploads through the Storage API) comes back with P.3's worker
# documents, from the archive/barangay-v1 tag.
# Needs SUPABASE_URL and SUPABASE_SECRET_KEY. curl only: no npm install runs next to
# the secret key. Prints a count only.
set -euo pipefail

: "${SUPABASE_URL:?SUPABASE_URL is missing}"
: "${SUPABASE_SECRET_KEY:?SUPABASE_SECRET_KEY is missing}"
url=${SUPABASE_URL%/}

deleted=$(curl -sS --fail-with-body --max-time 60 -X POST "$url/rest/v1/rpc/cleanup_daily" \
  -H "apikey: $SUPABASE_SECRET_KEY" -H "content-type: application/json" -d '{}')
case "$deleted" in
  ''|*[!0-9]*) echo "::error::cleanup: unexpected answer from cleanup_daily"; exit 1 ;;
esac
echo "cleanup: $deleted event(s) older than 13 months deleted"
