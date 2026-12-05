#!/usr/bin/env bash
# Tiny Neon API helper for CI (curl + jq only, no CLI install).
#
#   scripts/neon.sh ensure-branch <name> <parent-branch-name>   create if missing, print branch id
#   scripts/neon.sh urls <branch-name>                         export DATABASE_OWNER_URL / DATABASE_URL to $GITHUB_ENV
#   scripts/neon.sh delete-branch <name>                       delete if it exists
#
# Needs: NEON_API_KEY, NEON_PROJECT_ID, NEON_DATABASE (default neondb),
#        NEON_OWNER_ROLE (Neon-managed role that owns the schema; runs migrations),
#        APP_DB_PASSWORD (password of gymcrm_app, created by SQL with NOBYPASSRLS).
set -euo pipefail

api() {
  local method=$1 path=$2; shift 2
  curl -fsS --retry 3 -X "$method" "https://console.neon.tech/api/v2/projects/${NEON_PROJECT_ID}${path}" \
    -H "Authorization: Bearer ${NEON_API_KEY}" -H "Accept: application/json" -H "Content-Type: application/json" "$@"
}

branch_id() {
  api GET "/branches" | jq -r --arg n "$1" '.branches[] | select(.name == $n) | .id' | head -n1
}

wait_ops() {
  # Wait until the branch has no running operations (endpoint started, data copied).
  for _ in $(seq 1 60); do
    local pending
    pending=$(api GET "/operations?limit=20" | jq --arg b "$1" '[.operations[] | select(.branch_id == $b and (.status == "running" or .status == "scheduling"))] | length')
    [ "$pending" = "0" ] && return 0
    sleep 2
  done
  echo "Timed out waiting for Neon branch $1" >&2
  return 1
}

cmd=${1:-}
case "$cmd" in
  ensure-branch)
    name=$2 parent=$3
    id=$(branch_id "$name")
    if [ -z "$id" ]; then
      parent_id=$(branch_id "$parent")
      [ -n "$parent_id" ] || { echo "Parent branch '$parent' not found" >&2; exit 1; }
      id=$(api POST "/branches" -d "$(jq -n --arg n "$name" --arg p "$parent_id" \
        '{branch: {name: $n, parent_id: $p}, endpoints: [{type: "read_write"}]}')" | jq -r '.branch.id')
    fi
    wait_ops "$id"
    echo "$id"
    ;;
  urls)
    id=$(branch_id "$2")
    [ -n "$id" ] || { echo "Branch '$2' not found" >&2; exit 1; }
    db=${NEON_DATABASE:-neondb}
    owner=$(api GET "/connection_uri?branch_id=${id}&database_name=${db}&role_name=${NEON_OWNER_ROLE}" | jq -r '.uri')
    host=$(api GET "/branches/${id}/endpoints" | jq -r '.endpoints[] | select(.type == "read_write") | .host' | head -n1)
    pooled=${host/./-pooler.}
    pw=$(jq -rn --arg v "$APP_DB_PASSWORD" '$v|@uri')
    app="postgres://gymcrm_app:${pw}@${pooled}/${db}?sslmode=require"
    # Mask in CI logs, then hand to later steps via $GITHUB_ENV (or print locally).
    echo "::add-mask::${owner}"
    echo "::add-mask::${app}"
    printf 'DATABASE_OWNER_URL=%s\nDATABASE_URL=%s\n' "$owner" "$app" >> "${GITHUB_ENV:-/dev/stdout}"
    ;;
  delete-branch)
    id=$(branch_id "$2")
    if [ -n "$id" ]; then api DELETE "/branches/${id}" > /dev/null; echo "Deleted $2"; else echo "No branch $2"; fi
    ;;
  *)
    sed -n '2,10p' "$0"; exit 1
    ;;
esac
