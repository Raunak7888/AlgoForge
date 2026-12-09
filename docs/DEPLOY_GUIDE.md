# Deploying AlgoForge: one Docker image on Railway (Neon + Upstash)

## How it fits together

```
Browser ──HTTPS──> Railway domain ──> Next.js (public $PORT)
                                         │  rewrite /api/*  (baked in at build)
                                         ▼
                                      Express API (127.0.0.1:4000, inside the same container)
                                         ├── Neon Postgres  (DATABASE_URL, DIRECT_URL)
                                         └── Upstash Redis  (REDIS_URL, rediss://)
```

- One container, one public URL. The browser only ever talks to Next.js, so cookies are first-party and CORS is not involved.
- On every start the container runs `prisma migrate deploy` (using `DIRECT_URL`), then starts the API and the web app. If either dies, the container exits and Railway restarts it.
- On every push to `main`, GitHub Actions uploads the repo to Railway, Railway builds the `Dockerfile` into a new image and deploys it. Tests are not run.

## 0. Generate the files

From the repo root:

```bash
bash deploy.sh            # or: bash deploy.sh --build   (also test-builds the image locally)
git add Dockerfile .dockerignore docker railway.json .github docs .gitattributes deploy.sh
git commit -m "Add Railway deployment"
```

Do not push yet: finish steps 1 to 5 first, otherwise the first deploy will fail on missing variables.

## 1. Neon (Postgres)

1. Create a project at neon.tech. Pick a region close to Railway's region.
2. In **Connect**, copy two connection strings:
   - **Pooled** (host contains `-pooler`): add `&pgbouncer=true&connect_timeout=15` to the end. This is `DATABASE_URL`.
   - **Direct** (turn the "Pooled connection" toggle off): this is `DIRECT_URL`. It is used only for migrations, because migrations need a real session (advisory locks) that the pooler does not give.
3. The schema uses trigram indexes (`gin_trgm_ops`). If the first deploy fails with an extension error, open Neon's SQL Editor and run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS pg_trgm;
   ```
   then redeploy.

## 2. Upstash (Redis)

1. Create a Redis database at upstash.com (same region family as Railway, TLS on).
2. Copy the `rediss://default:PASSWORD@HOST:6379` URL (note the double s). This is `REDIS_URL`.

The API treats Redis as optional (rate limiting and caching degrade without it), but you want it working in production.

## 3. Railway project and service

1. railway.com -> **New Project** -> **Empty Project** -> **Add a service** -> **Empty Service**. Name it `algoforge` (or set the `RAILWAY_SERVICE` repo variable in step 5 to whatever you call it).
2. Service -> **Settings** -> **Networking** -> **Generate Domain**. Note the URL, for example `https://algoforge-production.up.railway.app`. You need it for the variables and for Google.
3. Service -> **Variables** -> **Raw Editor**: paste the contents of `docs/railway.env.example`, replace every placeholder, and use the Railway URL for `WEB_APP_URL`, `API_BASE_URL` and `NEXT_PUBLIC_SITE_URL`. Generate the JWT secrets with `openssl rand -base64 48` (two different values).
4. Do not add `PORT`. Railway sets it and the container needs it.

## 4. Google OAuth

In Google Cloud Console -> APIs & Services -> Credentials -> your OAuth client:

- **Authorized JavaScript origins**: `https://YOUR-APP.up.railway.app`
- **Authorized redirect URIs**: `https://YOUR-APP.up.railway.app/api/auth/google/callback`

The redirect URI is built from `API_BASE_URL`, so the two must match exactly.

## 5. GitHub Actions to Railway

1. Railway project -> **Settings** -> **Tokens** -> create a **project token** for the `production` environment. Copy it.
2. GitHub repo -> **Settings** -> **Secrets and variables** -> **Actions**:
   - Secret `RAILWAY_TOKEN` = the project token.
   - (Optional) Variable `RAILWAY_SERVICE` if your service is not named `algoforge`.
   - (Optional) Variable `RAILWAY_ENVIRONMENT` if it is not `production`.
3. Make sure the workflow file is on `main` (`.github/workflows/deploy.yml`).

## 6. First deploy

```bash
git push origin main
```

Watch **GitHub -> Actions -> Deploy to Railway** (build logs stream there) and **Railway -> Deployments**. The first build takes several minutes; later ones are faster thanks to layer caching. The deploy is marked healthy when `/` answers, with up to 5 minutes allowed (migrations run first).

## 7. One-time data setup

Migrations create the tables on boot. The algorithm catalog and your admin user are not created automatically. Run these once from your machine, pointing at Neon (use the **direct** URL):

```bash
# packages/db/.env  ->  DATABASE_URL=<Neon DIRECT url>
pnpm db:seed
pnpm db:verify:catalog
pnpm db:make-admin        # follow the script's prompt / arguments
```

Do not leave your local `.env` pointed at production afterwards.

## 8. Verify

- `https://YOUR-APP.up.railway.app/` loads the landing page.
- `https://YOUR-APP.up.railway.app/api/meta/capabilities` returns JSON (shows whether AI is configured).
- Sign in with Google, open the dashboard, run an analysis.

## Day to day

- Deploy: commit to `main`. That is it.
- Redeploy without a commit: GitHub -> Actions -> **Deploy to Railway** -> **Run workflow**.
- Rollback: Railway -> Deployments -> pick an earlier deployment -> **Redeploy**.
- Skip migrations on boot: set `RUN_MIGRATIONS=false`.
- Custom domain: add it in Railway -> Networking, then update `WEB_APP_URL`, `API_BASE_URL`, `NEXT_PUBLIC_SITE_URL` and the Google URIs. `NEXT_PUBLIC_SITE_URL` is baked in at build time, so trigger a new deploy afterwards.

## Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| Container exits immediately: "missing required environment variables" | A variable from step 3 is not set. The log names it. |
| `prisma migrate deploy` fails with advisory lock / timeout | `DIRECT_URL` is missing or is the pooled URL. Use the non-pooler host. |
| Extension / permission error mentioning `pg_trgm` | Run the `CREATE EXTENSION` statement from step 1. |
| Google sign-in: `redirect_uri_mismatch` | Redirect URI in Google differs from `API_BASE_URL` + `/api/auth/google/callback`. |
| Sign-in loops / cookies not kept | `WEB_APP_URL` / `API_BASE_URL` do not match the URL in the browser (http vs https, wrong domain). |
| Redis errors in logs | `REDIS_URL` must start with `rediss://` for Upstash. |
| Assistant answers arrive all at once instead of streaming | The Next.js proxy is buffering the stream. Try `compress: false` in `apps/web/next.config.ts`. |
| Empty algorithm list / sitemap right after deploy | Seed the catalog (step 7). Pages revalidate every 5 minutes. |
| Build runs out of memory | Raise the Railway service memory, or lower `--max-old-space-size` in the Dockerfile. |
| `PORT ... reserved for the internal API` | You set `PORT` manually on Railway. Delete that variable. |
