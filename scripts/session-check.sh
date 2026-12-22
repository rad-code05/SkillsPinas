#!/usr/bin/env bash
# Start-of-session (and before-handoff) check of the whole setup, in one short report.
# Read-only: it fetches from GitHub and reads statuses, it never changes anything.
# Usage (Git Bash, repo root): bash scripts/session-check.sh   or   npm run session:check
set -uo pipefail

ok() { printf '  ok    %s\n' "$*"; }
warn() { printf '  WARN  %s\n' "$*"; }
section() { printf '\n%s\n' "$*"; }

# The main checkout (first worktree): the local Supabase stack is named after its folder.
main_wt=$(git worktree list --porcelain | awk '/^worktree /{print substr($0, 10); exit}')
here=$(git rev-parse --show-toplevel)

section "Connections"
if git fetch -q --prune origin 2>/dev/null; then ok "git fetch"; else warn "git fetch failed (offline?): everything below compares with an old origin/main"; fi
if gh auth status >/dev/null 2>&1; then gh_ok=1; ok "gh signed in"; else gh_ok=0; warn "gh not signed in or offline: pull requests and main's checks are not checked (gh auth login)"; fi
main_sha=$(git rev-parse origin/main)
short=${main_sha:0:7}

section "Git (this checkout)"
branch=$(git branch --show-current)
ok "branch: ${branch:-detached} ($(git rev-parse --short HEAD))"
if [ -n "$branch" ] && [ "$branch" != main ]; then
  behind=$(git rev-list --count HEAD..origin/main)
  [ "$behind" -eq 0 ] && ok "up to date with main" || warn "$behind commit(s) behind main: rebase before opening a PR"
elif [ "$branch" = main ]; then
  behind=$(git rev-list --count main..origin/main)
  [ "$behind" -eq 0 ] && ok "local main matches origin/main" || warn "local main is $behind commit(s) behind origin/main: git pull --ff-only"
fi
dirty=$(git status --porcelain)
[ -z "$dirty" ] && ok "working tree clean" || { warn "uncommitted files:"; echo "$dirty" | sed 's/^/        /'; }
temp=$(git grep -l -i -e "TEMPORARY (design-checker)" -e "delete after use" -- e2e src 2>/dev/null || true)
caches=$(git ls-files -- '*.pyc' '*/__pycache__/*' '*.tsbuildinfo' | tr '\n' ' ')
temp=$(printf '%s\n' "$temp" "$caches" | sed '/^ *$/d' | tr '\n' ' ' | sed 's/ *$//')  # one line, empty when both are
[ -z "$temp" ] && ok "no temporary files tracked" || warn "temporary files tracked: $temp"
gone=$(git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads | awk '$2 == "[gone]" {print $1}' | tr '\n' ' ')
[ -z "$gone" ] || warn "local branches already merged (remote gone): $gone"
others=$(git worktree list --porcelain | awk '/^worktree /{print substr($0, 10)}' | grep -vxF "$here" | tr '\n' ' ')
[ -z "$others" ] || warn "other worktrees: $others"
if git ls-files --error-unmatch HANDOFF.md >/dev/null 2>&1; then
  warn "HANDOFF.md is tracked by git: it must stay local (git rm --cached HANDOFF.md)"
fi
[ -f "$main_wt/HANDOFF.md" ] && ok "HANDOFF.md present (local only): read it" || warn "no HANDOFF.md in $main_wt"

section "Pull requests"
# Dependabot PRs don't count toward "one open PR at a time" (CLAUDE.md rule 7b).
if [ "$gh_ok" = 1 ] && prs=$(gh pr list --state open --json number,title,mergeStateStatus,headRefName \
  --jq '.[] | select(.headRefName | startswith("dependabot/") | not) | "#\(.number) \(.mergeStateStatus) \(.headRefName): \(.title)"' 2>/dev/null); then
  if [ -z "$prs" ]; then ok "none open (Dependabot not counted)"; else
    n=$(echo "$prs" | wc -l)
    [ "$n" -gt 1 ] && warn "$n PRs open: merge one before the next to avoid rebases"
    while IFS= read -r p; do
      case "$p" in
        *" CLEAN "*|*" UNSTABLE "*) ok "$p";;
        *" BLOCKED "*) warn "$p (needs a green CI, an up-to-date branch or resolved conversations)";;
        *) warn "$p";;
      esac
    done <<< "$prs"
  fi
else warn "could not list pull requests"; fi

section "main ($short)"
if [ "$gh_ok" = 1 ]; then
  checks=$(gh api "repos/{owner}/{repo}/commits/$main_sha/check-runs" --jq \
    '[.check_runs[] | select(.name != "ZAP baseline (report-only)") | .conclusion // "running"] | group_by(.) | map("\(.[0])=\(length)") | join(" ")' 2>/dev/null)
  case "$checks" in "") warn "CI: could not read main's checks";; *failure*|*cancelled*|*timed_out*) warn "CI: $checks";; *running*) warn "CI still running: $checks";; *) ok "CI: $checks";; esac
  vercel=$(gh api "repos/{owner}/{repo}/commits/$main_sha/status" --jq '[.statuses[] | select(.context == "Vercel") | .state] | first // "none"' 2>/dev/null)
  case "$vercel" in
    success) ok "Vercel production deploy of $short: success";;
    "") warn "Vercel: could not read main's statuses";;
    *) warn "Vercel production deploy of $short: $vercel (none = Vercel missed the push: redeploy in the dashboard)";;
  esac
  if db=$(gh run list --workflow db-deploy.yml --branch main --limit 1 --json conclusion,headSha,createdAt \
    --jq '.[0] | "\(if (.conclusion // "") == "" then "running" else .conclusion end) on \(.headSha[0:7]) \(.createdAt[0:16])"' 2>/dev/null); then
    case "$db" in success*) ok "last db-deploy: $db";; ""|null*) ok "no db-deploy run yet";; *) warn "last db-deploy: $db";; esac
  else warn "could not read db-deploy runs"; fi
  # The full e2e matrix runs only nightly (and by hand); pull requests run desktop + 360.
  if nightly=$(gh run list --workflow e2e-full.yml --event schedule --limit 1 --json conclusion,headSha,createdAt \
    --jq '(.[0] // empty) | "\(if (.conclusion // "") == "" then "running" else .conclusion end) on \(.headSha[0:7]) \(.createdAt[0:16])"' 2>/dev/null); then
    case "$nightly" in success*) ok "last nightly full e2e: $nightly";; ""|null*) ok "no nightly run yet";; *) warn "last nightly full e2e: $nightly";; esac
  else warn "could not read nightly runs (is e2e-full.yml on main?)"; fi
else warn "skipped (gh not available)"; fi

section "Local services"
if docker info >/dev/null 2>&1; then ok "Docker running"; else warn "Docker not running"; fi
if npx supabase status --workdir "$main_wt" >/dev/null 2>&1; then ok "local Supabase stack running"; else warn "local Supabase stack stopped: npx supabase start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor,mailpit,postgres-meta"; fi
if curl -s -o /dev/null -m 2 http://localhost:3000; then warn "something is serving on port 3000 (another session's app or test run?)"; else ok "port 3000 free"; fi
