# Yɛbɛhu release and operations notes

This release is a private, virtual-credit forecasting beta. It does not implement a licensed real-money exchange, deposits, withdrawals, cash prizes, payment reconciliation, KYC or autonomous external-data ingestion. No public audience expansion is included.

## Connected product workflows

- **Markets → research:** Every market opens its private evidence notebook, analysis agents and alert builder with the question selected. Home discovery includes a personal workspace briefing. The global command menu searches both tools and questions.
- **Research notebook:** Account-owned observations, source URLs, observation dates and support/challenge/context stances. Up to 200 notes per account. Editing uses optimistic version checks. Notes can be exported or deleted; prior analysis snapshots retain the evidence they used. Version counters protect edits but are not a browsable revision archive.
- **Analysis agents:** Evidence analyst, signal scout, portfolio analyst, calibration coach and administrator-only resolution monitor. These are deterministic analytical agents. Each requested run stores the exact scoped context, timestamp, engine version, input fingerprint and output. Reports are immutable, private, paginated and exportable. Agents neither browse nor trade, and never resolve outcomes.
- **Alerts:** Up to 50 saved conditions per account. Practice price, measured community forecast, closing hours and final outcome. Conditions are evaluated on visits and at one-minute visible-page intervals; they are not continuous crossing detection. Each trigger is recorded once per alert cycle. Pause, rearm, delete and mark-read operations persist. Inbox history is paginated; unread counts cover all records. No email, SMS or push sending is configured.
- **Portfolio scenarios:** Exact holdings, remaining average purchase cost, cash, fixed final payouts, expected payout under chosen probabilities, per-question payoff bounds and all-Yes/all-No stresses. Up to 30 saved assumption sets. Reopening uses current holdings; the draft retains its loaded version to prevent another session's edits being overwritten. Marginal marks are not executable liquidation quotes.
- **Forecast lab:** Sequential Bayesian updates with explicit likelihood assumptions, Brier outcome scoring and a save-to-notebook action. Correlated or reused evidence can cause overconfidence; the interface explains the conditional-independence assumption.
- **Market operations:** Draft editing is restricted to unpublished custom markets and requires the loaded version. Suggested questions can prefill a draft. Published terms and final resolutions remain immutable. The queue highlights paused questions and missed resolution deadlines. Audit rows identify their actor for administrators only.
- **Community:** League-specific standings include only public-profile members of that league. Scores use each member's complete forecast record; five resolved questions qualify for ranking.

## Reliability and privacy

Practice orders retain atomic wallet/pool/position version checks, one receipt per request, price protection, owned-share checks and durable uncertain-order cancellation. Account-bound request identities reject stale-tab writes after sign-in changes. Cancelling a key prevents its reuse on another market.

Workspace writes use same-origin authentication, bounded JSON, rate limits, ownership predicates and atomic idempotency receipts. Notes and scenarios use optimistic versions. Alerts use version/status compare-and-set writes and a unique alert-cycle notification. Agent execution cannot mutate trades or outcomes. Successful mutations return without relying on a subsequent state refresh.

Personalized HTML, React server payloads and API responses use private/no-store caching. The initial unavailable state never advertises a market as open when current controls cannot be loaded. Discussion requests are cancellable and stale responses cannot replace newer results. Transaction refresh restarts pagination so new-record bursts cannot create missing history. Transaction search uses a single JSON parameter for matching market IDs, staying inside the D1 bound-parameter limit.

## Verification performed

- Production compilation through the Sites build helper, TypeScript checking and ESLint.
- 56 API/database/calculation checks across `tests/forecast-api.test.mjs` and `tests/workspace-api.test.mjs`, including concurrency, duplicate requests, cross-account access, complete trade export, >3,000-point history, settlement, draft finality, one-time alert events, inbox pagination, scenario values and exact report reproduction.
- Tests execute application SQL against isolated SQLite databases with all generated migrations. Workspace tests enforce D1's 100-bound-parameter ceiling. These are integration and mathematical checks, not browser end-to-end or production load tests.
- Browser QA could not be completed because the authorized preview was blocked by the browser environment's URL policy. That restriction was not bypassed. Responsive layouts and accessible labels were reviewed in source, but visual rendering and full keyboard/mobile interaction require an authorized browser acceptance pass.
- ESLint excludes generated build/test bundles and vendored starter areas. Narrow documented exceptions cover external-state hydration and native top-level Sites authentication links. Nonblocking warnings in legacy UI remain; no lint errors are accepted for this release.

## Before an invited user pilot

1. Complete a browser acceptance pass on desktop and mobile: sign in/out, recover a pending order, trade both sides, revise a forecast, save and conflict an evidence edit, open a saved report, trigger/read/rearm an alert, save/reopen a scenario, and edit/publish a draft.
2. Review every market's source, date, measurable condition and void policy. The catalogue and agents do not automatically verify fresh external news. Pause participation immediately if decisive information is already public.
3. Assign an independent resolution operator before accepting participation on questions the current administrator intends to trade or forecast. Administrative email allowlisting and Site audience access are separate controls. Do not grant broad access to solve a resolution conflict.
4. Confirm incident ownership, a monitored user-support channel, data-rights handling, retention decisions and the desired invited audience. These operational decisions are not supplied by this release.
5. Verify the production data backup/restore procedure and exercise representative concurrent traffic at the intended pilot size. The SQLite suite does not establish production throughput or recovery objectives.

## Before public or real-money launch

Obtain the applicable Ghana-specific legal and regulatory assessment for the exact proposed product. Establish appropriate operating permissions, consumer protections and support. A real-money product additionally needs a separately designed settlement ledger, identity and financial-crime controls, payment integrations, reconciliation, custody decisions and operational review. None of those should be represented by the current practice-credit balance.

## Release discipline

Keep the existing Site identity, source repository and logical D1 binding. Append migrations; never rewrite a migration already applied in production. This release adds `0004_nervous_black_tarantula.sql` and `0005_living_golden_guardian.sql`; the latter adds a constant-default draft version and indexes aligned with user/rowid history reads. Both are schema-only and compatible with the previous worker.

To investigate a defect, preserve the affected order/report/alert identifier, pause the specific market when necessary, inspect server logs and audit records, and reproduce against an isolated database. Do not erase receipts or manually adjust virtual balances to hide an inconsistent outcome. Retain the last successful source and deployment for rollback; database migrations may already have applied even if a worker deployment fails.
