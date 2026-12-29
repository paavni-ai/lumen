# Where to host Lumen — research notes (December 2026)

**Update, 26 December** — These comparisons cover local disk storage. The live Vercel site now uses
[private Blob storage](DEPLOY.md#vercel-with-private-storage) for a small personal installation.

Lumen is one Node process (Node 22.5+) with an embedded SQLite database and an uploads folder.
Any host that works must give it: **a real persistent disk**, **one instance only** (SQLite is a single
file), **HTTPS**, and Node 22.5 or newer. Vercel, Netlify and AWS Lambda fail the first requirement —
accounts disappear within minutes (measured in `docs/DEPLOY.md`).

Prices below are from the providers' public pages checked on 24 December 2026, in USD unless stated;
they exclude tax and can change. Always confirm the total the provider shows before paying.

## At a glance

| Host | Typical monthly cost | Closest region to Adelaide | Setup effort | Backups | Verdict |
|---|---|---|---|---|---|
| **Render** (Hobby + `0.5c-512mb` + 1 GB disk) | **~$7.25** ($7 compute + $0.25 disk; 5 GB bandwidth included) | Singapore | **Lowest** — push to GitHub, pick Blueprint, paste one env var | Daily disk snapshots (7 days), but use Lumen's own backup | **Recommended** — managed, HTTPS, shell, one file describes everything |
| **Railway** (Hobby + volume) | ~$5 (Hobby fee includes $5 usage; memory $10/GB-mo, CPU $20/vCPU-mo, volume $0.15/GB-mo, egress $0.05/GB) | Singapore (Southeast Asia Metal) | Medium — connect repo, set build/start, add volume and env vars by hand | Volume backups (manual/automated) | Good cheaper option if you don't mind manual setup; usage can exceed the $5 credit |
| **Fly.io** (1 Machine + 1 volume) | ~$3–6 ($2.78 for 256 MB or $5.57 for 512 MB shared CPU in Singapore + $0.15/GB volume + $0.04/GB egress) | Singapore (`sin`) | High — CLI, `fly.toml`, Dockerfile (repo's Dockerfile is untested) | Volume snapshots (5 days default) | Cheapest managed option, but CLI-driven and Fly itself says single Machine+volume is for dev / low-stakes use |
| **Hetzner Cloud** (VPS, Singapore) | from €5.49/month excl. VAT + backups | Singapore / Germany / Finland | Highest — Linux, systemd, Caddy for HTTPS, firewall, updates | You set them up | Best long-term price/performance if you can administer a Linux server |
| **Your own Mac + Tailscale Funnel** | $0 | This machine | Medium — install Tailscale, run `tailscale funnel 3000` | Local `npm run backup` | Fine for yourself/trusted people; Mac must stay awake and online, Funnel is in beta with bandwidth limits |
| Vercel / Netlify / AWS Lambda | — | — | — | — | **Not possible** — no persistent disk; accounts are wiped |

## Why Render stays the recommendation

- **Least work:** `render.yaml` already describes the service, disk, Node version, health check and env
  vars; Render reads it and creates everything (see `docs/RENDER.md`). HTTPS and a custom domain are automatic.
- **Operational basics included on the paid plan:** dashboard Shell and SSH, health checks, 7-day logs,
  500 build minutes/month, 2 custom domains, automatic DDoS/TLS.
- **Disk facts to know:** 1 GB minimum at $0.25/GB/month; cannot be shrunk later; snapshots are made
  once every 24 h and kept 7 days; Render warns that restoring a disk snapshot is **not** a safe way to
  recover a custom database — rely on Lumen's `npm run backup` (SQLite `VACUUM INTO` + checksums) copied
  off the host.
- **With a disk, deploys are not zero-downtime:** Render stops the old instance, then starts the new one
  (seconds of downtime). That is the safe behaviour for a single SQLite file.
- **Node version:** Render's default for new services became Node 26.15.1 on 2026-12-21. `render.yaml`
  pins `NODE_VERSION=22.18.0` (the version Lumen's tests ran on); without it you would get Node 26.
  `.node-version` in the repo root also pins 22.18.0 for other hosts and tools.
- **Billing reality:** Render charges per second for compute; turning the service off stops compute
  billing. There is no free tier with a disk.

## Railway — notes

- Hobby is $5/month and includes $5 of usage credits; resource rates: memory $10/GB/month, CPU
  $20/vCPU/month, volumes $0.15/GB/month, egress $0.05/GB. A small Lumen install likely fits inside the
  $5 credit, so the bill is roughly the $5 fee — but confirm with your usage.
- Free plan: $5 monthly credits, but services sleep after 5–10 minutes without traffic, volumes are
  capped at 0.5 GB and custom domains are not included.
- One volume per service; no replicas with a volume; a few seconds downtime on redeploy; Singapore
  region (`asia-southeast1-eqsg3a`) exists. Build is Nixpacks (auto-detected) — build command
  `npm ci --omit=dev`, start command `npm start`, mount path `/data`, env vars `NODE_ENV=production`,
  `LUMEN_DATA_DIR=/data`, `TRUST_PROXY=1`; no `render.yaml` equivalent here unless you write a
  `railway.json`/`railway.toml`.

## Fly.io — notes

- Singapore prices: `shared-cpu-1x` 256 MB $2.78/month, `shared-cpu-2x` 512 MB $5.57/month; volumes
  $0.15/GB/month; egress $0.04/GB for Asia-Pacific; snapshots kept 5 days by default (configurable to
  60). With a card, the Free plan includes $5 of usage each month — this workload could fit inside it.
- Fly recommends at least two Machines with volumes for anything important, but two instances cannot
  share one SQLite file, and Volumes are not replicated. So Lumen on Fly is single-Machine: hardware
  failure or a deploy means downtime, and backups are your job. Uses the repo `Dockerfile` (marked
  not build-tested) and the `fly` CLI.

## Hetzner Cloud — notes

- Shared cloud plans start around €5.49/month excl. VAT; Singapore is one of the regions. Cheapest
  compute with good price/performance, but you own the operating system: Node install, systemd unit
  (example in `docs/deployment.md`), Caddy for automatic HTTPS, firewall, unattended upgrades and
  off-box backups. Choose this only if you are comfortable with Linux administration.

## Your own Mac + Tailscale Funnel — notes

- Tailscale Funnel (free, beta) publishes `http://localhost:3000` at
  `https://<machine>.<tailnet>.ts.net` with TLS, relaying through Tailscale without exposing your home
  IP. The Mac must stay awake and Lumen running (`npm start`); bandwidth limits apply and it is a beta.
  macOS needs a Tailscale CLI variant that supports Funnel.
- No monthly cost and the data never leaves your Mac; good for personal use or a small group while you
  decide on a paid host.

## Sources (checked 24 Dec 2026)

- Render pricing: https://render.com/pricing
- Render persistent disks, snapshots, transfer: https://render.com/docs/disks
- Render Blueprint spec: https://render.com/docs/blueprint-spec
- Render SSH and Shell access: https://render.com/docs/ssh
- Render Node.js versions: https://render.com/docs/node-version
- Render custom domains: https://render.com/docs/custom-domains
- Railway pricing: https://railway.com/pricing ; volumes: https://docs.railway.com/reference/volumes ; regions: https://docs.railway.com/reference/regions
- Fly.io pricing: https://fly.io/pricing ; volumes: https://fly.io/docs/volumes/overview/
- Hetzner Cloud: https://www.hetzner.com/cloud/
- Tailscale Funnel: https://tailscale.com/kb/1223/funnel
