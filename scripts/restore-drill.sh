#!/usr/bin/env bash
# Quarterly restore drill: prove last night's backup can actually be restored.
#
# Downloads the newest encrypted dump from the backup bucket (or uses a file you
# pass), decrypts it with your offline GPG key, restores it into a throwaway
# Postgres container, and checks it looks like a real, secure database.
# Nothing touches production. The container and the decrypted dump are deleted
# at the end.
#
#   scripts/restore-drill.sh                      newest dump in s3://$BACKUP_BUCKET/daily/
#   scripts/restore-drill.sh path/to/file.dump.gpg
#
# Needs: docker, gpg (with the backup private key imported), and for download:
# aws CLI + BACKUP_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL.
# Optional: PG_IMAGE (default postgres:17-alpine, match production's major version),
#           MAX_AGE_HOURS (default 36; fail if the newest backup is older),
#           RESTORE_DB_URL instead of docker: an EMPTY database whose name contains
#           "restore" (e.g. postgres://me@localhost/restore_drill), needs local
#           pg_restore + psql of the same or newer major version. Left in place after.
set -euo pipefail

PG_IMAGE=${PG_IMAGE:-postgres:17-alpine}
MAX_AGE_HOURS=${MAX_AGE_HOURS:-36}
work=$(mktemp -d)
name="gymcrm-restore-drill-$$"
started=$(date +%s)

cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nDRILL FAILED: %s\n' "$*" >&2; exit 1; }

# 1. Get the dump
if [[ $# -ge 1 ]]; then
  enc=$1
  [[ -f $enc ]] || fail "no such file: $enc"
  say "Using $enc"
else
  : "${BACKUP_BUCKET:?set BACKUP_BUCKET or pass a file}"
  endpoint=()
  [[ -n ${AWS_ENDPOINT_URL:-} ]] && endpoint=(--endpoint-url "$AWS_ENDPOINT_URL")
  say "Finding newest backup in s3://$BACKUP_BUCKET/daily/"
  latest=$(aws s3 ls "s3://$BACKUP_BUCKET/daily/" "${endpoint[@]}" | sort | tail -n1)
  [[ -n $latest ]] || fail "bucket has no backups"
  file=$(awk '{print $4}' <<<"$latest")
  stamp="$(awk '{print $1" "$2}' <<<"$latest")"
  age_h=$(( ( $(date +%s) - $(date -d "$stamp" +%s 2>/dev/null || date -j -f "%Y-%m-%d %H:%M:%S" "$stamp" +%s) ) / 3600 ))
  echo "$file ($age_h h old)"
  (( age_h <= MAX_AGE_HOURS )) || fail "newest backup is $age_h hours old (limit $MAX_AGE_HOURS). Check the Backup workflow."
  enc="$work/$file"
  aws s3 cp "s3://$BACKUP_BUCKET/daily/$file" "$enc" "${endpoint[@]}" --only-show-errors
fi

# 2. Decrypt
say "Decrypting (needs the offline private key)"
gpg --batch --yes --quiet --decrypt --output "$work/restore.dump" "$enc" || fail "could not decrypt. Is the backup private key imported?"
echo "$(du -h "$work/restore.dump" | cut -f1) decrypted"

# 3. Target database
if [[ -n ${RESTORE_DB_URL:-} ]]; then
  [[ $RESTORE_DB_URL == *restore* ]] || fail "RESTORE_DB_URL's database name must contain 'restore' (safety check)"
  say "Using RESTORE_DB_URL (no docker)"
  q() { psql "$RESTORE_DB_URL" -tA -v ON_ERROR_STOP=1 -c "$1"; }
  [[ $(q "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'") == 0 ]] \
    || fail "RESTORE_DB_URL is not empty"
  q "do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'gymcrm_app') then create role gymcrm_app nologin nobypassrls; end if; end \$\$" >/dev/null
  restore() { pg_restore --no-owner --exit-on-error -d "$RESTORE_DB_URL" "$work/restore.dump"; }
else
  say "Starting $PG_IMAGE"
  docker run -d --name "$name" -e POSTGRES_PASSWORD=drill -e POSTGRES_USER=gymcrm_owner -e POSTGRES_DB=restore "$PG_IMAGE" >/dev/null
  for _ in $(seq 1 60); do docker exec "$name" pg_isready -U gymcrm_owner -d restore >/dev/null 2>&1 && break; sleep 1; done
  docker exec "$name" pg_isready -U gymcrm_owner -d restore >/dev/null || fail "postgres did not start"
  q() { docker exec -i "$name" psql -U gymcrm_owner -d restore -tA -v ON_ERROR_STOP=1 -c "$1"; }
  # The app role must exist for GRANTs and policies in the dump to restore cleanly.
  q "create role gymcrm_app nologin nobypassrls" >/dev/null
  restore() {
    docker cp "$work/restore.dump" "$name:/tmp/restore.dump"
    docker exec "$name" pg_restore --no-owner --exit-on-error -U gymcrm_owner -d restore /tmp/restore.dump
  }
fi

# 4. Restore
say "Restoring"
restore_start=$(date +%s)
restore || fail "pg_restore failed"
restore_secs=$(( $(date +%s) - restore_start ))

# 5. Checks
say "Checking"
tenants=$(q "select count(*) from tenant")
people=$(q "select count(*) from person")
audit=$(q "select count(*) from audit_log")
newest=$(q "select coalesce(max(created_at)::text, 'none') from audit_log")
no_rls=$(q "select string_agg(c.relname, ', ') from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
               and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = c.relname and column_name = 'tenant_id')")
migrations=$(q "select count(*) from drizzle.__drizzle_migrations" 2>/dev/null || echo "?")

printf '%-28s %s\n' "gyms (tenant rows)" "$tenants" "people" "$people" "audit log rows" "$audit" \
  "newest audit entry" "$newest" "migrations applied" "$migrations" "restore time" "${restore_secs}s"
(( tenants > 0 )) || fail "no gyms in the backup"
[[ -z $no_rls ]] || fail "row-level security is OFF on: $no_rls"

total=$(( $(date +%s) - started ))
say "PASSED in ${total}s. Log it in docs/runbook.md (Restore drill log): date, file, ${restore_secs}s restore, ${total}s total."
