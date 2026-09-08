# Yɛbɛhu

**GitHub → Vercel:** see [DEPLOYMENT.md](DEPLOYMENT.md) for the complete infrastructure, environment configuration, migrations and deployment flow. The repository supports both the original private Sites release and an independent native Next.js deployment on Vercel.

A Ghana-focused free forecasting network. Members submit probabilities, track their reasoning, follow questions, compare outcomes, join topic leagues, and discuss evidence. This beta has no deposits, withdrawals, cash prizes, real-money trade execution, or real financial contracts. Practice trading uses virtual credits with no monetary value. Starting probabilities are explicitly illustrative until users contribute; crowd probabilities are equal-weighted averages of each member's latest forecast.

## Application

The responsive Vinext/React interface includes Explore, question detail with real revision history, My Forecasts with CSV export and calibration, Watchlist, Intelligence, Community, Profile, Topics, Calendar, Practice Portfolio, and an administrator console. Eight collections connect related topics; comparison supports four questions. Calendar dates can be exported as ICS files. Catalogue: 114 questions across 17 categories, each with an official source, closing time and resolution rule.

D1 stores profiles, forecasts, revision history, bookmarks, comments, suggestions, league memberships, custom markets, immutable outcomes and audit events. Schema is in `db/schema.ts`; versioned SQL migrations are in `drizzle/`.

## Authentication and administration

Sites supplies trusted authentication headers. The server requires both user ID and email for mutations. `ADMIN_EMAILS` is a comma-separated server environment allowlist; when blank, nobody has administrative permissions. Never accept role flags from client requests. Administrators draft and publish questions, pause forecasting, moderate comments, review suggestions and resolve with an evidence URL. An administrator who forecast on a question cannot resolve or void it; a second independent administrator is required. Final outcomes cannot be edited.

## Verification

- `npx tsc --noEmit`
- `node --test tests/forecast-api.test.mjs`
- Build with the Sites build helper as documented by the Sites plugin.

The API suite runs the actual action handler and migrations against in-memory SQLite with test-only authenticated headers. It covers authentication, origin enforcement, validation, revision persistence, aggregation, private data separation, idempotency, comment ownership, administrator permissions, cutoff rules, independent immutable settlement, Brier scoring, and draft visibility. Test fixtures never enter the hosted database.

## Scope and next development work

The private beta is a functioning probability forecasting product. Real-money exchange functionality requires separate legal classification and regulatory clearance, approved payment partners, identity and eligibility checks, safeguarding and reconciliation, order matching and liquidity, market surveillance, and operational controls. None are represented as active real-money features here.

Official releases are reviewed by administrators, not ingested automatically. Search covers the curated catalogue and the source directory. The forecast lab is deterministic probability education, not an AI claim. History returns up to 3,000 revision points per question, and public community lists have bounded result sets; larger scale requires aggregation and pagination. Seed question rules and sources need editorial validation before opening to a broader audience. Public profiles are opt-in; explicit comments are visible to other members. Site audience remains owner-private until deliberately changed.

Images and their attribution appear on `/credits`. The typeface is Inter, licensed under the SIL Open Font License.

## Practice exchange

An LMSR market maker (b=400) prices simulated Yes/No shares. Each account receives 10,000 virtual credits. The API provides quotes and guarded purchase/sale transactions; costs round up and proceeds round down to hundredths of a credit. Only held shares may be sold. Version checks, atomic D1 batch receipts and idempotency keys prevent duplicate spending and conflicting orders. The interface applies a 1% execution protection limit. Outcome collection pays 1 credit per winning share; voids refund the remaining average purchase cost. Practice prices and community forecasts are displayed separately. All data persists in D1.

The expanded API suite verifies trade identity, concurrent overspending prevention, ownership, partial-sale basis, settlement and void refunds. Market publication and resolution remain an editorial workflow against cited official sources. Future events without confirmed schedules carry explicit void conditions; editors must monitor source availability and early outcomes.
