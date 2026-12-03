# Session Progress Log

Running log for agent sessions. Update **Current State** in place; add a dated entry to
**History** at the end of each session (newest first).

## Current State

**Last Updated:** 2026-12-03
**Active Feature:** none. feat-004 (tool runtime and handoff documents) is done, migrations on Supabase included.
feat-016 is blocked on the owner's remaining production setup. M1 is complete (feat-001 to feat-003).

### What's Done

- [x] Bootstrapped from the Leverage Workshop skeleton (alpha-scout `962b09e`): renamed, PRD installed
      as `docs/PRODUCT.md`, demo chat/NFL code and TimescaleDB removed, harness reset
- [x] `DESIGN.md` design system, referenced from `AGENTS.md`; applied to the app in feat-002
- [x] Infrastructure: Supabase `fortuna`, Vercel `fortuna` (functions in `cle1`), https://fortuna.leverageworkshop.com
      with `/api/health/db` and `/api/health/ai` → 200

- [x] feat-001: Drizzle 0.45.4 / drizzle-kit 0.31.11, the twelve PRD tables (RLS on, no policies),
      immutable forecasts (trigger + RESTRICT FK), schema-drift check in `./init.sh`; migrations
      applied to Supabase (2026-11-27)
- [x] feat-002: Brexit fixture (`npm run db:seed:brexit`), run report at `/runs/[runId]` with all twelve
      PRD sections (three built, nine "Not built yet (Mn)"), runs list on `/`, DESIGN.md tokens and fonts
- [x] feat-003: eve 1.5.0 orchestrator, `scenario_parser` subagent and `parse_scenario` workflow tool; per-role models
      in `src/lib/ai/models.ts`; parses stored as runs with tokens and cost
- [x] feat-016 (code): `/settings` assigns the model per role (shared live row, pinned per run), per-user presets,
      Supabase Auth email + password sign-in; defaults now OpenAI GPT-6.x with the judge on Anthropic
- [x] feat-004 (code): tool runtime (`src/lib/tools`, eve wrapper `agent/lib/run-tools.ts`) with run lookup,
      as-of cutoff and the `tool_calls` ledger; `read_document`, `write_document`, `get_brief`; handoff isolation
      by role allowlist in code and by RLS (`fortuna_agent` role + signed token, migrations 0003/0004)

### What's Next

0. feat-016 production setup (owner): migration `0002_model_settings` is on Supabase (seen 2026-12-03); add `SUPABASE_URL` and
   `SUPABASE_PUBLISHABLE_KEY` to Vercel (Production + Preview; values in `docs/INFRASTRUCTURE.md`); in Supabase
   Auth turn sign-ups off and create your account (Auto Confirm). Then sign in on production, save settings and a
   preset, and mark feat-016 done. Until the migration runs, runs use the code defaults and /settings says so.
1. Seed the fixture on Supabase once the owner approves (`docs/INFRASTRUCTURE.md` "Fixture data"): it is
   permanent, since forecasts are immutable. Until then production's run list is empty.
2. Owner reviews the default models (now on /settings; defaults in `src/lib/ai/models.ts`).
3. Owner adds a 100% trace sampling rule in Vercel (Settings → Tracing) so Agent Runs traces appear.
4. Next unblocked features: feat-005 (constraint data tools, needs source terms checked first), feat-007
   (actor and consensus agents) or feat-011 (venue adapters). Role subagents attach the shared tools with one
   file each, e.g. `export default readDocumentTool("judge")` in `agent/subagents/judge/tools/read_document.ts`.
5. Before feat-005 (owner): get the keys and make the decisions in `docs/DATA-SOURCES.md`; start the long-lead
   requests (ACLED account, UCDP token, optional ElectionGuide credentials) now.

## Blockers / Risks

- **eve is a 1.0 release candidate per Vercel's guide**: pin the exact version at install (PRD "Tech stack").
- **Several data sources are non-commercial-only** (PRD "Tools and data sources"): fine for a personal tool.

## Decisions Made

- **Harness lives at the repo root** (`init.sh`, `feature_list.json`, `progress.md`, `session-handoff.md`),
  routed from `AGENTS.md`. `CLAUDE.md` stays a one-line `@AGENTS.md` import.
- **`init.sh` installs only when the lockfile is newer than `node_modules`**, to keep startup fast.
  `--quick` skips `next build`.
- **Every finished request ships as a squash-merged PR** once checks are green (`AGENTS.md` "Shipping").
  The only checks are Vercel's, since `main` has no branch protection.
- **Local ports: app 3200, DB 5433**, so Fortuna runs beside alpha-scout (3100 / 5432). Vercel ignores the
  app port and sets its own.
- **Drizzle schema conventions (feat-001)**: schema in `src/lib/db/schema`, generated SQL in `db/migrations`
  (drizzle-kit journal), applied by `scripts/migrate.ts` via Drizzle's migrator with our TLS config. Migrations run by
  hand on Supabase, never at build time, since Preview and Production share one database. Additions beyond the PRD's
  key fields: `decision_points.label`; `decision_points.position` (PRD `order`, a reserved word); run `finished_at`;
  per-agent tokens/cost/duration on `agent_outputs` (run trace section); `venue` in the `market_snapshots` key, since
  Kalshi and Polymarket IDs are independent. `scenarios.contaminated` has no default, so callers must decide.
- **Forecast immutability**: a trigger rejects DELETE, TRUNCATE and UPDATEs that change any original column; columns
  added later (feat-014's resolution and Brier fields) stay writable. A probability off the code baseline must carry
  `override_reason` (CHECK).
- **RLS on every table, no policies yet**: Supabase's API roles read nothing; the app connects as owner. feat-004 adds
  the handoff-document policy. The "evidence for scores of 2+" rule is left to feat-006's Zod validation, not the DB.
- **Database: Supabase (PRD "Tech stack")**, replacing the skeleton's Aiven + TimescaleDB. Local Docker runs
  `postgres:17` to match Supabase's major version. Plain `pg` + `db/migrations` until Drizzle lands in feat-001.
- **Supabase via the transaction pooler (port 6543)**: the direct host is IPv6-only and unreachable from Vercel.
  TLS is verified against the Supabase Root 2021 CA (fingerprint in `docs/INFRASTRUCTURE.md`).
- **Vercel functions run in `cle1`** (Cleveland), next to Supabase `us-east-2` (Ohio).
- **PRD milestones split into feat-001..015** (2026-11-26, product owner): M1–M6 broken into smaller
  features; feat-005 (constraint tools) may split further per lens.
- **ESLint ignores `.claude/**` and `.agents/**`**: vendored skill example scripts don't pass lint.
- **Design system in `DESIGN.md`** (2026-11-26): adapted from a getdesign.md extraction of The Verge's 2024 site.
  Dark only; Anton / Space Grotesk / JetBrains Mono / Newsreader via `next/font/google`; Tailwind 4 `@theme` tokens
  in §9. It is applied in the same PR as the first UI feature (feat-002), not before.
- **Run report structure (feat-002)**: `src/lib/report/sections.ts` lists the PRD's twelve sections with the
  milestone that fills each; a feature that builds one flips `built` and adds its component to `RunReportView`.
  The page reads through `loadRunReport` (sequential queries: it may get one connection or a transaction).
  Rows render with anchor IDs (`forecast-<id>`, `option-<id>`, …) so later sections can link numbers to rows.
- **Brexit fixture is data, not a run**: fixed IDs (`b2e01600-…`), model `fixture`, null tokens/cost, run cost $0,
  contaminated. Baselines are the PRD's e^(−0.5 × load) arithmetic, checked in `brexit.test.ts`, not computed by
  app code (the aggregation module belongs to M3). Rationales reuse each lens's PRD finding. No market link: the
  PRD's 45¢ contract is illustrative and would mislead the M5 snapshot job.
- **Schema files import with `.ts` extensions** so plain-Node scripts (`scripts/seed-brexit.ts`) can load them.
- **PR template** at `.github/pull_request_template.md`. Core sections follow common industry guidance:
  summary/why, changes, how to review, test plan, risk/rollback. Migrations, config and screenshots are conditional.

- **Parse runs are retry-safe (feat-003)**: workflow steps retry after a commit whose acknowledgement is lost, so
  `storeParse` acts only on a running run (row lock) and `failRun` never overwrites a completed one. A thrown or
  cancelled parse marks the run failed. Later run steps should follow the same rule. Run cost covers role subagents
  only, not the orchestrator's routing calls.
- **Workflow flow route**: the local dev world warns that `/.well-known/workflow/v1/flow` is unauthenticated. On Vercel
  that function has only a queue trigger. Never expose `eve dev` or a self-hosted build publicly.

- **Models live in the database, chosen on /settings (feat-016, owner request 2026-12-01)**: one shared
  `model_settings` row (id = 1) holds the live assignment as JSON merged over the code defaults, so a new role
  needs no migration. A run reads it once when it starts: `beginParse` returns the parser model and the workflow
  opens the subagent with `ctx.agent("scenario_parser", { model })`; the orchestrator's dynamic model is memoized
  per turn. Later roles should follow the same pinning. Saves are checked against the Gateway catalog, since eve
  fails a turn on a model its build-time catalog doesn't list.
- **Supabase Auth for sign-in only (feat-016)**: email + password, invite only. Server-only env names
  (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`), no browser Supabase client; Server Actions and the page each call
  `getSessionUser()` (`getClaims()`), and preset queries filter on the session's user ID. User IDs carry no FK to
  `auth.users` so local Docker Postgres runs the same migrations. Presets are per user; the live settings stay
  shared until runs record who started them (feat-010 adds UI-started runs).
- **Default models (2026-12-01)**: OpenAI GPT-6.1 Terra for the cheap roles (orchestrator, parser, mapper), GPT-6.2
  Sol for actors, constraints and consensus, Anthropic Claude Sonnet 5.5 for the judge (PRD vendor rule).

- **Tool runtime (feat-004)**: a role subagent's tool finds its run through `ctx.session.parent`, the workflow
  call that opened it. Every workflow call that runs a stage of a run must `linkRunCall` it (table
  `run_eve_calls`; the parse does so in `createParseRun`) before opening role subagents. The role is fixed in its
  tool file, and
  the cutoff is the end of the as-of day (UTC) or the call time if earlier. The model supplies none of these, and
  `defineRunTool` rejects inputs named `cutoff` / `as_of`. Tools act only on a `running` run, so later pipeline
  stages must keep the run running while role agents work (today `storeParse` completes it). Every call, failed
  ones included, is a `tool_calls` row, written before the tool runs and completed after; its ID goes back to the
  model so scores can cite it. A tool whose input is content records a stand-in (`write_document`: `{ chars }`).
  Dated tools that take a date range must clamp it to `ctx.cutoff` themselves (the input check only catches
  `cutoff` / `as_of`).
- **Handoff isolation (feat-004)**: allowlist in `src/lib/tools/allowlist.ts`, seeded into
  `fortuna_private.handoff_read_allowlist` (a DB test checks they match; a change needs a migration). Every role reads
  its own role; constraint lenses and consensus read nothing else (not even parser dossiers, which could carry the
  profiles `get_brief` withholds); actors also read the parser; the judge reads all but the market mapper; the
  mapper reads the parser and judge. RLS via `SET LOCAL ROLE fortuna_agent` + a 5-minute HMAC token, signed once
  the transaction has a connection and checked by `fortuna_private.agent_claims()` up front (a rejected token is
  its own error, not "no document"); key generated by the migration (no env var). Defense in depth against tool
  bugs, not a process sandbox. Agents can't update or delete documents. `get_brief` hides the scenario text and
  actor profiles from constraint roles.

## Evidence of Completion

(Per-feature evidence lives in `feature_list.json`.)

## History

### 2026-12-03: feat-004 shipped and migrated

- The feat-004 commit `707b8af` reached `origin/main` without a PR: another session in the same checkout merged
  PR #9 and switched the working tree to `main` mid-session, and `git push -u origin HEAD` then pushed `main`.
  It had passed the full gate and a code review; its Vercel production deploy was green. Owner chose to keep it.
  Lesson: check `git branch --show-current` before committing, and push the branch by name.
- Applied `0003_agent_access_tables` and `0004_agent_access` to Supabase (owner approved; `0002` was already
  there, hashes matched). Verified read-only via the Supabase MCP: five migrations with matching hashes; the three
  new tables with RLS on; 32-byte key; 19 allowlist rows; `fortuna_agent` no login, no BYPASSRLS, held by
  `postgres` with SET (no INHERIT); both policies; only SELECT/INSERT granted; `anon` can't reach
  `fortuna_private`. A rolled-back transaction through `withAgentAccess` on Supabase ran as `fortuna_agent` with
  the token accepted (claim `judge`), and returned to `postgres` after.

### 2026-12-02: feat-004 tool runtime and handoff documents

- Built: migrations `0003_agent_access_tables` (`fortuna_private` schema, allowlist and key tables,
  `run_eve_calls`) and `0004_agent_access` (custom: pgcrypto, `fortuna_agent` role granted to
  the login role, token-checking functions, policies on `handoff_documents`); `src/lib/tools` (token, agent-role
  transaction, run context and cutoff, `runTool` ledger, handoff and brief tools); `agent/lib/run-tools.ts`
  factories; `parse_scenario` links its call to the run; `createParseRun` returns the existing run on a step retry
  and refuses one that has ended. A code review (medium) found 5 important issues and 5 nits; all fixed except
  date-range clamping, which is documented for feat-005.
- Verified: `DATABASE_URL=…:5433/fortuna ./init.sh` (lint, typecheck, drift, 132 tests, next + eve build). Same
  migrations and full test suite on a scratch `postgres:17` whose app role is a non-superuser with CREATEROLE +
  BYPASSRLS and empty `createrole_self_grant`, as on Supabase (checked read-only via the Supabase MCP). Live in
  `eve dev`: a temporary probe subagent (role `political_constraint`, removed afterwards) opened by a workflow tool
  (linked as a second stage of the run) called `get_brief`, `write_document`, `read_document` on its own dossier,
  then an actor dossier: the first three succeeded and the last was refused; all four landed in `tool_calls` with
  the right role, and the write recorded `{"chars": 63}` rather than the text.
- Not done: Supabase migrations (owner step), report sections for the evidence ledger and handoff documents
  (feat-006).

### 2026-12-02: feat-005 access review

- Owner asked for a review of feat-005 and a list of the keys it needs. Wrote `docs/DATA-SOURCES.md`: a
  checklist of accounts, keys and proposed env vars per MVP constraint tool, plus `web_search` provider choice.
- Access terms checked: OpenSanctions API keys no longer cover personal projects (use bulk data + OFAC SDN);
  UCDP needs an emailed token since Feb 2026; ACLED uses OAuth (email + password); ElectionGuide's API needs
  requested credentials. The PRD's Access column should be updated when feat-005 starts. No code changed.

### 2026-12-01: feat-016 model settings, presets and sign-in

- Owner asked for models on a settings page with presets (like gekko), OpenAI 6.x defaults, then Supabase user
  auth with per-user presets (invite only, email + password).
- Built: migration `0002_model_settings` (`model_settings`, `model_presets`, RLS on), `/settings` with grouped
  fields, Gateway autocomplete, preset picker/save/update/delete, `/login`, `src/proxy.ts` session refresh and
  redirect, Server Actions with session checks and Zod + catalog validation; SETTINGS nav link.
- Verified: full gate with DB (105 tests incl. settings/preset DB integration). Live parse through `eve dev` with
  saved settings `openai/gpt-6-luna`: the orchestrator and parser both ran on it (eve trace) and the run recorded
  it. `next start`: `/settings` signed out → 307 `/login?next=/settings`, forged auth cookie also redirected,
  `?next=//evil.example` falls back to `/settings`, wrong password shows "Email or password is incorrect."
  (headless Chromium, 1440 and 375 px, no sideways scroll). Form layout and the judge-vendor error checked in a
  temporary preview page (signed-in production check waits for the owner's account).
- Not done here: Vercel env vars (my write was blocked by a permission check), Supabase migration, sign-ups off,
  account creation; all listed in What's Next.

### 2026-11-30: feat-003 finished (PR #7)

- A Gateway key is now in `.env.local`, so the parse ran live: Brexit (contaminated), a question dated today (not
  contaminated), a future as-of date (refused, no rows) and a parse cancelled mid-run (failed, no partial rows). The
  usage hook wrote tokens and cost; the report page rendered. Evidence in `feature_list.json`.
- Fixed while finishing: a throw or cancel left the run `running`, and a retried `storeParse` would have duplicated
  rows. Two DB integration tests cover it.
- Vercel preview built the `eve` service. The preview's own 401s come from Deployment Protection, so route auth is
  checked on production after merge. Not verified: a run started on Vercel itself, since no route accepts one yet
  without project OIDC.

### 2026-11-27: feat-003 eve setup and scenario parser

- Built: eve 1.5.0 (exact pin); `agent/` orchestrator (`defaultTools: false`, `tool: false`), `scenario_parser`
  subagent (no tools), `parse_scenario` workflow tool (creates scenario + run, calls the parser with a Zod
  `outputSchema`, checks cross-field rules in code with one correction round, stores actors/decision points/options
  and the agent output), `record-usage` hook (writes delegated tokens/cost per run), route auth `[vercelOidc(),
  localDev()]`. Models per role in `src/lib/ai/models.ts` (replaces `AI_MODEL_ID`). Contaminated = as-of before
  today (UTC); future as-of dates are refused. `withEve` in `next.config.ts`; `init.sh` runs `agent:check` and
  `agent:build`.
- Verified: full gate with DB passed (70 tests incl. 23 DB integration). `eve dev` starts; a model call fails only
  for lack of a local Gateway credential.
- Left: (1) live parse with a credential (`AI_GATEWAY_API_KEY` in `.env.local` or `/login` in `npm run agent`),
  confirming the usage hook fills tokens/cost; (2) PR + Vercel preview check that the `eve` service builds;
  (3) owner review of the model choices in `src/lib/ai/models.ts`; (4) Agent Runs needs a trace sampling rule.

### 2026-11-27: feat-002 Brexit fixture and run report

- Fixture data in `src/lib/fixtures/brexit.ts` (PRD "Worked example: Brexit": 4 actors, 2 decision points,
  6 options, 24 constraint scores, 10 agent outputs, 3 forecasts with the judge override), seeded by
  `seedBrexitFixture` via `npm run db:seed:brexit` in one transaction, idempotent.
- Run report `/runs/[runId]`: Summary (feature tile, contaminated pill, override reason one click away), Run trace
  and cost, Scenario breakdown; the other nine sections render "Not built yet (Mn)", and built sections with no rows
  say "No data for this run." Home lists runs. Applied DESIGN.md §9 (tokens, four fonts, dark only), plus root
  `error.tsx` (16.4's `retry` prop) and `not-found.tsx`.
- Verified: `DATABASE_URL=…:5433/fortuna ./init.sh` passed (lint, typecheck, drift, 51 tests incl. 20 DB integration,
  build). Seeded local Docker twice (second run no-op). `next start`: `/` 200, fixture report 200, unknown and
  malformed run IDs 404; headless screenshots at 1440px and 375px checked against DESIGN.md §10.
- Not built (no feature entry): the report's Markdown export, and number-to-row links (anchors exist; the
  sections that link arrive with M2/M3). Run trace shows the eve session ID as text until feat-003 defines the
  Agent Runs trace URL.

### 2026-11-27: feat-001 Supabase verification

- Owner applied `0000_init_schema` and `0001_forecasts_immutable` to Supabase `fortuna` with `scripts/migrate.ts`.
- Verified via the Supabase MCP: all twelve tables in `public` with RLS on; `drizzle.__drizzle_migrations` holds two
  rows whose hashes match the SHA-256 of the local SQL files; `forecasts_immutable_row` and
  `forecasts_immutable_truncate` triggers present; `forecasts.run_id` FK is `ON DELETE RESTRICT`. Security advisor
  reports only the INFO lint `rls_enabled_no_policy` on the twelve tables, which is the intended deny-all until feat-004.
- feat-001 marked done; PR #5 merged.

### 2026-11-26: feat-001 data layer

- Installed `drizzle-orm@0.45.4` and `drizzle-kit@0.31.11` (exact pins). Added the twelve-table schema, migrations
  `0000_init_schema` and `0001_forecasts_immutable`, a Drizzle client (`src/lib/db/client.ts`), `db:generate` and
  `db:drift` scripts, and the drift step in `./init.sh`. Dropped the old runner's empty `schema_migrations` table from
  local Docker (Supabase never had it).
- Verified locally: `npm run db:migrate` twice (second run no-op), then
  `DATABASE_URL=…:5433/fortuna ./init.sh` passed: 24 tests, 15 of them DB integration (tables + RLS, typed round
  trip, immutability incl. TRUNCATE and FK RESTRICT, CHECKs). Drift check confirmed to fail on an unmigrated column.

### 2026-11-26: infrastructure (README step 6)

- Created Supabase project `fortuna` (`us-east-2`, Postgres 17.12) and Vercel project `fortuna` linked to the repo,
  functions moved to `cle1`. Owner set `DATABASE_URL` (transaction pooler); `DATABASE_CA_CERT` set from Supabase's
  published root CA after checking it against both us-east-2 pooler chains. Cloudflare CNAME `fortuna` → Vercel, DNS only.
- Added `.mcp.json` with Cloudflare's MCP server. `AI_MODEL_ID` stays unset until feat-003.
- Verified on https://fortuna.leverageworkshop.com: `/` → 200, `/api/health/db` → 200 `{"ok":true,"postgresVersion":"17.12"}`,
  `/api/health/ai` → 200.

### 2026-11-26: bootstrap from skeleton

- Followed the skeleton README: renamed alpha-scout → fortuna, installed the Fortuna PRD as `docs/PRODUCT.md`,
  removed the streaming chat and NFL tool (the PRD lists a chat assistant as a non-goal) and their
  `@ai-sdk/react` / `streamdown` deps, and replaced TimescaleDB with plain Postgres 17.
- `/api/health/db` now reports the Postgres version (no extension check).
- Verified: `npm run db:up && npm run db:migrate`, then `DATABASE_URL=…:5433/fortuna ./init.sh` passed (lint,
  typecheck, 8 tests incl. 2 DB integration, build). `npm start` on 3200: `/api/health/db` → 200
  (`17.12`); `/api/health/ai` → 503 `GatewayAuthenticationError` as expected with no local Gateway key.
- Earlier the same day: `DESIGN.md` added (#1) and `next` patched 16.4.3 → 16.4.6 for a security advisory (#2).
