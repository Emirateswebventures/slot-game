#!/usr/bin/env bash

set -euo pipefail
umask 077

cd "$(dirname "$0")/.."

STAMP=$(date +%Y%m%d-%H%M%S)

mkdir -p backups/database backups/website

chmod 700 backups/database backups/website

DB_BACKUP="backups/database/slots-room-$STAMP.dump"
WEB_BACKUP="backups/website/slots-room-files-$STAMP.tar.gz"

echo "Creating database backup..."

pg_dump -d "${BACKUP_DB_NAME:-slots_room}" -Fc -f "$DB_BACKUP"

pg_restore --list "$DB_BACKUP" > /dev/null

echo "Creating website backup..."

tar -czf "$WEB_BACKUP" \
    public \
    admin \
    database \
    routes \
    scripts \
    server.js \
    package.json \
    package-lock.json \
    .gitignore

tar -tzf "$WEB_BACKUP" > /dev/null

echo "Database backup: PASS"
echo "Website backup: PASS"

ls -lh "$DB_BACKUP" "$WEB_BACKUP"

echo "Complete backup: PASS"
