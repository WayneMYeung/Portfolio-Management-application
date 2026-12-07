# Portfolio Manager — Technical Onboarding Report

> Audience: New engineer joining the project. Goal: be productive within an hour.
> Repository root analyzed: this directory (`portfolio-app/`).

---

## 1. High-Level Purpose

`portfolio-app` is a **personal / family wealth and portfolio management web application**. It lets a small set of users track multiple investment portfolios (one per family member or strategy), each containing heterogeneous holdings — stocks, ETFs, cash, crypto, structured products and time deposits — across multiple currencies (USD, HKD, TWD, CNY and more).

Core capabilities (per [`README.md`](README.md)):

- Multi-portfolio CRUD with per-portfolio base currency
- Live market data via **Yahoo Finance** (no API key) and FX via **exchangerate-api / frankfurter.app**
- Per-portfolio analytics: market value, P&L, allocation by asset type, currency exposure, concentration risk, annualized volatility, 30-day historical value
- **Investment Strategy** module: target allocation trees with drift report and BUY/SELL trade orders
- Pluggable **AI insights** (mock / OpenAI / Anthropic)
- **PWA** support (installable on iOS/Android), dark-mode UI
- One-command **Docker** deployment for self-hosting on a NAS

### Core Tech Stack

- **Framework:** Next.js 14 (App Router, React 18, TypeScript 5)
- **Auth:** NextAuth v4 (JWT strategy, Credentials provider, bcrypt)
- **DB / ORM:** SQLite via Prisma 5 (schema explicitly designed to be portable to PostgreSQL)
- **UI:** Tailwind CSS, Radix UI primitives, lucide-react icons, Recharts
- **Validation:** Zod
- **PWA:** `next-pwa` with custom Workbox runtime caching for Yahoo & FX endpoints
- **Build / Deploy:** `next build` with `output: 'standalone'`, multi-stage Dockerfile, Docker Compose

See [`package.json`](package.json) and [`next.config.js`](next.config.js).

---

## 2. Entry Points

| Layer | Entry | Notes |
|---|---|---|
| Browser bootstrap | [`src/app/layout.tsx`](src/app/layout.tsx) | Root HTML, fonts, PWA metadata, wraps app in `Providers` |
| App root redirect | [`src/app/page.tsx`](src/app/page.tsx) | `/` &rarr; `redirect('/dashboard')` |
| Auth gate | [`src/middleware.ts`](src/middleware.ts) | `withAuth` from NextAuth; protects everything except `api/auth`, `api/market-data/scheduled`, `/login`, static, PWA assets |
| Auth UI | [`src/app/(auth)/login/page.tsx`](<src/app/(auth)/login/page.tsx>) | Login form |
| Dashboard shell | [`src/app/(dashboard)/layout.tsx`](<src/app/(dashboard)/layout.tsx>) | `Sidebar` + `TopBar` + main scroll area; wraps all protected pages |
| Server API | `src/app/api/**/route.ts` | Next.js Route Handlers — see table below |
| Container bootstrap | [`docker-entrypoint.sh`](docker-entrypoint.sh) | `prisma migrate deploy` &rarr; first-run `prisma/seed.ts` &rarr; `node server.js` |
| DB seed | [`prisma/seed.ts`](prisma/seed.ts) | Creates initial admin user + sample portfolio |

### REST API surface (`src/app/api`)

| Method + Path | File | Purpose |
|---|---|---|
| `*` `/api/auth/[...nextauth]` | [`route.ts`](<src/app/api/auth/[...nextauth]/route.ts>) | NextAuth handler (login/session) |
| `GET` `/api/health` | [`route.ts`](src/app/api/health/route.ts) | Liveness probe used by Docker healthcheck |
| `GET POST` `/api/portfolios` | [`route.ts`](src/app/api/portfolios/route.ts) | List / create user portfolios |
| `GET PATCH DELETE` `/api/portfolios/[id]` | [`route.ts`](<src/app/api/portfolios/[id]/route.ts>) | Single-portfolio CRUD |
| `GET POST` `/api/holdings` | [`route.ts`](src/app/api/holdings/route.ts) | List / create holdings (creates initial BUY transaction + triggers Yahoo backfill) |
| `*` `/api/holdings/[id]` and `/api/holdings/[id]/transactions` | [`route.ts`](<src/app/api/holdings/[id]/route.ts>), [`transactions/route.ts`](<src/app/api/holdings/[id]/transactions/route.ts>) | Per-holding edit + transaction log |
| `GET POST` `/api/market-data` | [`route.ts`](src/app/api/market-data/route.ts) | Refresh Yahoo prices, persist to `Holding.currentPrice` + `PriceHistory` |
| `POST` `/api/market-data/scheduled` | [`scheduled/route.ts`](src/app/api/market-data/scheduled/route.ts) | Same refresh for **all** eligible holdings; `CRON_SECRET` via `Authorization: Bearer` or `X-Cron-Secret` (no session) |
| `POST` `/api/admin/users` | [`admin/users/route.ts`](src/app/api/admin/users/route.ts) | Admin-only: create another user account (family login) |
| `GET` `/api/fx-rates` | [`route.ts`](src/app/api/fx-rates/route.ts) | Returns FX rates with 1h DB caching |
| `GET` `/api/analytics/[portfolioId]` | [`route.ts`](<src/app/api/analytics/[portfolioId]/route.ts>) | Computes full `PortfolioAnalytics` |
| `POST` `/api/ai-insights` | [`route.ts`](src/app/api/ai-insights/route.ts) | Generates / returns cached AI commentary |
| `GET POST` `/api/strategies` + `/[id]`, `/active`, `/evaluate` | [`route.ts`](src/app/api/strategies/route.ts), [`active/route.ts`](src/app/api/strategies/active/route.ts), [`evaluate/route.ts`](src/app/api/strategies/evaluate/route.ts), [`[id]/route.ts`](<src/app/api/strategies/[id]/route.ts>) | Investment strategy CRUD and drift evaluation |

There is **no in-process scheduler**; refreshes are **pull-based** from the browser, `POST /api/market-data` (session), or an **external cron** calling `POST /api/market-data/scheduled` with `CRON_SECRET`.

---

## 3. Architecture Pattern

The codebase is a **Monolithic, full-stack Next.js application with a Layered (n-tier) Architecture** running inside a single process. There is no microservice split — the same Node process serves both UI and API.

```mermaid
flowchart TB
    subgraph Client[Browser / PWA]
        UI[Pages and Components<br/>src/app and src/components]
    end

    subgraph Server[Next.js Server - same process]
        MW[Auth Middleware<br/>src/middleware.ts]
        Routes[API Route Handlers<br/>src/app/api]
        Services[Domain / Service Layer<br/>src/lib]
        DAL[Prisma Client<br/>src/lib/prisma.ts]
    end

    DB[(SQLite<br/>prisma/portfolio.db)]
    Yahoo[(Yahoo Finance)]
    FX[(exchangerate-api / frankfurter)]
    AI[(OpenAI / Anthropic)]

    UI -->|fetch JSON| MW
    MW --> Routes
    Routes --> Services
    Services --> DAL
    DAL --> DB
    Services --> Yahoo
    Services --> FX
    Services --> AI
```

Layer responsibilities:

- **Presentation** — `src/app/(auth|dashboard)/**` pages + `src/components/**` (charts, modals, sidebar). Pages are mostly **client components** (`'use client'`) that call REST endpoints via `fetch`. The `(auth)` and `(dashboard)` parens are Next.js **route groups**, not URL segments.
- **Controller / API** — `src/app/api/**/route.ts`. Each route validates session via `getServerSession(authOptions)`, parses input with **Zod**, then delegates to the service layer.
- **Domain / Services** — `src/lib/**`: pure-ish modules holding business logic and external integrations.
- **Data Access** — [`src/lib/prisma.ts`](src/lib/prisma.ts) exports a singleton Prisma client; schema lives in [`prisma/schema.prisma`](prisma/schema.prisma) with migrations under [`prisma/migrations/`](prisma/migrations).
- **Cross-cutting** — [`src/middleware.ts`](src/middleware.ts) (auth), [`src/lib/auth.ts`](src/lib/auth.ts) (NextAuth config), [`src/lib/utils.ts`](src/lib/utils.ts) (formatters), [`src/types/index.ts`](src/types/index.ts) (shared types).

A few notable patterns:

- **Pluggable provider** in [`src/lib/ai-insights.ts`](src/lib/ai-insights.ts) — `AI_PROVIDER` env var selects mock / openai / anthropic.
- **Strategy pattern** in [`src/lib/strategy-evaluator.ts`](src/lib/strategy-evaluator.ts) — `StrategyEvaluator.evaluate(...)` flattens a recursive strategy tree, maps holdings to leaves by ticker &rarr; keyword &rarr; asset type, and emits a `DriftReport` with trade orders.
- **Multi-tier caching:**
  - In-memory 5-min ticker cache in [`src/lib/market-data.ts`](src/lib/market-data.ts) (`priceCache: Map`)
  - DB-backed 1h FX cache via the `FxRate` table in [`src/lib/fx-rates.ts`](src/lib/fx-rates.ts)
  - DB-backed 1h `AiInsight` cache in `/api/ai-insights`
  - Workbox runtime cache for the same upstream URLs in [`next.config.js`](next.config.js)

---

## 4. Dependency Map (Major Modules)

```mermaid
flowchart LR
    Pages["src/app/(dashboard)/*<br/>pages"] --> Components[src/components]
    Pages -- fetch --> ApiRoutes[src/app/api/*]
    ApiRoutes --> Auth[src/lib/auth.ts]
    ApiRoutes --> Prisma[src/lib/prisma.ts]
    ApiRoutes --> Analytics[src/lib/analytics.ts]
    ApiRoutes --> MarketData[src/lib/market-data.ts]
    ApiRoutes --> Fx[src/lib/fx-rates.ts]
    ApiRoutes --> Strategy[src/lib/strategy-evaluator.ts]
    ApiRoutes --> StrategyReg[src/lib/strategy-registry.ts]
    ApiRoutes --> Ai[src/lib/ai-insights.ts]
    Analytics --> Fx
    Fx --> Prisma
    Strategy --> Analytics
    Auth --> Prisma
    MarketData --> Prisma
    Prisma --> Schema["prisma/schema.prisma + migrations"]
    Components --> Types[src/types/index.ts]
    ApiRoutes --> Types
```

Directory roles at a glance:

- [`src/app/`](src/app) — App Router routes (UI pages + API).
- [`src/components/`](src/components) — Reusable UI; subfolders `charts/`, `holdings/`, `strategy/` group by feature.
- [`src/lib/`](src/lib) — All business logic and integrations. **No service depends on a component**, keeping the server side cleanly separable.
- [`src/types/index.ts`](src/types/index.ts) — Single source of truth for `Portfolio`, `Holding`, `HoldingWithAnalytics`, `PortfolioAnalytics`, `StrategyBucket/Leaf`, `DriftReport`, etc.
- [`prisma/`](prisma) — Schema, migrations, seed.
- [`public/`](public) — PWA manifest, generated service worker (`sw.js`), workbox bundle, offline page, icons.
- [`scripts/generate-icons.js`](scripts/generate-icons.js) — One-off utility to render PWA icons via `canvas`.
- [`Dockerfile`](Dockerfile), [`docker-compose.yml`](docker-compose.yml), [`docker-entrypoint.sh`](docker-entrypoint.sh) — production deployment.

### Data model (Prisma)

```mermaid
erDiagram
    User ||--o{ Portfolio : owns
    Portfolio ||--o{ Holding : contains
    Portfolio ||--o{ InvestmentStrategy : has
    Portfolio ||--|| AiInsight : caches
    Holding ||--o{ Transaction : history
    Holding ||--o{ PriceHistory : timeseries
    FxRate
```

Tables: `User`, `Portfolio`, `InvestmentStrategy` (with `tree` stored as JSON string), `Holding` (with optional `manualPrice` override), `Transaction` (BUY/SELL/DIVIDEND), `PriceHistory`, `FxRate`, `AiInsight`. All cascading deletes are scoped from `Portfolio` downward — see [`prisma/schema.prisma`](prisma/schema.prisma).

---

## 5. Data Flow — Trace of a Dashboard Load

This walks through the most representative read path: user opens `/dashboard`, switches to a portfolio, and sees analytics.

```mermaid
sequenceDiagram
    autonumber
    participant Browser
    participant MW as middleware.ts
    participant Page as DashboardPage
    participant API1 as GET /api/portfolios
    participant API2 as GET /api/analytics/[id]
    participant DB as Prisma + SQLite
    participant Yahoo
    participant FXSvc as fx-rates lib
    participant FXAPI as exchangerate / frankfurter

    Browser->>MW: GET /dashboard (cookie)
    MW->>MW: withAuth -> token valid?
    MW-->>Browser: HTML shell (Next.js)
    Page->>API1: fetch('/api/portfolios')
    API1->>DB: prisma.portfolio.findMany where userId
    DB-->>API1: portfolios[]
    API1-->>Page: { data: portfolios }
    Page->>API2: fetch /api/analytics/{id}
    API2->>DB: portfolio.findFirst with holdings + transactions
    par parallel external calls
        API2->>FXSvc: getFxRates(baseCurrency)
        FXSvc->>DB: read cached FxRate (<1h?)
        alt stale or empty
            FXSvc->>FXAPI: GET latest rates
            FXSvc->>DB: upsert FxRate rows
        end
        FXSvc-->>API2: { base, rates }
    and
        API2->>Yahoo: fetchMarketPrices(tickers)
        API2->>Yahoo: fetchHistoricalPrices per ticker (30d)
        Yahoo-->>API2: prices + history
    end
    API2->>API2: computePortfolioAnalytics(holdings, rates, base, marketDataMap, historiesMap)
    API2-->>Page: { data: PortfolioAnalytics }
    Page-->>Browser: KPI cards, allocation/currency/historical charts, top holdings, AI panel
```

Key implementation detail: the analytics route fans out FX, current prices, and per-ticker history in parallel via `Promise.all` (see [`src/app/api/analytics/[portfolioId]/route.ts`](<src/app/api/analytics/[portfolioId]/route.ts>) lines 33–37), then [`computePortfolioAnalytics`](src/lib/analytics.ts) does all aggregation in pure TypeScript (no DB I/O), making it cheap to re-derive on every request.

A representative **write path** (creating a holding) is in [`src/app/api/holdings/route.ts`](src/app/api/holdings/route.ts):

1. Auth check &rarr; Zod parse &rarr; portfolio ownership check.
2. `prisma.$transaction`: insert `Holding` + initial `Transaction` (BUY).
3. Fire-and-forget `backfillPriceHistory(ticker, holdingId)` — fetches 2 years of daily Yahoo closes and bulk-inserts into `PriceHistory` so historical charts work immediately.

---

## 6. Configuration & Secrets

All configuration is via environment variables. **There is no separate config service or secret manager** — the project deliberately stays simple for self-hosting.

Files:

- [`.env.example`](.env.example) — committed template; document of all supported vars.
- `.env.local` — used by `next dev` (local development).
- `.env` — used by Docker Compose; substituted into [`docker-compose.yml`](docker-compose.yml) (which also sets defaults like `APP_PORT=3000` and a required `NEXTAUTH_SECRET` check).
- `.gitignore` excludes `.env*`.

### Variables consumed in code

| Variable | Used in | Purpose |
|---|---|---|
| `DATABASE_URL` | [`prisma/schema.prisma`](prisma/schema.prisma) | SQLite file path; in Docker mapped to `/app/data/portfolio.db` (volume `portfolio_data`) |
| `NEXTAUTH_SECRET`, `NEXTAUTH_URL` | NextAuth runtime + [`src/lib/auth.ts`](src/lib/auth.ts) | JWT signing & callback URL |
| `SEED_EMAIL`, `SEED_PASSWORD`, `SEED_NAME` | [`prisma/seed.ts`](prisma/seed.ts) | Initial admin user (one-time, gated by `/app/data/.seeded` marker in Docker) |
| `EXCHANGE_RATE_API_KEY` | [`src/lib/fx-rates.ts`](src/lib/fx-rates.ts) | Optional; falls back to keyless `frankfurter.app` |
| `AI_PROVIDER`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | [`src/lib/ai-insights.ts`](src/lib/ai-insights.ts) | Selects insight provider; `mock` is the safe default |
| `APP_PORT`, `DATA_PATH`, `NODE_ENV`, `PORT`, `HOSTNAME` | [`docker-compose.yml`](docker-compose.yml), [`Dockerfile`](Dockerfile) | Container/runtime wiring |
| `YAHOO_FINANCE_BASE_URL` | (declared in `.env.example`, hardcoded in [`market-data.ts`](src/lib/market-data.ts)) | Reserved override |

Secrets handling notes:

- Passwords are hashed with `bcryptjs` (12 rounds) — see [`prisma/seed.ts`](prisma/seed.ts) and [`src/lib/auth.ts`](src/lib/auth.ts).
- The Dockerfile uses `ARG NEXTAUTH_SECRET=build-placeholder` only for build time; the runtime value is injected by Compose and **must** be set (`${NEXTAUTH_SECRET:?...}`).
- There is no rotation, KMS or vault integration — appropriate only for private LAN / Tailscale / Cloudflare Tunnel deployment as documented in the README.

---

## 7. Quick Start for Developers

### Prerequisites
- Node.js **20+**, npm 9+
- (Optional) Docker Desktop for the production-style flow

### Local development (5 minutes)

```bash
# 1. Install
cd portfolio-app
npm install

# 2. Configure
cp .env.example .env.local
# Edit .env.local - at minimum set NEXTAUTH_SECRET (e.g. `openssl rand -base64 32`)

# 3. DB + seed
npx prisma migrate dev --name init
npm run db:seed

# 4. Run
npm run dev
# Open http://localhost:3000
# Default login: admin@family.local / admin123 (override via SEED_EMAIL / SEED_PASSWORD before seeding)
```

### Useful npm scripts (from [`package.json`](package.json))

- `npm run dev` — `next dev`
- `npm run build` — `prisma generate && next build`
- `npm run start` — production server (after `build`)
- `npm run db:migrate` — `prisma migrate deploy` (use in prod / CI)
- `npm run db:studio` — open Prisma Studio (visual DB editor)
- `npm run db:seed` — `tsx prisma/seed.ts`

### Docker (production parity)

```bash
# from portfolio-app/
docker-compose build
NEXTAUTH_SECRET=$(openssl rand -base64 32) docker-compose up -d
docker-compose logs -f
# Healthcheck: GET http://localhost:3000/api/health
```

The container entrypoint runs `prisma migrate deploy`, then runs `prisma/seed.ts` once (gated by `/app/data/.seeded`), then `node server.js` (Next.js standalone output).

### First places to read when extending

1. [`src/types/index.ts`](src/types/index.ts) — all domain models live here.
2. [`prisma/schema.prisma`](prisma/schema.prisma) — DB shape and relations.
3. [`src/lib/analytics.ts`](src/lib/analytics.ts) — the heart of the per-portfolio computation; pure function, easy to unit-test.
4. [`src/lib/strategy-evaluator.ts`](src/lib/strategy-evaluator.ts) and [`src/lib/strategy-registry.ts`](src/lib/strategy-registry.ts) — how target allocations and drift work.
5. [`src/app/api/analytics/[portfolioId]/route.ts`](<src/app/api/analytics/[portfolioId]/route.ts>) — canonical example of how API routes orchestrate auth, DB, external APIs, and pure calculations.

### Conventions to respect

- **Always check session first** in API routes via `getServerSession(authOptions)` and scope every Prisma query by `userId`.
- **Validate inputs with Zod** before touching the DB (see `HoldingSchema`, `CreatePortfolioSchema`).
- **Keep heavy logic in `src/lib`** — route handlers should stay thin orchestrators.
- **Use the `@/` alias** ([`tsconfig.json`](tsconfig.json) `paths`) when importing across `src/`.
- **No raw secrets in code or commits**; everything goes through `process.env` and `.env*` files (gitignored).

---

### Follow-ups addressed in-repo

These were previously documented as onboarding gaps:

- **Tests:** Vitest + `npm run test` — see [`vitest.config.ts`](vitest.config.ts) and `src/lib/*.test.ts`.
- **Multi-user / family logins:** optional `SEED_USERS_JSON` in [`prisma/seed.ts`](prisma/seed.ts); admin-created accounts via [`src/app/api/admin/users/route.ts`](src/app/api/admin/users/route.ts) (`POST`, admin session only).
- **Scheduled refresh:** `POST` [`/api/market-data/scheduled`](src/app/api/market-data/scheduled/route.ts) with `Authorization: Bearer <CRON_SECRET>` or `X-Cron-Secret`; [`src/middleware.ts`](src/middleware.ts) excludes this route from JWT middleware.
- **Price history currency on backfill:** [`backfillPriceHistory`](src/lib/market-data.ts) uses Yahoo quote `meta.currency` when available, falling back to the holding’s `currency` row.

Further ideas remain in README “Future Improvements” (benchmarks, email alerts, full registration UI for self-serve signup, etc.).
