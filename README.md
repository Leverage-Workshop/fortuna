# Fortuna

A personal forecasting tool for market-moving geopolitical events. A team of AI agents applies
the constraint framework from Marko Papic's *Geopolitical Alpha*: it separates what each actor
wants from what each actor can do, scores every option against political, economic, geopolitical
and legal constraints, and outputs a probability-weighted decision tree. Forecasts are compared
with live Kalshi and Polymarket prices, logged, and scored when the event resolves.

- Product: [`docs/PRODUCT.md`](docs/PRODUCT.md)
- Design system: [`DESIGN.md`](DESIGN.md)
- Infrastructure: [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md)
- Agent guidance and workflow: [`AGENTS.md`](AGENTS.md); status in `progress.md` and `feature_list.json`

Started from the Leverage Workshop skeleton (alpha-scout `962b09e`).

## Stack

| Area | What's in place |
|---|---|
| App | Next.js 16.4 (App Router), React 19.3, TypeScript 5, Tailwind CSS 4, Base UI, Zustand |
| Database | Supabase Postgres 17 in production, `postgres:17` in Docker locally, Drizzle ORM over `pg`; schema in `src/lib/db/schema`, migrations in `db/migrations` |
| AI | eve 1.5.0 agents in `agent/` (orchestrator + role subagents), models per role through AI Gateway in `src/lib/ai/models.ts` |
| Health checks | `GET /api/health/db` and `GET /api/health/ai` |
| Quality gate | ESLint, `tsc`, eve agent check, Vitest (unit + DB integration), Next.js and eve builds, all run by `./init.sh` |
| Hosting | Vercel, with Cloudflare DNS |

## Local setup

Requires Node 24 (`nvm use`) and Docker.

```bash
npm install
cp .env.example .env.local      # defaults point at the local Docker DB
npm run db:up                   # Postgres 17, host port 5433
npm run db:migrate              # applies the Drizzle migrations in db/migrations
npm run db:seed:brexit          # optional: the PRD's Brexit walkthrough as a fixture run
npm run dev                     # http://localhost:3200 (also starts the eve agent)
```

### Running the agent

The eve agent in `agent/` is the run orchestrator; each PRD agent role is a subagent under
`agent/subagents/<role>/`. Today it parses scenarios: give it a scenario and an as-of date, and
the `scenario_parser` subagent's breakdown is stored as a run with its report at `/runs/<runId>`.

```bash
npm run agent                   # eve terminal UI; sign in with /login, or set AI_GATEWAY_API_KEY
```

Then type, for example: `Parse this scenario as of 2026-11-27: Will the ECB cut rates at its
next meeting?` The agent's HTTP routes (`/eve/v1/*`) accept only the local dev server and this
Vercel project's OIDC tokens (`agent/channels/eve.ts`).

## Scripts

| Script | Purpose |
|---|---|
| `dev` / `build` / `start` | Next.js (port 3200); `dev` also starts the eve agent |
| `agent` | eve terminal UI for the agent (`eve dev`) |
| `agent:check` / `agent:build` | eve discovery and compile check / full agent build (both run by `./init.sh`) |
| `lint` / `typecheck` / `test` | ESLint, `tsc --noEmit`, Vitest |
| `db:up` / `db:down` | Local Postgres via Docker Compose |
| `db:migrate` | Apply pending migrations (tracked in `drizzle.__drizzle_migrations`) |
| `db:generate` | Generate a migration from schema changes: `npm run db:generate -- --name <change>` (add `--custom` for hand-written SQL) |
| `db:drift` | Fail if the schema has changes with no migration (run by `./init.sh`) |
| `db:seed:brexit` | Seed the PRD's Brexit worked example as a contaminated fixture run (idempotent; forecasts can't be removed afterwards) |
| `./init.sh [--quick]` | The full pre-push gate: `npm ci` if needed, lint, typecheck, schema drift, agent check, test, builds |

DB integration tests in `tests/` run only when `DATABASE_URL` is exported (Vitest doesn't read
`.env.local`):

```bash
DATABASE_URL=postgresql://fortuna:fortuna@localhost:5433/fortuna ./init.sh
```

## Environment variables

All server-only. Never prefix them with `NEXT_PUBLIC_`. See `.env.example`.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `DATABASE_CA_CERT` | CA PEM for TLS to Supabase (unset locally) |
| `AI_GATEWAY_API_KEY` | Local AI Gateway auth (Vercel deployments use OIDC). Models are set per role in `src/lib/ai/models.ts` |

## Agent skills

`.claude/skills` and `.agents/skills` hold the same vendored skills (one copy per agent tool),
pinned in `skills-lock.json`. ESLint ignores both directories because the skill example scripts
don't pass lint.
