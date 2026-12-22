#!/usr/bin/env bash
# CI only (ci.yml and e2e-full.yml): the local Supabase stack's URL and keys for the
# build and the e2e tests, written to $GITHUB_ENV. Well-known local defaults, masked anyway.
set -euo pipefail
npx supabase status -o json > "$RUNNER_TEMP/supabase.json"
secret=$(jq -r .SECRET_KEY "$RUNNER_TEMP/supabase.json")
echo "::add-mask::$secret"
{
  echo "NEXT_PUBLIC_SUPABASE_URL=$(jq -r .API_URL "$RUNNER_TEMP/supabase.json")"
  echo "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(jq -r .PUBLISHABLE_KEY "$RUNNER_TEMP/supabase.json")"
  echo "SUPABASE_SECRET_KEY=$secret"
} >> "$GITHUB_ENV"
rm "$RUNNER_TEMP/supabase.json"
