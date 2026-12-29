# Private cloud backup and recovery

Use this runbook for the Vercel Blob storage mode. For a standalone data directory use the existing local backup tool. The archive command reads the private database snapshot and only the document and image objects referenced by that snapshot. No source objects are changed. A capture is independent of earlier backups.

## Set up an independent runner

Use a dedicated account on a trusted host with Node 22.18 or newer, this checkout and its locked dependencies. Keep the backup volume outside the web root and separate from the source account. Provision a private subdirectory on the mounted volume so a missing mount fails the job. Use an encrypted private temporary filesystem for TMPDIR. The database is unpacked there for validation. Allow space for a full backup plus prior retention, and memory for the compressed snapshot, up to 512 MiB of unpacked SQLite data and one upload at a time.

Supply secrets through a private job environment. This script does not load .env.

- LUMEN_SOURCE_TOKEN grants access to the correct private Blob store. Use the least privilege available. Treat a read/write token as production write access even though the tool only calls get.
- LUMEN_ARCHIVE_KEY is 32 independently generated random bytes in 64 hexadecimal characters. Generate it once in a trusted secret manager. Keep a tested recovery copy separate from the store and runner. Losing the key makes these archives unrecoverable. When rotating, keep old keys until their archives expire.

Run an initial backup with credentials already injected into the process.

```sh
node scripts/cloud-archive.js backup /mnt/private/lumen
```

The final JSON line gives an archive directory name, verified file count, upload bytes and schema version. File contents, original filenames, database and manifest are encrypted with AES-256-GCM. Archive time, number of files and approximate sizes remain visible. The tool checks SQLite integrity, foreign keys, upload paths, expected byte sizes and authenticated decryption before renaming the staging directory. It cannot detect a same-size substitution already present in the source, or tell whether a valid database is the newest expected version. Check the store identity separately.

## Automate captures

Example Linux crontab for a dedicated account. Adapt paths to the runner. Supply a trusted shell environment file readable only by that account, mode 0600, outside the checkout. Set TMPDIR there as well. The runner needs flock, timeout and Node on PATH. The example captures every six hours in the host time zone. No schedule is installed by the application.

```cron
PATH=/usr/local/bin:/usr/bin:/bin
15 */6 * * * umask 077 && cd /opt/lumen && set -a && . /etc/lumen/archive.env && set +a && flock -n /mnt/private/lumen/.lock timeout 45m node scripts/cloud-archive.js backup /mnt/private/lumen --keep-days 30
```

Monitor exit status, failed or overlapping jobs, free space and age of the last successful verified capture. Alert after seven hours without success for this schedule. Retry a failed download from a fresh snapshot, especially during concurrent file deletion. Investigate repeat failures before pruning anything. Interrupted jobs may leave private temporary directories or .lumen-partial-* folders. Review them after confirming no capture is running.

Retention is optional. With --keep-days the tool removes expired complete-looking archive directories under this root only after a successful capture. It requires a matching name, authenticated manifest under the active key and expected file inventory. It does not expire archives under old keys. Maintain a separate immutable copy and apply the agreed deletion policy to all copies, including deleted learners' records.

## Rehearse a restore

Use a private, offline host with the archive key only. Choose an existing private parent directory and a new destination. Substitute the actual archive name.

```sh
node scripts/cloud-archive.js verify /mnt/private/lumen/ARCHIVE_NAME
node scripts/cloud-archive.js restore /mnt/private/lumen/ARCHIVE_NAME /srv/recovery/drill
```

The result contains plaintext lumen.db and uploads. Restore clears sessions and calendar feeds before making the recovered folder visible. Users must sign in and generate new feed links. Rotate compromised credentials separately. Reconcile deletions and any changes made since capture before granting access.

For a drill, use a disposable copy in local persistent mode with LUMEN_DATA_DIR pointing to the restored directory, no production credentials or external integrations, and a matching app version. Check account and subject counts, a sample document and image, and rejection of old sessions and feed URLs. Record elapsed time and the actual recovery point. Repeat after schema changes and at least monthly. Dispose of plaintext copies under the data handling policy.

The restore command never publishes to Blob. For a real incident, stop writes, preserve the current store, review the recovered copy and determine the acceptable data loss before switching to a separately provisioned persistent deployment. Return to private Blob storage requires a separately reviewed import and cutover. Never overwrite the live database during a drill.
