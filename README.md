# cardano-gcloud-starter

A minimal TypeScript API that periodically fetches Cardano blockchain data from [Koios](https://api.koios.rest/) and exposes it via two REST endpoints. Built to demonstrate the full GCP Cloud Run deployment pattern: Express API + separate cron service + Cloud SQL PostgreSQL.

## What it does

| Layer | Detail |
|-------|--------|
| `GET /tip` | Returns the latest block tip (hash, slot, epoch, block number) |
| `GET /epochs/latest` | Returns the current epoch info (fees, tx count, start/end times) |
| Cron: `tip-sync` | Runs every minute — fetches `/tip` from Koios, upserts to DB |
| Cron: `epoch-sync` | Runs every 5 min — fetches `/epoch_info` from Koios, upserts to DB |

---

## Prerequisites

- [Node.js 20+](https://nodejs.org/)
- [Docker](https://www.docker.com/) (for the containerised local setup)
- A running PostgreSQL 15+ instance (local or remote)

---

## Option A — Local dev (Node + local Postgres)

### 1. Install dependencies

```bash
npm install
```

### 2. Start a local Postgres instance

```bash
docker run -d --name pg \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  postgres:15
```

### 3. Configure environment

```bash
cp .env.example .env
```

The defaults in `.env.example` work out of the box with the Postgres container above. Edit `DATABASE_URL` if your setup differs.

### 4. Push the schema and generate the Prisma client

```bash
npm run db:push
```

### 5. Start the dev server

```bash
npm run dev
```

This starts the API and cron jobs in a single process (hot-reload via nodemon). The first cron tick fires after one minute; until then the endpoints return `404`.

### 6. Test the endpoints

```bash
curl http://localhost:3000/health
# {"status":"ok"}

curl http://localhost:3000/tip
# 404 until the first cron tick, then the latest block tip

curl http://localhost:3000/epochs/latest
# 404 until the first epoch cron tick (≤5 min), then epoch info
```

---

## Option B — Docker Compose (mirrors Cloud Run split)

Runs two containers — `api` and `cron` — sharing the same image but with different entry points, exactly like production.

### 1. Start a local Postgres (if not already running)

```bash
docker run -d --name pg \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  postgres:15
```

### 2. Push the schema (run once before first boot)

```bash
cp .env.example .env
npm install       # needed for the npx prisma command
npm run db:push
```

### 3. Start the stack

```bash
docker compose up --build
```

The API is available at `http://localhost:3000`. The cron container runs independently and writes to the same database.

### 4. Tear down

```bash
docker compose down
```

---

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Port the API listens on |
| `NODE_ENV` | `development` | `development` enables verbose Prisma query logging |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/cardano_starter` | Postgres connection string |
| `SERVER_API_KEY` | *(empty)* | If set, all API requests must include `X-API-Key: <value>`. Leave blank to disable auth in dev. |
| `KOIOS_BASE_URL` | `https://api.koios.rest/api/v1` | Koios API base URL |
| `KOIOS_API_KEY` | *(empty)* | Optional Koios bearer token for the authenticated tier |
| `TIP_SYNC_SCHEDULE` | `* * * * *` | Cron expression for tip sync (every minute) |
| `EPOCH_SYNC_SCHEDULE` | `*/5 * * * *` | Cron expression for epoch sync (every 5 minutes) |
| `DISABLE_CRON_IN_API` | `false` | Set to `true` to prevent the API container from starting cron jobs (used in production where cron runs separately) |

---

## npm scripts

| Script | What it does |
|--------|-------------|
| `npm run dev` | Start API + cron in one process with hot-reload |
| `npm run build` | Compile TypeScript to `.build/` |
| `npm start` | Run compiled API (`node .build/index.js`) |
| `npm run cron` | Run compiled cron service (`node .build/cron.js`) |
| `npm run db:push` | Push schema changes to DB and generate Prisma client (dev) |
| `npm run db:migrate` | Run pending migrations (production) |
| `npm run db:generate` | Regenerate Prisma client without touching the DB |

---

## GCP deployment

The GitHub Actions workflow at [.github/workflows/deploy.yml](.github/workflows/deploy.yml) deploys two Cloud Run services on every push to `main`.

### One-time GCP setup

1. Create a GCP project and enable the APIs:
   ```
   Cloud Run, Artifact Registry, Cloud SQL Admin, Cloud Scheduler, Secret Manager
   ```

2. Create a **Cloud SQL PostgreSQL 15** instance. Note the connection name: `PROJECT:REGION:INSTANCE`.

3. Create an **Artifact Registry** Docker repository.

4. Create a service account `api-runner@PROJECT.iam.gserviceaccount.com` with these roles:
   - `roles/run.invoker`
   - `roles/cloudsql.client`
   - `roles/secretmanager.secretAccessor`

5. Set up **Workload Identity Federation** for GitHub OIDC so Actions can authenticate without a stored key.  
   [GCP guide](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)

6. Store these secrets in **Secret Manager**:
   - `DATABASE_URL` — your Cloud SQL connection string (using the Unix socket path for Cloud Run)
   - `SERVER_API_KEY` — your chosen API key (can be empty)
   - `KOIOS_API_KEY` — your Koios bearer token (can be empty)

### GitHub secrets required

| Secret | Example value |
|--------|--------------|
| `GCP_PROJECT_ID` | `my-gcp-project` |
| `GCP_REGION` | `us-central1` |
| `GCP_ARTIFACT_REGISTRY` | `us-central1-docker.pkg.dev/my-gcp-project/my-repo` |
| `GCP_SERVICE_ACCOUNT` | `api-runner@my-gcp-project.iam.gserviceaccount.com` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/123/locations/global/workloadIdentityPools/...` |
| `CLOUD_SQL_INSTANCE` | `my-gcp-project:us-central1:my-instance` |

### First deploy — run migrations

The pipeline does not run migrations automatically. After the first deploy, run:

```bash
gcloud run jobs execute prisma-migrate --region YOUR_REGION
```

Or connect to Cloud SQL and run `npx prisma migrate deploy` locally with the production `DATABASE_URL`.

### What the pipeline deploys

| Cloud Run service | Entry point | Min instances | Notes |
|-------------------|-------------|---------------|-------|
| `cardano-starter-api` | `node .build/index.js` | 0 (scale to zero) | Public, `DISABLE_CRON_IN_API=true` |
| `cardano-starter-cron` | `node .build/cron.js` | 1 (always on) | Private, runs node-cron internally |

---

## Project structure

```
cardano-gcloud-starter/
├── .github/workflows/deploy.yml          # GCP Cloud Run CI/CD pipeline
├── prisma/
│   ├── schema.prisma                     # BlockTip + EpochInfo models
│   └── migrations/                       # Auto-generated migration files
├── src/
│   ├── index.ts                          # Express API entry point
│   ├── cron.ts                           # Standalone cron entry point
│   ├── types/koios.types.ts              # Koios response interfaces
│   ├── services/
│   │   ├── prisma.ts                     # Prisma singleton
│   │   ├── koios.ts                      # Axios wrapper for Koios API
│   │   └── ingestion/
│   │       ├── tip.service.ts            # Fetch tip → upsert BlockTip
│   │       └── epoch.service.ts          # Fetch epoch → upsert EpochInfo
│   ├── jobs/index.ts                     # Registers both cron schedules
│   ├── middleware/
│   │   ├── auth.middleware.ts            # X-API-Key guard
│   │   └── cache.middleware.ts           # Cache-Control headers
│   ├── controllers/
│   │   ├── tip/getTip.ts                 # GET /tip handler
│   │   └── epochs/getLatestEpoch.ts      # GET /epochs/latest handler
│   └── routes/
│       ├── tip.route.ts
│       └── epochs.route.ts
├── Dockerfile                            # Multi-stage build (builder + runner)
├── docker-compose.yml                    # Local api + cron containers
├── package.json
├── tsconfig.json
└── .env.example
```
