#!/usr/bin/env bash
# ============================================================
# PHIDHOSTING — encrypted MySQL backup
# ------------------------------------------------------------
# Usage (on the app server, as a cron job or manually):
#   DB_NAME=phidhosting DB_USER=phidhosting \
#   DB_PASS_FILE=/root/.phidhosting-db-password \
#   BACKUP_GPG_RECIPIENT=backups@phidhosting.com \
#   ./scripts/backup-db.sh
#
# Restore (test regularly — an untested backup is not a backup):
#   gpg -d phidhosting-YYYYMMDD-HHMMSS.sql.gz.gpg | gunzip | mysql -uUSER -p DBNAME
#
# Schedule example (crontab -e):
#   30 3 * * * /var/www/phidhosting/scripts/backup-db.sh >> /var/log/phidhosting-backup.log 2>&1
#
# IMPORTANT: copy the encrypted archive off-server after creation
# (the script prints a reminder; wire it to your off-site storage).
# ============================================================
set -euo pipefail

DB_NAME="${DB_NAME:-phidhosting}"
DB_USER="${DB_USER:-root}"
DB_PASS_FILE="${DB_PASS_FILE:-}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/phidhosting}"
BACKUP_GPG_RECIPIENT="${BACKUP_GPG_RECIPIENT:-}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TS="$(date +%Y%m%d-%H%M%S)"
OUT="${BACKUP_DIR}/phidhosting-${TS}.sql.gz"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

DUMP_AUTH=(-u"$DB_USER")
if [[ -n "$DB_PASS_FILE" && -r "$DB_PASS_FILE" ]]; then
  export MYSQL_PWD="$(cat "$DB_PASS_FILE")"
elif [[ -n "${DB_PASS:-}" ]]; then
  export MYSQL_PWD="$DB_PASS"
fi

echo "[backup] dumping ${DB_NAME} -> ${OUT}"
mysqldump "${DUMP_AUTH[@]}" --single-transaction --routines --triggers "$DB_NAME" | gzip -9 > "$OUT"
unset MYSQL_PWD

# Integrity check: gzip stream must decompress cleanly
if ! gunzip -t "$OUT"; then
  echo "[backup] FAILED: archive corrupt" >&2
  exit 1
fi

if [[ -n "$BACKUP_GPG_RECIPIENT" ]]; then
  gpg --batch --yes --trust-model always -r "$BACKUP_GPG_RECIPIENT" -e "$OUT"
  rm -f "$OUT"
  OUT="${OUT}.gpg"
  echo "[backup] encrypted -> ${OUT}"
else
  echo "[backup] WARNING: BACKUP_GPG_RECIPIENT not set — archive left unencrypted" >&2
fi

# Retention
find "$BACKUP_DIR" -name 'phidhosting-*.sql.gz*' -mtime "+${RETENTION_DAYS}" -delete

echo "[backup] done: ${OUT} ($(du -h "$OUT" | cut -f1))"
echo "[backup] REMINDER: copy this file to off-server storage — backups on the same box are not disaster recovery."
