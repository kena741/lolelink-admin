# GCP FastAPI backend (admin)

Admin talks to Cloud Run FastAPI. Staging vs production is **only** which base URL is set.

**This branch disables Supabase** (browser client + Next `/api/admin/*` BFF). Missing backend APIs surface as UI errors (`501` / banner), not silent fallbacks.

## URLs

| Env | `NEXT_PUBLIC_API_BASE_URL` / `API_BASE_URL` |
|---|---|
| Staging (default if unset) | `https://zemen-service-backend-staging-558278833956.europe-west4.run.app` |
| Production | `https://zemen-service-backend-prod-558278833956.europe-west4.run.app` |

## Local

```bash
# .env.local
NEXT_PUBLIC_API_BASE_URL=https://zemen-service-backend-staging-558278833956.europe-west4.run.app
API_BASE_URL=https://zemen-service-backend-staging-558278833956.europe-west4.run.app
```

Browser calls same-origin `/api/v1/*` (proxy). Server/SSR uses `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` directly.

Never point a production deploy at the staging API.

## Branches

| Branch | API URL |
|---|---|
| `feat/gcp-api-staging` | staging Cloud Run (default) |
| `feat/gcp-api-prod` | production Cloud Run — set both env vars to the prod URL before deploy; expand remaining domains after staging bookings are stable |

## Admin frontend Cloud Run

| Env | Service | Config |
|---|---|---|
| Staging | `zemen-service-admin-staging` | [cloudbuild-staging.yaml](../cloudbuild-staging.yaml) |
| Production | `zemen-service-admin-prod` | [cloudbuild-production.yaml](../cloudbuild-production.yaml) |

Artifact Registry: `europe-west4-docker.pkg.dev/$PROJECT_ID/zemen-service-admin`

Secrets (dotenv body in Secret Manager):

- `ADMIN_FRONTEND_STAGING_ENV` — must include `NEXT_PUBLIC_API_BASE_URL` (+ `API_BASE_URL`) pointing at **staging** backend
- `ADMIN_FRONTEND_PRODUCTION_ENV` — same for **prod** backend (never staging URL)

### Auto-deploy (Cloud Build triggers)

| Trigger | Branch | Config |
|---|---|---|
| `lolelink-admin-staging` | `staging` | `cloudbuild-staging.yaml` |
| `lolelink-admin-prod` | `production` | `cloudbuild-production.yaml` |

Push/merge to those branches deploys. Manual:

```bash
SHORT_SHA=$(git rev-parse --short HEAD)
gcloud builds submit --config=cloudbuild-staging.yaml --substitutions=SHORT_SHA=$SHORT_SHA .
gcloud builds submit --config=cloudbuild-production.yaml --substitutions=SHORT_SHA=$SHORT_SHA .
```

Live URLs:

- Staging: `https://zemen-service-admin-staging-nhgyab3mba-ez.a.run.app` (also `…-558278833956.europe-west4.run.app`)
- Prod: `https://zemen-service-admin-prod-558278833956.europe-west4.run.app` (after first successful prod deploy)

