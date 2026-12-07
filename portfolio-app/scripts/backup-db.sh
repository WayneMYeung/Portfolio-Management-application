#!/bin/sh
# scripts/backup-db.sh
# Safe SQLite snapshot with automatic retention (default: 30 days) for NAS/cron.
# Usage:
#   DB_PATH=/volume1/docker/portfolio-manager/data/portfolio.db \
#   BACKUP_DIR=/volume1/backups/wealthapp \
#   RETENTION_DAYS=30 \
#   ./scripts/backup-db.sh

set -eu

DB_PATH="${DB_PATH:-./prisma/portfolio.db}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

if [ ! -f "$DB_PATH" ]; then
  echo "Database not found at $DB_PATH" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="$BACKUP_DIR/portfolio-$STAMP.db"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".backup '$OUT_FILE'"
else
  cp "$DB_PATH" "$OUT_FILE"
fi

echo "Backed up $DB_PATH -> $OUT_FILE"

# Prune backups older than RETENTION_DAYS
find "$BACKUP_DIR" -name "portfolio-*.db" -type f -mtime +"$RETENTION_DAYS" -delete
echo "Retention cleanup complete (kept last ${RETENTION_DAYS} days)."
