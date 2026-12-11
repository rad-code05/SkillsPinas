#!/usr/bin/env bash
# Copies CI secrets from .env.local (git-ignored) to GitHub Actions secrets.
# Values go straight from the file to `gh secret set` on stdin: never printed,
# never in shell history or process arguments.
#
# Usage: bash scripts/push-ci-secrets.sh [NAME ...]
# With no names it pushes the Supabase CI secrets used by db-deploy.yml into the
# GitHub Environment "dev-database" (only main can use it). GH_ENVIRONMENT=""
# targets repository-level secrets instead; GH_APP=dependabot (with GH_ENVIRONMENT="")
# targets Dependabot secrets (Dependabot's PRs can't read Actions secrets).
set -euo pipefail

env_file="${ENV_FILE:-.env.local}"
repo="${GH_REPO:-rad-code05/SkillsPinas}"
environment="${GH_ENVIRONMENT-dev-database}"
app="${GH_APP:-}"
names=("$@")
if [ ${#names[@]} -eq 0 ]; then
  names=(SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID)
fi
target=(--repo "$repo")
[ -n "$environment" ] && target+=(--env "$environment")
[ -n "$app" ] && target+=(--app "$app")

[ -f "$env_file" ] || { echo "No $env_file here; run from the repo root." >&2; exit 1; }
command -v gh >/dev/null || { echo "GitHub CLI (gh) is not installed." >&2; exit 1; }

for name in "${names[@]}"; do
  [[ $name =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "Bad secret name: $name" >&2; exit 1; }
  # Plain NAME=value only (last one wins). Strip a trailing CR (Windows editors)
  # and one pair of double quotes; refuse anything fancier rather than guess.
  line=$(grep -E "^${name}=" "$env_file" | tail -n 1 || true)
  value=${line#*=}
  value=${value%$'\r'}
  value=${value#\"}; value=${value%\"}
  if [ -z "$line" ] || [ -z "$value" ]; then
    echo "✗ $name is empty in $env_file; fill it in first." >&2
    exit 1
  fi
  if [[ $value == \'* || $value == *" #"* || $value =~ [[:space:]] ]]; then
    echo "✗ $name has quotes, spaces or a comment; write it as NAME=value." >&2
    exit 1
  fi
  printf '%s' "$value" | gh secret set "$name" "${target[@]}" >/dev/null
  echo "✓ $name set${environment:+ (environment $environment)}${app:+ ($app)}"
done
