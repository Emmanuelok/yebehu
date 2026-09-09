# Deploy Yɛbɛhu from GitHub to Vercel

The repository contains the complete application, local photos/fonts, tests, database schema and all six SQL migrations. Vercel runs native Next.js. The original Sites release continues to use Vinext, D1 and native ChatGPT sign-in. Both targets share the same product code and database rules.

For the existing production project, follow [BACKEND_SETUP.md](./BACKEND_SETUP.md): it provides the exact Google and Microsoft registrations, protected secret names, and the **Connect backend and sign-in** workflow that migrates, configures, deploys and checks the backend.

## Infrastructure

| Component | Vercel deployment |
| --- | --- |
| Application | Next.js 16 / React 19, Node 22, Paris function region |
| Durable database | A remote **libSQL** database in Turso, using encrypted HTTP transport |
| Sign-in | Auth.js, Google, Microsoft/Outlook and optional GitHub OAuth, encrypted secure session cookies |
| Membership | Explicit member allowlists by default |
| Administration | Immutable provider subject IDs in `ADMIN_USER_IDS` |
| Verification | `.github/workflows/ci.yml` on main and pull requests |
| Schema deployment | Manual, environment-scoped `.github/workflows/migrate.yml` |
| Deployment | Vercel Git integration; configuration in `vercel.json` |
| Availability probe | `GET /api/health`: 200 when database/schema are usable, otherwise 503 |

Choose a libSQL database, not the newer Turso engine, for this compatibility adapter. Place it near the Vercel function region. The adapter preserves ordered atomic writes, idempotency receipts, per-statement change counts, and SQLite-specific query behavior. It never stores the database on Vercel's ephemeral filesystem.

## Initial setup

1. Import `Emmanuelok/yebehu` into the intended Vercel team. Use the repository root, Next.js preset, Node 22, `npm ci --no-audit --no-fund`, and `npm run build:vercel`. `vercel.json` supplies the commands. Connect the Git repository if the project was initially created through an API upload. Alternatively, create a GitHub environment called `infrastructure` with secret `VERCEL_TOKEN` and variable `VERCEL_TEAM_ID`, then run **Configure Vercel Git infrastructure**. That workflow creates a Git-linked project with deployment protection or reconciles build settings on an existing matching project; it refuses to repurpose a project linked elsewhere. The Vercel GitHub app must have access to this repository.
2. Provision separate libSQL databases for **preview** and **production**. Add each environment's `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to Vercel. Never point an unreviewed preview at production data.
3. Create Google and Microsoft OAuth web applications, with optional GitHub sign-in. Register `https://YOUR_DOMAIN/api/auth/callback/google`, `/api/auth/callback/microsoft-entra-id`, or `/api/auth/callback/github` respectively. Microsoft must accept organizational and personal accounts to support Outlook/Hotmail. Configure a separate OAuth application for a stable staging hostname; arbitrary PR hostnames require their own allowed callback strategy.
4. Set `AUTH_SECRET` to a freshly generated secret of at least 32 characters. For example, generate it locally with `openssl rand -base64 32` and enter it directly in Vercel. Set provider IDs and secrets using `.env.example` as the list of variable names. Secrets stay out of Git.
5. Set `APP_ACCESS_MODE=private`. Add invited Google members by verified Gmail/Workspace email in `ALLOWED_EMAILS`, or add immutable `google:SUBJECT`, `github:NUMERIC_ID`, or `microsoft-entra-id:TENANT_UUID:SUBJECT` values to `ALLOWED_USER_IDS`. Microsoft and GitHub email claims do not grant membership. Add the intended administrator's immutable ID to `ADMIN_USER_IDS`; it also grants membership. `ADMIN_EMAILS` is used only by the original Sites runtime.
6. Create GitHub environments named `preview` and `production`. Put the appropriate database URL/token in each environment's secrets. Run **Migrate deployment database** from the main branch, first for preview and then for production when ready. Alternatively, run `npm run db:migrate:vercel` locally with that environment securely loaded. Migrations are never run by an application request or normal build.
7. Run `npm run check:deploy` with the intended environment loaded. Deploy from Vercel, check `/api/health`, and verify OAuth, a private notebook, a forecast, a practice order, its retry, and administration. A successful build alone does not prove the database and OAuth are configured.

After configuration, Vercel's Git integration deploys pushes to main and provides previews for other branches. CI runs verification independently; it is **not** automatically a deployment gate. Enable branch protection requiring **Verify platform / verify**, and configure any desired deployment checks in Vercel before relying on them as launch gates. No separate Vercel token is needed for the standard Git integration.

## Database migrations and data continuity

`scripts/migrate-libsql.mjs` applies the immutable SQL in `drizzle/`, in order. Each migration and its checksum receipt commit together. Failed statements roll back, retries skip completed files, and changed/missing applied migrations fail. Concurrent runners are serialized in GitHub; the database receipt also handles duplicate attempts. Do not edit an applied migration. Add a new migration through the existing schema-generation workflow.

This source transfer does **not** export the existing private D1 data. A new Vercel database starts empty. Sites user UUIDs and OAuth provider IDs are different identities. Moving existing forecasts, holdings, private notes, alerts or reports requires a separately reviewed data export/import and an operator-verified identity mapping; matching a submitted email is insufficient. Keep the original release available until continuity is verified. Do not run initial migrations against a pre-populated, untracked database.

Keep database backups and test restore procedures before public use. Roll back application deployments only to versions compatible with the applied schema; do not erase migration records or automatically reverse SQL to roll back code.

## Local verification

```sh
npm ci
npm run typecheck
npm run test:api
npm run build:vercel
```

`npm test` additionally builds the original Sites target and runs the shared UI primitive checks. Vercel adapter tests use real local libSQL, exercising rollback, statement ordering, duplicate receipts, schema replay and auth cookie verification. They do not simulate a remote outage/load test or an actual OAuth-provider callback. Secure authentication cookies require HTTPS for a full local OAuth session; do not disable cookie security for production.

The native Next build intentionally works without credentials so code can be checked safely. An unconfigured deployment preserves all 114 editorial questions, the photo-led featured carousel, topics, collections, search, market briefs and rules in catalogue preview mode. It labels opening estimates, withholds live prices and account balances, and disables saving until services are usable. The sign-in page lists only configured providers and explains when none are available. A later outage after successful loading keeps the last confirmed account data instead. It is not an operational exchange until the above configuration is complete.

## Product launch scope

This remains a virtual-credit forecasting beta. There are no deposits, withdrawals or real-money contracts. The prior `LAUNCH.md` operational and editorial requirements continue to apply. Public account registration is a deliberate change: set `APP_ACCESS_MODE=public` only when membership expansion is intended. Vercel Deployment Protection is a separate project setting controlling who can view the site at all; an account allowlist alone does not hide public catalogue pages.

References: [Vercel Git integration](https://vercel.com/docs/git), [Turso libSQL transactions](https://docs.turso.tech/sdk/ts/reference), [Auth.js](https://authjs.dev/reference/core).
