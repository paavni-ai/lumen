# Putting Lumen online on Render (step by step)

Render runs Lumen as one Node process and gives it a real disk at `/data`. Accounts, uploads and
settings survive restarts and redeploys. `render.yaml` in the repository root describes the whole setup.
For how Render compares with Railway, Fly.io, a VPS or your own Mac (prices checked December 2026), see
`docs/HOSTING-OPTIONS.md`.

**Why not Vercel:** Vercel has no permanent disk. Accounts live in one temporary copy for a few minutes
and then disappear. Render's free plan has no disk either — a paid plan is required.

## What Render will create (from `render.yaml`)

| Thing | Setting | Why |
|---|---|---|
| Web service | `lumen`, runtime `node`, region `singapore` | Closest Render region to Australia (can't be changed later) |
| Plan | `0.5c-512mb` — US$7/month (paid; check the price Render shows) | Free services cannot have a disk |
| Build command | `npm ci --omit=dev` | No build step; skips test-only packages |
| Start command | `npm start` | Runs `node server/index.js` on Render's `PORT` |
| Health check | `GET /healthz` | Returns `{"ok":true}` |
| Instances | `1` | SQLite is one file: never run two copies |
| Disk | `lumen-data`, 1 GB, mounted at `/data` — US$0.25/GB/month | Database + uploads |
| `NODE_VERSION` | `22.18.0` | Lumen needs Node 22.5+; Render's default for new services is now Node 26.15.1, so pinning matters |
| `NODE_ENV` | `production` | Secure cookies over HTTPS |
| `LUMEN_DATA_DIR` | `/data` | Must match the disk mount path |
| `TRUST_PROXY` | `1` | Render's proxy is the only one in front of the app |
| `AI_ENABLED`, `AI_PROVIDER`, `OPENROUTER_*` | OpenRouter with your free-model list | Optional dormant provider layer; `OPENROUTER_API_KEY` is asked for in the dashboard, never put in git |

## Before you start

1. **Code must be on GitHub.** Render deploys from GitHub (`github.com/paavni-ai/lumen`). Your local
   `main` is 3 commits ahead of `origin/main` (the hosting fixes and `render.yaml` are not pushed yet),
   plus the OpenRouter work is uncommitted. In `~/lumen`:
   ```
   git add -A
   git commit -m "OpenRouter provider, Render deploy settings and guide"
   git push origin main
   ```
   Check on GitHub that `render.yaml` and `docs/RENDER.md` are visible at the top level of `main`.
   `.env` is git-ignored and will **not** be pushed (never commit keys).
2. **Fill in the privacy contact.** `public/privacy.html` still has the placeholder
   `[operator name and contact email to be filled in before launch]`. Until it is replaced with your
   name and a contact email, `npm run preflight` fails on the deployed server. Edit line 56 and push again.
3. **Have your OpenRouter key ready** (only if you keep the AI lines): `sk-or-v1-...`. You can also
   leave it blank at setup and add it later under the service's **Environment** tab.

## Step 1 — Create the account and the Blueprint

1. Go to https://dashboard.render.com and sign up (GitHub sign-in is easiest). No credit card is needed
   until you create the paid service; Render shows the exact price before you confirm.
2. Click **New +** → **Blueprint**.
3. Pick the `paavni-ai/lumen` repository and click **Connect**.
4. Render reads `render.yaml` and shows a preview: one web service named `lumen`, a 1 GB disk at
   `/data`, and a prompt for `OPENROUTER_API_KEY` (because of `sync: false`).
5. Paste your OpenRouter key into that prompt (or leave it empty for now). Give the Blueprint a name
   such as `lumen` and confirm. Confirm the plan price Render shows.
6. Render builds and starts the service. Watch the **Logs** tab. When it is live you should see:
   ```
   Lumen running at http://localhost:10000
   AI: provider OpenRouter, model particle-ai/particle-1:free (key present; not yet verified ...)
   ```
   (The port is Render's `PORT`, usually 10000.) The service URL looks like
   `https://lumen-xxxx.onrender.com`; open it. The sign-in page should load with no
   "temporary storage" warning.

## Step 2 — Create your admin account

Render has no "forgot password" email, so the first admin is created from the service shell.

1. In the Render dashboard open the **lumen** service → **Shell** (top right).
2. Run (the shell already has `LUMEN_DATA_DIR=/data`):
   ```
   npm run create-admin -- admin@lumen.local Paavni
   ```
   Omit the password to have a strong one generated and printed once. Write it down.
   To choose your own, append it as a third argument (at least 8 characters):
   ```
   npm run create-admin -- you@example.com "Your Name" "your-password"
   ```
3. Open your `https://lumen-xxxx.onrender.com` URL and sign in. Create a subject or a task so you can
   test persistence in the next step.

## Step 3 — Check it is healthy and persistent

In the Render **Shell**:

```
npm run preflight
```

Every line should be `PASS` (the two `TODO` lines about legal review and an admin account are notes,
not failures). `AI is off` shows a `WARN` if you kept the AI lines — expected and harmless.

Then test that data survives a restart:

1. In the dashboard click **Manual Deploy** → **Deploy latest commit** (or **Restart**).
2. Wait until the service is live again, reload the site and sign in.
3. Your account, subject and tasks are still there — they live on the disk at `/data`.

`ls -la /data` in the shell shows `lumen.db` and `uploads/`.

## Step 4 — Backups (read this before relying on snapshots)

- **Primary: Lumen's own consistent backup** (safe while the server runs):
  ```
  npm run backup
  ```
  Run it in the Render **Shell**. It writes to `./backups/<timestamp>/` in the app folder, which is
  temporary on Render, so copy it off the host straight away. The shell has `wormhole` installed:
  ```
  wormhole send backups/<timestamp>
  ```
  and on your Mac receive it with `wormhole receive <code>` (install once with `pipx install magic-wormhole`
  or `brew install magic-wormhole`). Alternatively set up Render SSH and `scp` the folder down.
  Do not pass `--out /data/...`: the backup script refuses to write inside the data folder.
- **Render's automatic disk snapshots are a last resort, not the main backup.** Render snapshots the
  disk once every 24 h and keeps 7 days (service → **Disk** tab). But Render's own docs say not to
  restore a disk snapshot for recovery of a custom database ("your database might restore to a
  corrupted state"): the snapshot is of the whole filesystem, not a SQLite-aware backup, and anything
  written after the snapshot is lost. Lumen's `npm run backup` uses SQLite's `VACUUM INTO` and verifies
  checksums on restore, so use that for real recovery.
- There is no automatic off-site copy yet: Render cron jobs cannot mount a disk. Either run `npm run backup`
  + `wormhole send` yourself after big changes / weekly, or set up a job on your Mac that SSHes in (Render
  Hobby includes SSH access) to run it and `scp` the folder down.

## Step 5 — Updating Lumen later

1. `git push origin main` — Render redeploys automatically, keeping the disk.
2. During a redeploy with a disk, Render stops the old instance first and starts the new one, so there
   is a short pause (seconds). Wait for the deploy to go live.
3. If the page ever shows **"Lumen needs a restart"**, the old process is still answering: use
   **Manual Deploy → Deploy latest commit** (or **Restart**).
4. The database upgrades its own schema on start; run `npm run backup` in the Shell before big updates.

## Step 6 — Custom domain (optional)

Render gives you HTTPS on `*.onrender.com` automatically. For your own domain, service → **Settings** →
**Custom Domains** → add it, then follow Render's DNS instructions (CNAME or A record). HTTPS is
issued automatically. Keep `TRUST_PROXY=1`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Sign-in says "Incorrect email or password" right after you created the account | You are probably on the old Vercel URL, not the Render URL — Vercel wipes accounts. Use `https://lumen-xxxx.onrender.com`. |
| Can't reach the site after a while | Render's service may be suspended (billing) or still deploying; check the dashboard's Events/Logs. |
| "Lumen needs a restart" banner | Manual Deploy → Deploy latest commit. |
| Login fails with the right password | Caps Lock, or more than 10 attempts in 15 min (wait). As admin, reset a learner's password in **Admin > Users**, or re-run `npm run create-admin -- <email> <name>` in the Shell to set a new one. |
| `preflight` fails on the privacy notice | `public/privacy.html` still has the placeholder line; fill it in, push, redeploy. |
| `preflight` says `TRUST_PROXY` not set | `render.yaml` sets it; make sure the service was created from the Blueprint, not by hand. |
| Deploy fails at build | Check **Logs** for `npm ci`; the lockfile is committed. Ensure `NODE_VERSION=22.18.0` is present. |
| You need the data on your laptop / another host | Run `npm run backup` in the Shell and copy the folder off as in Step 4. |

## What this costs (checked December 2026)

| Item | Price |
|---|---|
| Render Hobby workspace | $0/month |
| Web service `0.5c-512mb` (0.5 CPU, 512 MB RAM) | **$7/month**, billed per second |
| Persistent disk, 1 GB minimum | **$0.25/GB/month** → $0.25/month |
| Bandwidth | 5 GB/month included, then $0.15/GB |
| Custom domains | 2 included |
| Build pipeline | 500 minutes/month included (Lumen's build is `npm ci --omit=dev`, well under a minute) |
| Logs | 7-day retention; SSH and dashboard Shell included on paid services |

**Typical total: about US$7.25/month** (plus any bandwidth over 5 GB). Confirm the price Render shows
before you click confirm. Free instances cannot have a disk, so there is no free Render option that
keeps accounts. Cheaper alternatives and their trade-offs are in `docs/HOSTING-OPTIONS.md`.

**Downtime on redeploy:** a service with a disk cannot use zero-downtime deploys — Render stops the old
instance before starting the new one, so each deploy has a pause of a few seconds. That is normal and
safe for SQLite (the alternative — two copies writing one database — would corrupt it).

## Two things that are still yours to decide

- `public/privacy.html` operator name and contact email (needed before `preflight` passes).
- `docs/launch-policy.md` legal review and a screen-reader pass — see **Not done yet** in `docs/DEPLOY.md`.
