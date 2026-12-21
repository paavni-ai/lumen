# Putting Lumen online

Lumen is one Node.js process and one data folder (a SQLite database plus uploaded files). There is no build step and no
other service to run. Any host that can run Node 22.5+ and give you a disk that survives redeploys will do.

## What the host must provide

| Need | Why |
|---|---|
| Node.js 22.5 or newer | Lumen uses the database built into Node. |
| HTTPS | Sign-in cookies are secure-only in production. Almost every host adds HTTPS for you. |
| A persistent disk, mounted somewhere like `/data` | The database and uploads live there. Without it, every redeploy erases all accounts. |
| One copy of the app only | SQLite is a single file: do not run two copies against it, and do not use "scale to several instances". |

## Settings (environment variables)

| Setting | Value | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Secure cookies and the HTTPS-only header. |
| `LUMEN_DATA_DIR` | the persistent disk, e.g. `/data` | Must survive redeploys. |
| `TRUST_PROXY` | `1` on most hosts | The number of proxies the host puts in front of the app. Without it every visitor looks like one address and they all share a single sign-up limit (10 an hour) and login limit. Never `true`. |
| `PORT` | set by the host | Lumen listens on it. |
| `AI_ENABLED` | leave unset | Lumen needs no AI. |

## Steps

1. Fill in the operator name and contact email in `public/privacy.html` (search for "to be filled in before launch").
2. Create the service on your host from this repository. Start command: `npm start`. Install command: `npm ci --omit=dev`.
   A `Dockerfile` is included for hosts that prefer one (it has not been build-tested yet).
3. Attach the persistent disk and set the settings above.
4. Set the host's health check to `GET /healthz` (it answers `{"ok":true}`).
5. Run `npm run preflight` on the host with the same settings. Fix anything marked FAIL.
6. Create your admin account: `npm run create-admin`. There is no "forgot password" email; an admin resets passwords.
7. Schedule a daily backup: `npm run backup -- --prune-days 30`. Copy the `backups` folder off the host regularly.
   Try a restore once (`npm run restore`), on a spare copy, before you need it.

## After each update

Deploy, then open the site. If a "Lumen needs a restart" banner shows, the old process is still running: restart the service.
The database updates itself on start. Take a backup first.

## Not done yet

- The launch policy (`docs/launch-policy.md`) is an adopted draft and still needs review by someone qualified in privacy law.
- Performance has only been measured on one computer, not on a host with many learners at once.
- No screen-reader pass has been done.
