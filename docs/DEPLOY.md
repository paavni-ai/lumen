# Putting Lumen online

Lumen is one Node.js process and one data folder (a SQLite database plus uploaded files). There is no build step and no
other service to run. Any host that can run Node 22.5+ and give you a disk that survives redeploys will do.

## Hosts that will NOT work: Vercel, Netlify, AWS Lambda

These run many short-lived copies of an app and give it no permanent disk. Lumen keeps accounts in a file on disk, so
there each copy has its own temporary database: you sign up on one copy, the next request lands on another copy that
has never heard of you, and within minutes the data is gone. Measured on a real Vercel deployment: right after signing
up, 13 of 30 requests answered "please sign in", and seconds later all of them did.

Lumen detects these hosts and shows a warning on the sign-in screen and on every page. `npm run preflight` fails there.

## The quick way: Render

`render.yaml` in this repository describes everything Render needs (the service, the settings and a 1 GB permanent
disk). Step-by-step walkthrough, including the first admin account, preflight and backups: **`docs/RENDER.md`**.
On render.com choose **New + > Blueprint**, pick this repository and confirm. A paid plan is required because
free services cannot have a disk; check the price Render shows before confirming. This file has not been tried against
a real Render account yet. Any other host with a permanent disk works too (Railway with a volume, Fly.io with a volume,
a small VPS): use the settings below.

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

## Which devices and browsers

Lumen is a website, so nothing is installed: it runs in the browser on Windows, Mac, Linux, Chromebooks, Android phones
and tablets, iPhones and iPads.

| Browser | Status |
|---|---|
| Chrome and Edge (Windows, Mac, Android) | Tested automatically, including an emulated Android phone with a touch screen (`test/e2e_mobile.js`). |
| Firefox | Not run automatically. The code avoids features Firefox lacks. |
| Safari (iPhone, iPad, Mac) | Not run automatically. The code avoids features Safari lacks, and text boxes use 16px type so iPhones do not zoom. |

Needs a browser from 2023 or later. Known differences: reminder pop-ups are not available in Safari on iPhone unless
Lumen is added to the Home Screen; on iPhone the music follows the silent switch; printing on phones uses the phone's
own print or share sheet.
