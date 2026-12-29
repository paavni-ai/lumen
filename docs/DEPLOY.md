# Putting Lumen online

The Express app serves the public site and the API from one origin. A local or single-server installation uses a persistent data directory. The Vercel container uses a private Blob store.

## Vercel with private storage

1. In Vercel, use the existing Lumen project or import `paavni-ai/lumen`. Select **main** for the deployment. Check **Settings → Environments → Production → Branch Tracking**. The repository has also used `worktree-lumen-frontend-w1-w7`, which contains an older version.
2. Use the repository root and **Container** preset. Keep the build and output overrides empty. The repo includes `vercel.json` and `Dockerfile.vercel`. The app listens on port 80 by default in the Vercel image and respects a configured `PORT`. The standard Dockerfile is for persistent disk hosting.
3. In **Storage**, connect a **private** Vercel Blob store. Keep the existing production store connected to retain existing hosted accounts. For a separate friend-test project or Preview environment, use its own empty private store. Check that `BLOB_READ_WRITE_TOKEN` is available to the deployment environment. Keep that value in Vercel. The image sets `LUMEN_STORAGE=vercel-blob`, `TRUST_PROXY=1` and `NODE_ENV=production`. No AI key is required.
4. Back up any existing hosted data using [the cloud recovery guide](cloud-recovery.md) before updating it. Deploy the current main commit or redeploy it after changing environment variables. See [Vercel Container](https://vercel.com/docs/functions/runtimes/container), [Git deployments](https://vercel.com/docs/git) and [private Blob storage](https://vercel.com/docs/vercel-blob/private-storage).
5. Open `/healthz` on the deployed domain. Expect `{"ok":true,"storage":"persistent"}`. A missing store blocks account creation. An unavailable store needs troubleshooting before testing. A health check alone cannot verify a successful write.
6. Open the root URL in a private browser window. Use **Sign up**, choose **Short on time? Start with one subject**, enter a subject and select **Explore Study hub**. Refresh, sign out, then use **Log in** and check the subject is still there. Direct links include `/login`, `/signup` and `/app`.
7. Share the root URL with the tester. For a protected deployment use a Vercel share link that grants the tester access. Ask them to use sample data and their own account. Complete the operator name and contact email in the draft privacy notice before public launch.

This setup is for a small personal installation. Each API request opens a fresh, isolated SQLite
copy from a private compressed snapshot. File uploads use separate private objects. Changes are saved
before success is returned, using the snapshot ETag to reject conflicting writes. If two saves overlap,
refresh and retry the rejected change. Storage operations and data transfer grow with usage and
database size. For a larger deployment use a database server or a single host with a persistent disk.
The local backup and restore commands operate on local files only. They do not back up the Blob store.
Local accounts and existing localhost study data stay on that computer.

## Temporary storage

Without shared storage, short-lived instances have separate SQLite files. In one test on the old
Vercel deployment, 13 of 30 requests lost the session immediately after registration. Never suppress
the warning with `LUMEN_STORAGE=persistent` on a temporary filesystem.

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
The local database updates on startup. In private Blob mode a request upgrades its working copy and the next successful publication persists it. Take a restorable backup of the database and referenced uploads before release.

### Paired practice release

Include all six CSV files from `docs/exam-practice/` at the same path relative to the application root. The server reads both forms at startup and pairs them by topic. Keep topic keys stable for existing results. The Dockerfile includes a separate copy step for these files.

This release upgrades schema 16 to 17. The previous cloud adapter refuses newer schemas. A code-only rollback to that version could therefore make accounts unavailable once the upgraded snapshot is saved. Prepare a schema-compatible fallback before switching traffic. Rehearse recovery in an isolated store and preserve any new work if restoration becomes necessary.

On staging, sign in to an existing synthetic account, reopen an earlier card, save a paired-practice rating, restart the service and confirm that the follow-up still has the same deadline. Run `node test/paired_hour.js` locally to check the real one-hour delay with temporary data.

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
