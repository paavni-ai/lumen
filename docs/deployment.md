# Deploying Lumen

Lumen is one Node process plus one folder of data (`data/`: the SQLite database and uploads). Nothing else is needed: no build step, no external database, no AI service.

## Requirements
- Node 22.5 or newer (`node:sqlite` is built in).
- A disk with room for `data/` and `backups/` (a heavy learner account was 1.6 MB of database; uploads are limited to 25 MB each).
- HTTPS in front of it for anything that is not your own machine (see below).

## Run it
```
git clone <your repo> lumen && cd lumen
npm ci --omit=dev
NODE_ENV=production PORT=3000 LUMEN_DATA_DIR=/var/lib/lumen npm start
node scripts/create-admin.js          # first administrator
```
`NODE_ENV=production` marks the session cookie `Secure`. Keep `LUMEN_DATA_DIR` outside the code folder so a redeploy never touches data. `.env` is optional; no setting in it is required.

## Keep it running (systemd example)
```
[Unit]
Description=Lumen
After=network.target
[Service]
WorkingDirectory=/opt/lumen
Environment=NODE_ENV=production PORT=3000 LUMEN_DATA_DIR=/var/lib/lumen
ExecStart=/usr/bin/node server/index.js
Restart=on-failure
User=lumen
[Install]
WantedBy=multi-user.target
```
On a Mac, `launchd` or `pm2 start server/index.js --name lumen` does the same job.

## HTTPS and the proxy
Run Lumen behind a reverse proxy that terminates TLS (Caddy is the least work):
```
lumen.example.com {
  reverse_proxy 127.0.0.1:3000
}
```
Lumen trusts `X-Forwarded-*` only from loopback (`trust proxy` is `loopback`), so the proxy must run on the same machine. Do not expose port 3000 directly. The proxy should also set a body size limit of at least 26 MB for uploads.

## Backups
```
sh scripts/backup-schedule.sh --install --out /path/to/other/disk-or-synced-folder
```
Installs a daily 02:30 job with 30-day pruning. Restore steps and the recovery drill are in the README. Test a restore on a spare machine before you rely on it.

## Logs
`npm start` writes one JSON line per API request and per error to stdout/stderr (`LUMEN_LOG=off` silences it). Lines contain method, route (ids and calendar tokens masked), status, milliseconds and the numeric user id - never request bodies, query strings, emails, cookies or file names. Send them to your process manager's log (`journalctl -u lumen`). Slow or failing screens show up as `"level":"warn"` or `"error"`.

## Updating
```
git pull && npm ci --omit=dev && npm test
npm run backup
# restart the process; the schema upgrades itself on start
```
The server prints the exact command to stop an older copy if the port is still taken. If a feature seems to do nothing after an update, an old process is still answering: restart it.

## Before opening to the public
- Legal review of `docs/launch-policy.md` and `public/privacy.html` for your market.
- Agree the performance and recovery targets (README, OD-11).
- A manual screen-reader pass (the automated axe scan is clean).
- Rate limiting is in memory and resets on restart, which is fine for a small group. For a public launch put limits at the proxy as well.
- There is no self-service "forgot password" (it needs email delivery). Learners can change their password in Personalisation; an administrator can set a temporary one in Admin > Users.
