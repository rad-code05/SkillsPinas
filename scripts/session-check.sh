#!/usr/bin/env bash
# Start-of-session (and before-handoff) check of the whole setup, in one short report.
# Read-only: it fetches from GitHub and reads statuses, it never changes anything.
# Usage (Git Bash, repo root): bash scripts/session-check.sh   or   npm run session:check
set -uo pipefail

ok() { printf '  ok    %s\n' "$*"; }
warn() { printf '  WARN  %s\n' "$*"; }
section() { printf '\n%s\n' "$*"; }

git fetch -q --prune origin 2>/dev/null || warn "git fetch failed (offline?)"
main_sha=$(git rev-parse origin/main)
short=${main_sha:0:7}

section "Git (this checkout)"
branch=$(git branch --show-current)
ok "branch: ${branch:-detached} ($(git rev-parse --short HEAD))"
if [ -n "$branch" ] && [ "$branch" != main ]; then
  behind=$(git rev-list --count HEAD..origin/main)
  [ "$behind" -eq 0 ] && ok "up to date with main" || warn "$behind commit(s) behind main: rebase before opening a PR"
fi
dirty=$(git status --porcelain)
[ -z "$dirty" ] && ok "working tree clean" || { warn "uncommitted files:"; echo "$dirty" | sed 's/^/        /'; }
temp=$(git grep -l -i -e "TEMPORARY (design-checker)" -e "delete after use" -- e2e src 2>/dev/null || true)
[ -z "$temp" ] && ok "no temporary files tracked" || warn "temporary files tracked: $temp"
gone=$(git branch -vv | grep ': gone]' | awk '{print $1}' | tr '\n' ' ')
[ -z "$gone" ] || warn "local branches already merged (remote gone): $gone"
worktrees=$(git worktree list | tail -n +2)
[ -z "$worktrees" ] || warn "extra worktrees: $(echo "$worktrees" | awk '{print $1}' | tr '\n' ' ')"
[ -f HANDOFF.md ] && ok "HANDOFF.md present (local only): read it" || warn "no HANDOFF.md"

section "Pull requests"
prs=$(gh pr list --state open --json number,title,mergeStateStatus,headRefName \
  --jq '.[] | "#\(.number) \(.mergeStateStatus) \(.headRefName): \(.title)"')
if [ -z "$prs" ]; then ok "none open"; else
  n=$(echo "$prs" | wc -l)
  [ "$n" -gt 1 ] && warn "$n PRs open: merge one before the next to avoid rebases"
  while IFS= read -r p; do case "$p" in *" CLEAN "*|*" UNSTABLE "*|*" BLOCKED "*) ok "$p";; *) warn "$p";; esac; done <<< "$prs"
fi

section "main ($short)"
checks=$(gh api "repos/{owner}/{repo}/commits/$main_sha/check-runs" --jq \
  '[.check_runs[] | select(.name != "ZAP baseline (report-only)") | .conclusion // "running"] | group_by(.) | map("\(.[0])=\(length)") | join(" ")')
case "$checks" in *failure*|*cancelled*|*timed_out*) warn "CI: $checks";; *running*) warn "CI still running: $checks";; *) ok "CI: $checks";; esac
vercel=$(gh api "repos/{owner}/{repo}/commits/$main_sha/status" --jq '[.statuses[] | select(.context == "Vercel") | .state] | first // "none"')
[ "$vercel" = success ] && ok "Vercel production deploy of $short: success" || warn "Vercel production deploy of $short: $vercel (none = Vercel missed the push: redeploy in the dashboard)"
db=$(gh run list --workflow db-deploy.yml --branch main --limit 1 --json conclusion,headSha,createdAt \
  --jq '.[0] | "\(.conclusion // "running") on \(.headSha[0:7]) \(.createdAt[0:16])"')
case "$db" in success*) ok "last db-deploy: $db";; "") ok "no db-deploy run yet";; *) warn "last db-deploy: $db";; esac

section "Local services"
if docker info >/dev/null 2>&1; then ok "Docker running"; else warn "Docker not running"; fi
if npx supabase status >/dev/null 2>&1; then ok "local Supabase stack running"; else warn "local Supabase stack stopped: npx supabase start -x studio,imgproxy,storage-api,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta"; fi
if curl -s -o /dev/null -m 2 http://localhost:3000; then warn "something is serving on port 3000 (another session's app or test run?)"; else ok "port 3000 free"; fi
