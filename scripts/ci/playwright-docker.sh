#!/usr/bin/env bash
# CI only (ci.yml and e2e-full.yml): runs `npm run e2e` in the official Playwright
# image. It ships Chromium and its system packages, so CI never waits on the Ubuntu
# apt mirror (it hung for 20 min on 2026-12-08). Keep the tag in step with
# @playwright/test in package.json. Host network: the tests reach the Supabase stack
# on 127.0.0.1. Same path as on the runner (the build in .next holds absolute
# paths); the runner's Node (setup-node) is mounted so the app runs on the pinned
# version. E2E_SCOPE picks the projects (playwright.config.ts).
set -euo pipefail
node_home=$(dirname "$(dirname "$(command -v node)")")
docker run --rm --network host --user "$(id -u):$(id -g)" \
  -v "$PWD:$PWD" -w "$PWD" \
  -v "$node_home:$node_home:ro" \
  -e PATH="$node_home/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
  -e HOME=/tmp -e CI -e E2E_SCOPE \
  -e NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY -e CLERK_SECRET_KEY \
  -e NEXT_PUBLIC_SUPABASE_URL -e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY -e SUPABASE_SECRET_KEY -e IP_HASH_KEY \
  mcr.microsoft.com/playwright:v1.65.2-noble@sha256:d25b33f3d4d72b7cdc149823ebe8ced8df5d9cd2ceb543cfc92e1bfac071d2e5 \
  npm run e2e
