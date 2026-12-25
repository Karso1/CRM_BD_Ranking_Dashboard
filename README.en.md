# UPay Operations Platform

[中文](README.md) · [Production](https://upaydashboard.com/) · [Staging](https://staging.upaydashboard.com/)

This project turns UP Business (UPB) and UPay Wallet (UPW) exports, agent relationships and targets into traceable operating metrics, authenticated dashboards and a client-onboarding view. This guide reflects the **source and release state on 2026-11-26**. Dated investigations describe historical states; this README and current implementation take precedence.

The system has three parts: **local acquisition/calculation, controlled data publication, and cloud dashboards/account management**. The API client module is now available in both environments. Full approval histories, comment synchronization and automated lifecycle workflows remain future work. This is an operations tool, not a financial ledger or replacement for Lark approvals.

## Shipped capabilities

- UPB missing-day detection, six daily sources, including four consumption channels, large-export splitting, refreshed successful manual-card mapping snapshots, validation and installation.
- UPW exports cards, daily transactions and relationship segments through the existing signed-in Chrome. Local import validates, backs up, merges UID deltas and updates coverage.
- Fast and full calculation modes for both platforms; independent staging/production resources; production publication reuses accepted outputs.
- Month/range/BD filters, trends, contribution, agent/API rankings, profiles, activity and permission-controlled exports. All-history defaults to the available range beginning 2026-01-01.
- API client details, status/current-step/BD filters, complete status counts, clickable count filters, submitted-date and application-age sorting. Excel updates originate from the desktop tool, not the website.
- Administrator TOTP, initial-password changes, personal security, web account management, editable access scopes/feature permissions and device-authorized primary-account recovery in both environments.
- Shared navigation, English/Chinese and system/light/dark appearance on login and business pages, with separate theme preferences per environment.

Latest release: [production release record](docs/PRODUCTION_RELEASE_2026-11-26_CN.md). A Git push, website deployment and business-data publication are distinct operations; pushing source does not automatically perform the other two.

## 1. End-to-end architecture

```mermaid
flowchart LR
  A[UPB backend / existing UPW Chrome] --> B[Exports and manifests]
  B --> C[Local validation / backup / raw archive]
  R[Relationships / targets / UID deltas] --> D[Python ETL and quality reports]
  C --> D
  D --> E[Staging CSVs and acceptance receipt]
  E --> F[Staging Sheets / Apps Script]
  F --> G[Staging Worker / KV / website verification]
  G --> H[Human acceptance]
  H --> I[Promote identical accepted outputs]
  I --> J[Production Sheets / Apps Script / KV]
  J --> K[Server-scoped dashboard]
  X[Lark approval Excel] --> Y[Local client merge / backup / readback]
  Y --> Z[Environment-specific CRM KV]
  Z --> K
  S[Independent account/session Durable Objects] --> K
```

| Layer | Technology | Responsibility and source of truth |
| --- | --- | --- |
| Acquisition | Python, Playwright, Chrome extension | Submit filters, wait for queries, process exports, split ranges and recover progress |
| Local ETL | Python, pandas, openpyxl | Parse Excel/CSV, deduplicate, map cards/UIDs, apply refunds/FX, produce daily/monthly metrics and exceptions |
| Publication | Shared Python pipeline, Apps Script | Refresh staging inputs, enforce environment locks/output hashes, read back and accept before promotion |
| Aggregate storage | Google Sheets + Cloudflare KV | Sheets hold calculated aggregates; KV holds published environment-specific snapshots; visitors do not trigger calculations |
| Web | React, TypeScript, vinext/Vite, Workers, Recharts | Filters, charts, tables, Excel/PDF export, themes and languages; Worker gates pages, assets and APIs |
| Identity | SQLite-backed Durable Objects, scrypt, TOTP, cookies | Strongly consistent per-account credentials, MFA, sessions, status and permissions; directory and audit objects |
| Onboarding | Lark Excel → local converter → CRM KV | Merge by request number, back up and verify by readback; no live Lark API integration yet |

`db/` and `drizzle/` are scaffold files, not evidence that operational data uses D1. Account state uses Durable Objects; aggregates use Sheets/KV; source-level exports remain local.

## 2. Metric rules: export windows are not accounting dates

These are the **implemented rules**, not a proposed future specification. An export window determines which records are acquired; it does not necessarily determine their final reporting date. Changing date/status/amount/ownership rules requires source-coverage checks, a full staging recalculation and review of historical differences.

| Source | Export/input condition | Current calculation |
| --- | --- | --- |
| UPB card openings | Exported by application time | Successful openings with a positive opening fee, dated by success time with application-time fallback; virtual/physical split; newer order versions replace older versions before status/fee filtering |
| UPB manual cards | Full activation/binding/opening-success snapshot | Card-to-agent mapping only, not daily opening counts; zero-fee cards can still contribute mappings |
| UPB recharge | Exported by creation time | Successful status, recharge amount and creation date; **not yet actual-paid amount plus update time** |
| UPB transactions | Passto/Reap exported by update time; STX by transaction time; main-order filter | All channels currently aggregate by the row's transaction time. Compatible statuses include settled, authorization-success, completed and success; supported business types include purchases, cash withdrawals, refunds and redemptions. Flows net and deduplicate using status priority; **not settled purchases only** |
| UPB Photon | Main orders exported by UTC+0 update time | Report by update time. Include settled purchases using the USD transaction amount and deduplicate by main order ID. |
| UPW registration/cards | Relationship baseline + UID deltas; successful card snapshot | Unique users by registration date; unique user-card IDs by creation date, split by virtual/physical type |
| UPW net consumption | Daily completed transactions in UTC+8 | Completed purchases + ATM withdrawals − refunds using user-card flow; newer order versions replace duplicate exports |

UPB business days use **UTC+0**; UPW uses **UTC+8**. The operator's computer timezone is not the business timezone. Calendar-day arithmetic separately avoids daylight-saving errors.

For Passto HKD, UPB uses historical USD/HKD rates from FRED DEXHKUS (Federal Reserve H.10): `USD = HKD / HKD_per_USD`, using the transaction date and the most recent published date on market holidays. Rates and audit outputs are retained locally. UPB total amount combines successful recharge for recharge-mode clients and net consumption for shared-mode clients. Cooperation modes, public BD lists and targets come from relationship configuration, not transaction exports.

UPW maps the immediate upstream UID first, then the root-agent UID, retaining existing explicit exceptions. Internal/unconfigured ownership outside the public BD list is grouped under UPay in-house. This reporting rule is separate from permission to view in-house data. Relationship deltas merge by UID; neither file generation dates nor counts alone prove complete import coverage.

Detailed rules: [UPB calculation](tools/upb-daily-pipeline/README_CN.md), [UPW calculation](tools/upw-daily-pipeline/README_CN.md), [UPB export](tools/upb-download/README.md), [UPW import](tools/upw-download/README.md).

## 3. Daily operation and desktop layout

Open `UPay每日数据操作台/00-打开操作中心.command`. Export UPW through the existing Chrome first, then follow:

| Menu | Operation |
| --- | --- |
| 1 | Download/backfill UPB sources |
| 2 | Import UPW latest export → fast calculation → staging update; stop on any failure |
| 3 | Fast UPB calculation and staging update |
| Review | Check cutoff dates, amounts, cards, ownership and targets on staging |
| 4 | Publish accepted UPW outputs to production |
| 5 | Publish accepted UPB outputs to production |
| 6 | Open the local status report: an acceptance snapshot, not live website monitoring |
| 7 / 8 | Verify UPW / UPB staging again without recalculation or duplicate upload |
| 9 / 10 | Open staging / production |
| 11 | UPW already imported: fast staging update only |
| 12 / 13 | Full UPB / UPW historical recalculation to staging; after review use 5 / 4 |

Downloaded, imported, staging-accepted and production-published are separate states. Handle each platform independently. If an upload response is uncertain, use verification-only first.

`02-原始数据` contains actual UPB/UPW directories, not aliases. UPW files are organized by transaction month, cards, relationships and mapping/targets; imports archive automatically. `06-账号管理` contains separate device-recovery launchers; routine team management is on the website. In `07-API客户更新`, place the latest Excel, run 02 for staging and, after review, 03 for production.

Desktop launchers are installed for a specific local checkout. The repository contains tool source, not recovery private keys, raw Excel or browser sessions. A new computer needs launchers and private configuration restored separately. See [console](tools/operations-console/README.md), [raw-directory migration](docs/RAW_DATA_MIGRATION_2026-11-11_CN.md) and [UPW layout](docs/UPW_DATA_LAYOUT_CN.md).

## 4. Fast calculation without freezing historical corrections

Both fast modes **cache parsing of unchanged files while recalculating the complete business history**. They do not append yesterday's aggregates to old totals.

1. SHA-256 identifies file contents; parser fields, code/cache versions and dependency versions participate in cache identity.
2. Cache hits reuse raw rows. New/changed files are parsed again. Corruption or cache-write failure falls back to source reads.
3. Current relationships, modes, targets and UID deltas still participate in global deduplication, mapping, FX and daily/monthly aggregation on every run.
4. Full mode bypasses caches and rereads all local history using the same business calculation. Backend historical corrections must first be exported again; neither mode fetches them implicitly.
5. Checksummed compressed JSON preserves leading zeros, missing values and types without pickle deserialization. A source changing during a read stops the run.

Historical local checks recorded UPB full-with-cache-build at 534.48 seconds versus 144.18 seconds for a full cache hit, with nine byte-identical outputs. UPW recorded 16.27 seconds without cache versus 8.02 seconds fast, with seven identical outputs. These are specific-input observations, not performance guarantees, and exclude upload time. See [UPB modes](docs/UPB_CALCULATION_MODES_CN.md) and [UPW modes](docs/UPW_CALCULATION_MODES_CN.md).

## 5. Environment and publication safeguards

Staging refreshes input copies → calculates → uploads to staging Sheets → reads back daily amounts/cards/targets → refreshes/verifies the website snapshot → records success. Receipts include code digests and output hashes. Production checks the receipt, environment and hashes, then publishes those accepted CSVs **without recalculation**. Changed code or outputs require a new staging run.

| Resource | Staging | Production |
| --- | --- | --- |
| Worker | `upay-bd-ranking-staging` | `upay-bd-ranking` |
| Domain | staging.upaydashboard.com | upaydashboard.com |
| Aggregate connections / KV | Separate staging Sheets, Apps Script, KV | Separate production resources |
| Identity / recovery | Separate DO state, sessions and recovery public key | Separate DO state, sessions and recovery public key |
| Client update | Local staging target | Explicit local production target |

Code rollback does not roll back Sheets, KV or account state. Back up sources, release data and private configuration separately. Multi-sheet writes are not yet atomic; immutable batches and pointer-based promotion remain future work.

## 6. Authentication, MFA and authorization

`worker.ts` runs `securityAccess` before serving assets, pages or data APIs. Each account has a SQLite-backed Durable Object; the directory stores names and audit entries. Passwords use salted scrypt, authenticator seeds use account-bound authenticated encryption, and cookies use Secure, HttpOnly and SameSite=Strict. POST requests additionally enforce same-origin and CSRF. TOTP includes replay checks, failure limits and session-stage gates.

First administrator sign-in migrates existing credentials → enrolls a TOTP authenticator → changes the initial password → opens the dashboard. Random temporary passwords issued for team account creation or reset remain valid until the owner changes the password or an administrator resets it again. Passwords already issued with an expiry still honor it. Password/status/permission resets revoke relevant old sessions. Staging accounts and passwords are not copied to production.

| Permission | Effect |
| --- | --- |
| Assigned BD only | Server returns only that BD's daily/monthly rows, profiles and client applications |
| All BDs, excluding in-house | Excludes UPay in-house from aggregates and details, not just one visible row |
| All data, including in-house | Full authorized business scope |
| Export reports | Independent grant; no longer hard-coded to primary-only |
| View API client update | Independent grant; client records remain scoped by BD/in-house access |
| Manage BD accounts | Delegated administrators manage BD accounts only and cannot promote themselves or manage the primary account |

The primary account can create/disable/edit/reset team accounts. Editing does not repeat password entry; password/MFA resets require confirmation only, with optional MFA-reset reason. Authorization, session revocation and auditing remain enforced. Account creation retains identity re-verification. Current password limits are 6–128 characters; administrators must use MFA.

Security pages load on demand and retain independent views for short navigation switches; returning after 30 seconds or using refresh reloads the page. Hidden views clear typed credentials/OTPs and do not retain one-time secret pages. Account lists do not fetch business dashboards; creation/editing loads BD choices in parallel, and editing reads only the selected account. Every submission still checks current sessions, permissions and CSRF.

**Assigned BD is a searchable dropdown** populated from the environment's actual dashboard BD names, not historical account input. Server-side validation rejects misspellings and in-house labels and stores the canonical dashboard name.

If the primary cannot sign in, use that environment's local launcher in `06-账号管理`. An independent Ed25519 device key signs a request; the server checks environment, a two-minute window and a one-use nonce, then clears old credentials/MFA/sessions and issues a one-hour temporary password. There is no public browser recovery entry. Possession of the private key grants recovery authority: protect and back it up separately. The owner reenrolls MFA and changes the password afterward. [Security guide](docs/STAGING_ACCOUNT_SECURITY_CN.md).

## 7. Client-onboarding data boundaries

Lark Excel → required-field validation (request number, status, legal entity) → merge by `Request No.` → old-snapshot backup → selected-environment KV update → readback comparison. Records absent from the latest file are retained. Limits are 2 MB and 5,000 applications. Each environment is updated separately. Real client records are not compiled into frontend assets.

Application age uses submission date, with available completion date for ended applications. An export without node transitions or comments **cannot determine real current-step waiting time or reconstruct approval history**. Those require reliable instance/task/comment sources. Stable company-to-live-agent IDs, bidirectional approval updates and collaborative CRM workflows are not yet implemented. [Desktop updater](tools/api-client-update/README.md).

## 8. Engineering concepts and implementation map

| Concept | Implementation / entry point |
| --- | --- |
| ETL, dimensions, deduplication, reconciliation | `tools/upb-daily-pipeline/`, `tools/upw-daily-pipeline/`: separate source facts, mappings, targets and aggregates |
| Asynchronous browser automation | `tools/upb-download/`, `tools/upw-download/chrome-extension/`: query completion is not inferred solely from fixed waits or changed counts; recovery retains progress |
| Content-addressed caching and invalidation | UPB `build_business_history.py`, UPW `wallet_table_cache.py`: hashes, versions, validated serialization; cache parsing only |
| Idempotency, recovery, release gates | `tools/daily-operations/90-系统维护/`: locks, hashes, acceptance receipts and readback; verify uncertain writes instead of repeating them |
| Edge services and controlled snapshots | `app/api/dashboard/route.ts`, `worker.ts`: environment validation, last complete KV publication, trusted sync separated from visitor reads |
| Authentication state machines and consistency | `lib/security-account.ts`, `security-objects.ts`: enroll/challenge/change/full stages, per-account SQLite, immediate revocation |
| Authorization and row-level scope | `lib/security-http.ts`, `lib/bd-scope.ts`, `lib/api-clients.ts`: separate feature grants, server-side slicing and aggregate reconstruction |
| Web security | `lib/security-crypto.ts`, `security-pages.ts`: hashes, TOTP, authenticated encryption, CSRF, nonce CSP, escaping, rate limits, signed device requests |
| Product interaction and accessibility | `app/page.tsx`, `components/`: shared navigation, themes, languages, sorting, searchable keyboard-operable dropdowns; UI validation never replaces server checks |
| Regression and reproducibility | `tests/`: synthetic data, fast/full output comparisons, Miniflare Worker/DO runtime, scope and recovery-environment isolation |

## 9. Development, testing and deployment

Use Node.js >=22.13 and Python 3 with the calculation tools' requirements. A clone does not restore real inputs or cloud authorization.

```sh
npm ci
npm run check:pipeline         # Python + Apps Script source parity + Node tests
npm run build:staging
node scripts/generate-worker-types.mjs
npx tsc --noEmit
# Deploy website code only after authorization and staging acceptance
npm run deploy:staging
npm run deploy:production
```

The local Node 26 isolated test runner has experienced a native crash. Run its Node portion separately with `node --test --test-isolation=none tests/*.test.mjs tests/*.test.cjs` when needed; Python tests and Apps Script parity checks still must run. A runner crash is not a pass. Full real-data recalculation and live-backend acceptance require separate authorized local checks.

Build with the correct `NEXT_PUBLIC_DEPLOYMENT_ENV`; Vite generates target Worker/KV/DO settings. DO migrations are environment-specific: never copy historical staging-reset migrations to production. Preserve existing secrets during deployment. Initial provisioning separately requires recovery public keys, private sync configuration and cloud permissions. Use pinned project tooling for deployment, generated types and verification.

**Never commit** raw Excel/CSV, client snapshots, download/FX/parser caches, browser profiles, logs/backups, `.env*`, private sync settings, real credentials, recovery private keys or actual import-coverage manifests. Test credentials are synthetic. This public repository contains source, synthetic tests and documentation, not the business database. A Git push is not evidence of an online deployment.

## 10. Next priorities

1. **Reliable delivery:** CI, freshness/failure alerts, immutable batches and atomic version pointers; rehearse source-data and device-key recovery.
2. **Metric governance:** version dates/statuses/FX rules and effective-dated ownership; re-export backend corrections and reconcile historical differences.
3. **Client lifecycle:** stable customer IDs and one-to-many company/live-agent mapping, with scoped links into dashboards; then tasks, alerts and outcome tracking.
4. **Approval synchronization:** obtain required permissions and ingest node/comment events with cursors, idempotency, retries and manual-import fallback.
5. **Team/product readiness:** transactional business storage, private attachments, versioned configuration, tenant isolation and billing as justified. Single-company account scopes are not multi-tenant SaaS isolation.

These are plans, not shipped promises. See the [historical roadmap](docs/PROJECT_ROADMAP_2026-10-29_CN.md); current source and this README supersede outdated status descriptions.

### UPW user lifecycle

The lifecycle module includes purchase activity, registration conversion, exact-day retention, review alerts and five customer segments. Select purchase dates within the verified 60-day coverage to compare against the immediately preceding equal-length period. Registration cohorts have independent date filters and 24, 72 or 168 hour observation windows. Missing coverage never becomes zero.

“View user lifecycle (all UPW users)” appears under additional account permissions. The primary account always has access. Every other existing or new account defaults to denied, and only the primary account can grant it. Access also requires the Wallet platform permission and exposes Wallet-wide aggregates independently of BD performance scope. Revocation invalidates existing sessions. Export requires the separate report export permission.

See tools/upw-download/README.md for collection and calculation details and docs/UPW_CRM_ROADMAP_CN.md for the roadmap. Raw transactions and real UID lists remain in ignored local storage. Environment-specific snapshots contain aggregates and simulated segment details. Matching private JSON files can be read in the browser without upload. Snapshot publication is separate from code deployment.
