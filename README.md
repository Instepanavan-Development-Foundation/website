# Instepanavan Website

Donation website for Instepanavan Development Foundation.

**Stack:** Next.js 15 + Strapi 5 + PostgreSQL 17 + HRAT

## External Integrations

| Service | Purpose |
|---|---|
| **HRAT** | Donations (one-time and monthly fundraisers), embedded on the donate page |
| **Telegram** | Bot for content management and publishing notifications |
| **Facebook** | Social sharing and page links |
| **LinkedIn** | Social sharing and profile links |

## Local Development

```bash
# Start PostgreSQL 17
docker compose -f docker-compose.dev.yml up -d

# Run backend
cd server && npm install && npm run dev

# Run frontend
cd client && npm install && npm run dev
```

### Donations (HRAT)

Donations are taken by [HRAT](https://hrat.am): each project's `hratSlug` names an HRAT
fundraiser, and `/donate/[slug]` embeds its checkout (`NEXT_PUBLIC_HRAT_CHECKOUT_URL` in
`client/.env`). HRAT charges monthly donations itself; there is no cron on our side.

The funding bars (`/api/projects/:documentId/funding`) add HRAT's captured transactions,
read with `HRAT_SECRET_KEY` in `server/.env` (server-side only), to the Ameriabank history
kept read-only in `payment_logs`.

### Restore Production Data Locally

```bash
# Backup production database (PostgreSQL 15) and download
./scripts/backup-prod-db.sh

# Restore to local PostgreSQL 17 (tests migration)
./scripts/restore-backup.sh
```

**Note:** Production currently runs PostgreSQL 15. Local dev uses PostgreSQL 17. The restore script automatically migrates data during import.

## Deploy

```bash
make deploy          # Pull, build, and deploy
make deploy-prod     # SSH to server and deploy
```

First deployment takes ~10 minutes.

## VPN Access (Superadmin)

Connect via WireGuard to access internal services (databases, APIs).

```bash
# Get VPN config after deployment
ssh instepanavan "cd ./website && docker compose -f docker-compose.prod.yml logs wireguard"
```

**Services accessible:** `postgres:5432` • `server:1337`

---

