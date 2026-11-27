# AlgoForge

> Visualize algorithms step-by-step, understand what's happening under the hood, and optimize performance with clarity — not guesswork.

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?style=flat-square&logo=prisma)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?style=flat-square&logo=pnpm)

---

## Screenshots

**Landing Page**

![Landing Page](./images/image1.png)

**Google OAuth — Sign In**

![Auth](./images/image2.png)

**Algorithm Analyzer — Binary Search**

![Analyzer](./images/image3.png)

---

## Overview

AlgoForge is a platform for understanding algorithms. Write or paste code, get an AI-assisted analysis of it, and watch arrays, stacks, queues, linked lists, trees, hash maps and graphs change one operation at a time.

## Main features

- **AI code analysis** for JavaScript and Python: summary, time and space complexity, step-by-step breakdown, bottlenecks, anti-patterns, improvements, edge cases and an optimized version of the code.
- **Step-by-step visualizer** driven by a JSON script. The script compiler lives in `@algoforge/visualizer-core` and runs in both the browser and the API. The API can also turn code into a script with AI.
- **Algorithm library** with categories, difficulty levels, tags, complexity data and search.
- **Assistant chat sessions** about your code and analyses.
- **Saving and sharing**: saved visualizations, analysis history, an autosaved editor draft and public share links.
- **Google sign-in** (OAuth 2.0), device sessions and an admin role.

The AI features are optional. Without `GEMINI_API_KEY` and `AI_MODEL` the API reports them as unavailable through `/api/meta/capabilities`.

## Technology stack

- **Web:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Monaco editor, TanStack Query, Zustand.
- **API:** Express 4, Zod 4, JSON Web Tokens, Google OAuth (`google-auth-library`), Google Gemini (`@google/genai`).
- **Data:** PostgreSQL 17 through Prisma 5, Redis 7 (cache, rate limits, quota counters).
- **Tooling:** pnpm workspaces, Vitest, ESLint, tsup, tsx, Knip, GitHub Actions.

## Monorepo architecture

```mermaid
flowchart TD
    web["apps/web (Next.js)"] -->|"/api/* rewrite"| api["apps/api (Express)"]
    web --> contracts["@algoforge/contracts"]
    web --> vizcore["@algoforge/visualizer-core"]
    web --> analysis["@algoforge/analysis"]
    api --> contracts
    api --> vizcore
    api --> analysis
    api --> db["@algoforge/db (Prisma)"]
    db --> vizcore
    vizcore --> contracts
    contracts --> analysis
    db --> pg[("PostgreSQL")]
    api --> redis[("Redis")]
    api --> gemini["Google Gemini API"]
```

### Workspaces

- `apps/web` (`@algoforge/web`): the Next.js application. Forwards `/api/*` to the API (see `API_URL`).
- `apps/api` (`api`): the Express API: auth, analysis, assistant sessions, visualizations, shares, drafts, search and admin.
- `packages/analysis` (`@algoforge/analysis`): Zod schemas for analysis results and history.
- `packages/contracts` (`@algoforge/contracts`): shared API contracts: route table, request and response schemas, limits and the OpenAPI generator.
- `packages/db` (`@algoforge/db`): Prisma schema, migrations, seed and maintenance scripts.
- `packages/visualizer-core` (`@algoforge/visualizer-core`): the framework-free visualizer script compiler, analyzer and catalog scripts.

## Prerequisites

- Node.js 24.15.0 (see `.nvmrc`)
- pnpm 12.15.0 (pinned in `package.json` as `packageManager`)
- Docker, for the local PostgreSQL 17 and Redis 7 containers
- A Google OAuth client (required to sign in) and, optionally, a Gemini API key for the AI features

## Installation

```bash
pnpm install
```

## Environment setup

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Edit `apps/api/.env`: the Google client id and secret and the two JWT secrets are required. Register `http://localhost:4000/api/auth/google/callback` as the OAuth redirect URI (it is `<API_BASE_URL>/api/auth/google/callback`). Every variable is documented in the example files.

## Database setup

Prisma commands run from `packages/db`, so `DATABASE_URL` must be available there (a `packages/db/.env` file or your shell environment). The local containers listen on port 5433 for PostgreSQL and 6379 for Redis.

```bash
pnpm docker:up
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
```

`pnpm db:seed` fills a development database and refuses to run in production. To make a user an admin after they have signed in once:

```bash
pnpm db:make-admin you@example.com
```

## Development

```bash
pnpm dev
```

This starts the API (port 4000) and the web app (port 3000). To run them separately:

```bash
pnpm dev:api
pnpm dev:web
```

`./dev.sh` (Git Bash, macOS or Linux) starts the Docker services, applies migrations and runs both servers; Ctrl+C stops everything.

In development the API serves its OpenAPI document at `/openapi.json`, generated from `@algoforge/contracts`.

## Testing and linting

```bash
pnpm test
pnpm typecheck
pnpm typecheck:web
pnpm lint
pnpm lint:web
```

`pnpm test` runs the contracts, API, web and visualizer-core suites. `pnpm lint` covers the API; `pnpm lint:web` covers the web app. To list unused files and exports in the web app:

```bash
pnpm --filter @algoforge/web knip
```

## Build

```bash
pnpm build
pnpm build:api
pnpm build:web
```

`pnpm build` generates the Prisma client, then builds the API and the web app. To run a production build:

```bash
pnpm --filter api start
pnpm --filter @algoforge/web start
```

## CI

```bash
pnpm run ci
```

`pnpm ci` is pnpm's built-in clean-install command and does not run the repository script, so use `pnpm run ci`. The script runs, in order: `db:generate`, `typecheck`, `typecheck:web`, `lint`, `lint:web`, `test`, `build:api` and `build:web`.

The GitHub Actions workflow in `.github/workflows/ci.yml` runs on pull requests and on pushes to `main`. It starts PostgreSQL and Redis services, applies the migrations and runs `pnpm run ci` with dummy credentials. It never uses real secrets.

---

## Author

**Raunak Yadav** — Full-Stack & DevOps Engineer  
[GitHub](https://github.com/raunakyadav) · [Portfolio](https://raunakyadav.dev) · [LinkedIn](https://linkedin.com/in/raunakyadav)
