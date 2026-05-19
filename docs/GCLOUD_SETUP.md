# GCP Setup Guide — cardano-gcloud-starter

This guide walks you through the one-time GCP infrastructure setup required before the GitHub Actions pipeline can deploy successfully. Run every command in order; each step builds on the previous one.

---

## Prerequisites

- [Google Cloud SDK (`gcloud`)](https://cloud.google.com/sdk/docs/install) installed and authenticated (`gcloud auth login`)
- A GitHub repository for this project (public or private)
- Docker installed locally (only needed if you want to test the image before pushing)

---

## 1. Set your shell variables

Set these once at the start of your terminal session. Every command below references them, so you only need to change values here.

```bash
export PROJECT_ID="my-gcp-project"          # your GCP project ID
export REGION="us-central1"                 # Cloud Run + SQL region
export REPO="cardano-starter"               # Artifact Registry repo name
export SA_NAME="api-runner"                 # service account short name
export SQL_INSTANCE="cardano-db"            # Cloud SQL instance name
export GITHUB_ORG="your-github-username"    # GitHub org or username
export GITHUB_REPO="cardano-gcloud-starter" # GitHub repo name
```

---

## 2. Create the GCP project and set it as default

```bash
gcloud projects create $PROJECT_ID --name="Cardano Starter"
gcloud config set project $PROJECT_ID
```

Link a billing account (required for Cloud Run and Cloud SQL):

```bash
# List available billing accounts
gcloud billing accounts list

# Link the account (replace BILLING_ACCOUNT_ID)
gcloud billing projects link $PROJECT_ID \
  --billing-account=BILLING_ACCOUNT_ID
```

---

## 3. Enable required APIs

```bash
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  sqladmin.googleapis.com \
  secretmanager.googleapis.com \
  iam.googleapis.com \
  iamcredentials.googleapis.com \
  cloudresourcemanager.googleapis.com
```

This takes about 30–60 seconds. All seven services must be enabled before the remaining steps work.

---

## 4. Create the Artifact Registry repository

This is where Docker images are stored.

```bash
gcloud artifacts repositories create $REPO \
  --repository-format=docker \
  --location=$REGION \
  --description="cardano-gcloud-starter images"
```

The full registry path (needed for GitHub secrets) is:

```
{REGION}-docker.pkg.dev/{PROJECT_ID}/{REPO}
# e.g. us-central1-docker.pkg.dev/my-gcp-project/cardano-starter
```

---

## 5. Create the Cloud SQL instance

PostgreSQL 15, single-zone (cheapest option — upgrade to HA for production).

```bash
gcloud sql instances create $SQL_INSTANCE \
  --database-version=POSTGRES_15 \
  --tier=db-f1-micro \
  --region=$REGION \
  --storage-type=SSD \
  --storage-size=10GB \
  --no-backup
```

> This takes 3–5 minutes. The `db-f1-micro` tier is free-tier eligible and sufficient for development.

Create the application database:

```bash
gcloud sql databases create cardano_starter --instance=$SQL_INSTANCE
```

Create a database user:

```bash
gcloud sql users create appuser \
  --instance=$SQL_INSTANCE \
  --password=CHOOSE_A_STRONG_PASSWORD
```

Note the full instance connection name — you'll need it later:

```bash
gcloud sql instances describe $SQL_INSTANCE \
  --format="value(connectionName)"
# Output: my-gcp-project:us-central1:cardano-db
```

---

## 6. Create the service account

Cloud Run services run as this identity. It needs three roles: invoke Cloud Run (so it can call itself), connect to Cloud SQL, and read secrets.

```bash
# Create the service account
gcloud iam service-accounts create $SA_NAME \
  --display-name="Cardano Starter API Runner"

# Grant Cloud Run invoker
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/run.invoker"

# Grant Cloud SQL client
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/cloudsql.client"

# Grant Secret Manager accessor
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

---

## 7. Set up Workload Identity Federation (keyless GitHub auth)

This lets GitHub Actions authenticate to GCP using an OIDC token instead of a stored service account key — the recommended approach.

### 7a. Create the Workload Identity Pool

```bash
gcloud iam workload-identity-pools create "github-pool" \
  --location="global" \
  --display-name="GitHub Actions Pool"
```

### 7b. Add the GitHub OIDC provider

```bash
gcloud iam workload-identity-pools providers create-oidc "github-provider" \
  --location="global" \
  --workload-identity-pool="github-pool" \
  --display-name="GitHub Provider" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.actor=assertion.actor" \
  --attribute-condition="assertion.repository == '${GITHUB_ORG}/${GITHUB_REPO}'"
```

### 7c. Bind the service account to the pool

```bash
# Get the pool's numeric project number first
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format="value(projectNumber)")

gcloud iam service-accounts add-iam-policy-binding \
  "$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github-pool/attribute.repository/$GITHUB_ORG/$GITHUB_REPO"
```

### 7d. Get the provider resource name (needed for GitHub secret)

```bash
gcloud iam workload-identity-pools providers describe github-provider \
  --location="global" \
  --workload-identity-pool="github-pool" \
  --format="value(name)"
# Output: projects/123456789/locations/global/workloadIdentityPools/github-pool/providers/github-provider
```

Save this string — it becomes `GCP_WORKLOAD_IDENTITY_PROVIDER` in GitHub.

---

## 8. Store application secrets in Secret Manager

The pipeline pulls these at deploy time and injects them into the Cloud Run services.

### DATABASE_URL

Cloud Run connects to Cloud SQL over a Unix socket (injected automatically when `--add-cloudsql-instances` is set). The socket path format is:

```
postgresql://appuser:PASSWORD@/cardano_starter?host=/cloudsql/PROJECT_ID:REGION:INSTANCE_NAME
```

Create the secret:

```bash
echo -n "postgresql://appuser:CHOOSE_A_STRONG_PASSWORD@/cardano_starter?host=/cloudsql/$PROJECT_ID:$REGION:$SQL_INSTANCE" | \
  gcloud secrets create DATABASE_URL \
    --data-file=- \
    --replication-policy=automatic
```

### SERVER_API_KEY

Optional — leave empty to disable API key auth. If you want auth, set a strong random value.

```bash
# With auth:
echo -n "REPLACE_WITH_A_STRONG_RANDOM_KEY" | \
  gcloud secrets create SERVER_API_KEY \
    --data-file=- \
    --replication-policy=automatic

# Without auth (leave blank):
echo -n "" | \
  gcloud secrets create SERVER_API_KEY \
    --data-file=- \
    --replication-policy=automatic
```

### KOIOS_API_KEY

Optional — leave empty to use the public (unauthenticated) Koios tier.

```bash
echo -n "" | \
  gcloud secrets create KOIOS_API_KEY \
    --data-file=- \
    --replication-policy=automatic
```

---

## 9. Configure GitHub repository secrets

Go to your GitHub repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.

Add each of these:

| Secret name | Value |
|---|---|
| `GCP_PROJECT_ID` | `my-gcp-project` |
| `GCP_REGION` | `us-central1` |
| `GCP_ARTIFACT_REGISTRY` | `us-central1-docker.pkg.dev/my-gcp-project/cardano-starter` |
| `GCP_SERVICE_ACCOUNT` | `api-runner@my-gcp-project.iam.gserviceaccount.com` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | the `projects/…/providers/github-provider` string from step 7d |
| `CLOUD_SQL_INSTANCE` | `my-gcp-project:us-central1:cardano-db` |

You can also set them all at once using the GitHub CLI (`gh`):

```bash
gh secret set GCP_PROJECT_ID --body "$PROJECT_ID"
gh secret set GCP_REGION --body "$REGION"
gh secret set GCP_ARTIFACT_REGISTRY --body "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO"
gh secret set GCP_SERVICE_ACCOUNT --body "$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
gh secret set GCP_WORKLOAD_IDENTITY_PROVIDER --body "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github-pool/providers/github-provider"
gh secret set CLOUD_SQL_INSTANCE --body "$PROJECT_ID:$REGION:$SQL_INSTANCE"
```

---

## 10. First deploy

Push to `main` (or trigger manually) to kick off the pipeline:

```bash
git push origin main
```

Watch the run at `https://github.com/{GITHUB_ORG}/{GITHUB_REPO}/actions`.

The workflow will:
1. Authenticate to GCP using the OIDC token
2. Build and push a Docker image to Artifact Registry
3. Deploy `cardano-starter-api` to Cloud Run (scales to zero, public)
4. Deploy `cardano-starter-cron` to Cloud Run (always-on, private)

---

## 11. Run database migrations

The pipeline does **not** run migrations automatically. Do this once after the first deploy.

### Option A — from your local machine (easiest)

Install the Cloud SQL Auth Proxy:

```bash
# macOS/Linux
curl -o cloud-sql-proxy https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v2.14.1/cloud-sql-proxy.linux.amd64
chmod +x cloud-sql-proxy
./cloud-sql-proxy "$PROJECT_ID:$REGION:$SQL_INSTANCE" &
```

Then run migrations against it:

```bash
DATABASE_URL="postgresql://appuser:PASSWORD@localhost:5432/cardano_starter" \
  npx prisma migrate deploy
```

### Option B — Cloud Run Job (cleaner for CI)

```bash
gcloud run jobs create prisma-migrate \
  --image "$REGION-docker.pkg.dev/$PROJECT_ID/$REPO/cardano-starter:latest" \
  --region $REGION \
  --command "npx" \
  --args "prisma,migrate,deploy" \
  --set-secrets DATABASE_URL=DATABASE_URL:latest \
  --add-cloudsql-instances "$PROJECT_ID:$REGION:$SQL_INSTANCE" \
  --service-account "$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

# Execute it
gcloud run jobs execute prisma-migrate --region $REGION --wait
```

---

## 12. Verify the deployment

```bash
# Get the API service URL
gcloud run services describe cardano-starter-api \
  --region $REGION \
  --format="value(status.url)"

# Health check
curl https://YOUR_SERVICE_URL/health
# {"status":"ok"}

# These return 404 until the cron job has run at least once (wait up to 5 min)
curl https://YOUR_SERVICE_URL/tip
curl https://YOUR_SERVICE_URL/epochs/latest
```

Check cron service logs:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="cardano-starter-cron"' \
  --limit=20 \
  --format="table(timestamp,textPayload)"
```

---

## Architecture summary

```
GitHub Actions (push to main)
        │
        ▼
Artifact Registry ──── Docker image ────┐
                                        │
                          ┌─────────────┴──────────────┐
                          │                            │
                   Cloud Run (API)             Cloud Run (Cron)
                   cardano-starter-api         cardano-starter-cron
                   min-instances: 0            min-instances: 1
                   public                      private
                          │                            │
                          └────────────┬───────────────┘
                                       │
                                Cloud SQL (PostgreSQL 15)
                                cardano_starter database
                                       │
                                Secret Manager
                                DATABASE_URL
                                SERVER_API_KEY
                                KOIOS_API_KEY
```

---

## Common issues

**`PERMISSION_DENIED` on Artifact Registry push**
The service account needs `roles/artifactregistry.writer`. Run:
```bash
gcloud artifacts repositories add-iam-policy-binding $REPO \
  --location=$REGION \
  --member="serviceAccount:$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/artifactregistry.writer"
```

**Workload Identity auth fails with `invalid_grant`**
The `attribute.condition` in step 7b must exactly match your GitHub org/repo slug. Re-check `GITHUB_ORG` and `GITHUB_REPO` values.

**Cloud Run can't connect to Cloud SQL**
Verify the `CLOUD_SQL_INSTANCE` secret matches the output of `gcloud sql instances describe $SQL_INSTANCE --format="value(connectionName)"` exactly (format: `PROJECT:REGION:INSTANCE`).

**`DATABASE_URL` connection refused**
The Unix socket path in the secret must use the form `?host=/cloudsql/PROJECT:REGION:INSTANCE`. TCP connections (`@localhost:5432`) do not work from Cloud Run to Cloud SQL without a VPC connector.
