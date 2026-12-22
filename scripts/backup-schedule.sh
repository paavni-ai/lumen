#!/bin/sh
# Prints (or with --install adds) a daily 02:30 cron job that backs up Lumen and prunes backups older than 30 days.
#   sh scripts/backup-schedule.sh                      # just print the line
#   sh scripts/backup-schedule.sh --install            # add it to your crontab (once; safe to repeat)
#   sh scripts/backup-schedule.sh --out /mnt/nas/lumen # write the backups to another disk/NAS/synced folder
# Keep a copy OFF this machine: a backup on the same disk does not survive the disk.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node)"
OUT=""; INSTALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --install) INSTALL=1 ;;
    --out) shift; OUT="--out $1/\$(date +%Y-%m-%dT%H-%M)" ;;
  esac
  shift
done
mkdir -p "$DIR/backups"
LINE="30 2 * * * cd $DIR && $NODE scripts/backup.js --prune-days 30 $OUT >> backups/backup.log 2>&1 # lumen-backup"
if [ "$INSTALL" = 1 ]; then
  ( crontab -l 2>/dev/null | grep -v '# lumen-backup' ; echo "$LINE" ) | crontab -
  echo "Installed. Check with: crontab -l"
else
  echo "$LINE"
  echo "(not installed - rerun with --install)"
fi
