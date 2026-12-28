# UPay CLM | Customer Lifecycle Management

[中文](README.md) · [Production](https://upaydashboard.com/) · [Staging](https://staging.upaydashboard.com/) · [Operator guide in Chinese](tools/daily-operations/00-先看这里.md)

The dashboard helps operators identify who contributed to performance, which users need follow-up and how to trace a metric to its source. UP Business (UPB) and UPay Wallet (UPW) have separate performance calculations. User lifecycle analysis currently covers UPW. Use Finance records for settlement.

<a name="learn"></a>

## Project learning map

[Download the interactive map](docs/learn/map.html) · On GitHub choose **Download raw file** and open the saved HTML in a browser. Expand eight branches, search 40 lessons and switch languages offline. Source, tests and full chapter links require a connection.

Based on [9234355](https://github.com/Karso1/CRM_BD_Ranking_Dashboard/tree/9234355). A3 and B4 identify a separate local variant. Exercises use synthetic data unless marked read-only. Proposed extensions may be unimplemented.

**Start with a question**

- Why did this amount go to that BD?　[A5](docs/learn/a.en.md#a5) → [C2](docs/learn/c.en.md#c2) → [C3](docs/learn/c.en.md#c3) → [C4](docs/learn/c.en.md#c4) → [G4](docs/learn/g.en.md#g4)
- Why is the password alone insufficient?　[E1](docs/learn/e.en.md#e1) → [E2](docs/learn/e.en.md#e2) → [E3](docs/learn/e.en.md#e3) → [E4](docs/learn/e.en.md#e4) → [E5](docs/learn/e.en.md#e5) → [F1](docs/learn/f.en.md#f1)
- What should we check before following up?　[D1](docs/learn/d.en.md#d1) → [D3](docs/learn/d.en.md#d3) → [D4](docs/learn/d.en.md#d4) → [D5](docs/learn/d.en.md#d5) → [H5](docs/learn/h.en.md#h5)
- Why does the site still show yesterday?　[G2](docs/learn/g.en.md#g2) → [G3](docs/learn/g.en.md#g3) → [H1](docs/learn/h.en.md#h1) → [H2](docs/learn/h.en.md#h2) → [H4](docs/learn/h.en.md#h4)

Open a branch for a whole chapter or a leaf for a specific lesson. Each lesson includes source, reasoning, risks and a practical check.

**UPay**

`├──` **[A · From back office to source files](docs/learn/a.en.md)**<br>
`│  ├──` [A1 · How a query becomes a file](docs/learn/a.en.md#a1)<br>
`│  ├──` [A2 · Identifying the correct export](docs/learn/a.en.md#a2)<br>
`│  ├──` [A3 · Split windows and version differences](docs/learn/a.en.md#a3)<br>
`│  ├──` [A4 · Wallet extension and local import](docs/learn/a.en.md#a4)<br>
`│  └──` [A5 · Why a baseline can look old](docs/learn/a.en.md#a5)

`├──` **[B · UPB calculations in Python](docs/learn/b.en.md)**<br>
`│  ├──` [B1 · Excel to DataFrame](docs/learn/b.en.md#b1)<br>
`│  ├──` [B2 · Why card deduplication comes first](docs/learn/b.en.md#b2)<br>
`│  ├──` [B3 · Recharge, shared mode and double counting](docs/learn/b.en.md#b3)<br>
`│  ├──` [B4 · Spending, refunds, FX and PhotonPay](docs/learn/b.en.md#b4)<br>
`│  └──` [B5 · Combining three tables into daily results](docs/learn/b.en.md#b5)

`├──` **[C · UPW performance and data quality](docs/learn/c.en.md)**<br>
`│  ├──` [C1 · Why identifiers stay textual](docs/learn/c.en.md#c1)<br>
`│  ├──` [C2 · How two joins select a BD](docs/learn/c.en.md#c2)<br>
`│  ├──` [C3 · Why in-house and unresolved can coexist](docs/learn/c.en.md#c3)<br>
`│  ├──` [C4 · How a refund changes two views](docs/learn/c.en.md#c4)<br>
`│  └──` [C5 · What the parser cache stores](docs/learn/c.en.md#c5)

`├──` **[D · Lifecycle, profiles and decisions](docs/learn/d.en.md)**<br>
`│  ├──` [D1 · What SQLite can answer](docs/learn/d.en.md#d1)<br>
`│  ├──` [D2 · How 60 days produce 1,830 windows](docs/learn/d.en.md#d2)<br>
`│  ├──` [D3 · First purchase, D7 and maturity](docs/learn/d.en.md#d3)<br>
`│  ├──` [D4 · Turning segments into hypotheses](docs/learn/d.en.md#d4)<br>
`│  └──` [D5 · Opening profiles without uploading UIDs](docs/learn/d.en.md#d5)

`├──` **[E · From password to full access](docs/learn/e.en.md)**<br>
`│  ├──` [E1 · What happens on arrival](docs/learn/e.en.md#e1)<br>
`│  ├──` [E2 · How passwords are verified](docs/learn/e.en.md#e2)<br>
`│  ├──` [E3 · Why a correct password can still be pending](docs/learn/e.en.md#e3)<br>
`│  ├──` [E4 · Enrollment and 30-second codes](docs/learn/e.en.md#e4)<br>
`│  └──` [E5 · Sessions, cookies and revocation](docs/learn/e.en.md#e5)

`├──` **[F · Permissions, audit and onboarding](docs/learn/f.en.md)**<br>
`│  ├──` [F1 · Roles, platforms and data scope](docs/learn/f.en.md#f1)<br>
`│  ├──` [F2 · Why lifecycle needs its own grant](docs/learn/f.en.md#f2)<br>
`│  ├──` [F3 · Where login IPs are stored](docs/learn/f.en.md#f3)<br>
`│  ├──` [F4 · Team reset versus primary recovery](docs/learn/f.en.md#f4)<br>
`│  └──` [F5 · From a Lark workbook to client details](docs/learn/f.en.md#f5)

`├──` **[G · From request to visualization](docs/learn/g.en.md)**<br>
`│  ├──` [G1 · Why the shell appears first](docs/learn/g.en.md#g1)<br>
`│  ├──` [G2 · Caches, retries and stale responses](docs/learn/g.en.md#g2)<br>
`│  ├──` [G3 · Cross-month targets and defaults](docs/learn/g.en.md#g3)<br>
`│  ├──` [G4 · Bars, cumulative areas and contribution rings](docs/learn/g.en.md#g4)<br>
`│  └──` [G5 · Rankings, agency activity and exports](docs/learn/g.en.md#g5)

`└──` **[H · Release, diagnosis and next steps](docs/learn/h.en.md)**<br>
`   ├──` [H1 · Evidence for a performance release](docs/learn/h.en.md#h1)<br>
`   ├──` [H2 · Sheets, Apps Script and KV](docs/learn/h.en.md#h2)<br>
`   ├──` [H3 · Lifecycle promotion and rollback](docs/learn/h.en.md#h3)<br>
`   ├──` [H4 · Timeouts, failures and verification](docs/learn/h.en.md#h4)<br>
`   └──` [H5 · From dashboard to CRM](docs/learn/h.en.md#h5)

---

## Choose a workflow

| Task | Where to start | Check first |
| --- | --- | --- |
| Review results, targets and contributions | Select platform → Overview or Agent ranking | Cutoff date, BD scope and inclusion of in-house business |
| Investigate a user or agent | UPay Wallet → User lifecycle → User 360° | Open the matching local file to replace sample details |
| Identify users for follow-up | Retention & alerts or Segments | Source coverage, observation window and batch |
| Check onboarding | API client update | Request number, current step, submission date and owner |
| Grant access | Account management → Edit account | Platform, data scope and additional permissions |

## User 360° and BD attribution

1. Open **UPay Wallet → User lifecycle → User 360°**. The header shows actual population and attribution counts. The initial DEMO records contain simulated IDs, agents and spending.
2. On an authorized computer, choose **Open local profiles** and select `tools/upw-download/.local/UPW用户分群/UPW-360-YYYY-MM-DD.json` for the displayed date. The Segments tab uses a separate file named `UPW-YYYY-MM-DD.json`.
3. Enter an exact UID, search by agent name or filter by BD and segment. Select a user to inspect registration age, agent, matching rule, card state, available applications and daily spending. The last seven days, prior seven days, last 30 days and last 60 days all end relative to the snapshot cutoff.
4. Select **Clear local view** or leave the profile tab. The browser verifies SHA-256, date and row count in memory. The file stays on the device. Rebuilding on the same day can change the digest. Recover the matching file if the application rejects a batch.

Profiles combine the relationship baseline and updates, captured registrations, cards, applications and purchases by UID. Population counts the union of these sources. To measure new signups, use registration cohorts. Card state prioritizes active, then inactive, then closed. Distinguish an unverified card snapshot, missing application days and immature cohorts from observed zeroes.

| Attribution | Rule | What to inspect |
| --- | --- | --- |
| Direct parent | A configured direct parent takes precedence | Parent UID in the export and its mapping |
| Master agent | Used when there is no direct match | Master UID and configured agency |
| Owner exception | A dashboard exception adjusts BD while retaining the agent | Shared attribution function and relationship row |
| No configured match | Relationship exists but neither key matches | Agency configuration |
| Missing relationship | Another source has the UID but no valid relationship was found | Baseline coverage and incremental exports |

Configured staff outside the published BD roster roll up to UPay. The last two cases stay **Unassigned** in profiles. The batch reflects its current configuration. Historical ownership at transaction time cannot be inferred. Matched counts include in-house users.

## Spending change and follow-up

Open **UPay Wallet → User lifecycle → Spend changes** and choose the last 7, 14 or 30 days. The published transaction cutoff ends the current window. Compare it with the immediately preceding window of equal length using the lifecycle spending definition in USDT.

The header shows actual aggregates. Open the matching `UPW-360-YYYY-MM-DD.json` to drill into users with spending in both periods, prior only or current only. The list ranks the largest declines first and filters by UID, BD and decline. Select a UID to see prior spend, current spend, change and ownership, then log a follow-up as to review, contacted or closed. Unresolved ownership stays unassigned. Percentage change is omitted for a zero prior amount.

The browser checks the profile digest and reads the file locally. Follow-up history is stored by UID in this browser with separate sample and real records. Staging and production keep separate histories. Another browser or device has its own storage, and clearing site data removes the history. Avoid sensitive notes on shared devices. The feature uses existing daily profiles. [Spending change view](components/wallet-spend-change.tsx) · [Calculation and batch validation](lib/wallet-profile-batch.ts)

## Metric definitions

| Module | Calculation |
| --- | --- |
| UPB · UTC+0 | Recharge-mode business uses successful recharges by creation date. Shared-mode business uses channel net spending. Successful cards with positive opening fees count on success date, falling back to application date. The manual snapshot supplements card-to-agent mapping. |
| UPW performance · UTC+8 | Use completed card ledger entries for purchases plus ATM withdrawals less refunds. Deduplicate registrations by user and successful cards by card ID on creation date. |
| UPW lifecycle · UTC+8 | Count purchases only, using USDT outflow from the card ledger. Deduplicate UIDs across each selected range. This metric can differ from net spending on the leaderboard. |
| Activity and alerts | Choose an inclusive interval within 60 consecutive days. Compare with the immediately preceding interval of equal length only when fully covered. |
| Activation and retention | Group complete registration days. Observe applications, approvals and first purchases within 24, 72 or 168 hours. Approval time is estimated from status and update time. D1, D7, D14 and D30 require a purchase on that specific calendar day. |

Segments can overlap. **Paused** requires at least three purchases in the prior seven days and none in the latest seven. **Frequency drop** uses the same prior minimum and a positive recent count at most half the previous count. **Spend drop** requires positive previous spend, recent activity and a drop of at least 50%. **Top spenders** includes the top 10% by 30-day amount, rounded up with ties. **Reactivated** requires a purchase in the last seven days after at least 30 complete inactive days, with both purchases visible within the 60-day window.

## Data flow

```mermaid
flowchart TD
  A[Back-office exports] --> B[Local validation and archive]
  B --> C[Python performance calculations]
  R[Relationships and targets] --> C
  C --> D[Staging Sheets and Apps Script]
  D --> E[Verify and promote accepted results]
  E --> F[Environment-specific KV]
  B --> G[UPW local SQLite and verified transactions]
  R --> H[Lifecycle calculations]
  G --> H
  H --> I[Aggregates and simulated lists]
  I --> F
  H --> J[Private local profiles and lists]
  K[Lark export] --> L[Local client update and readback]
  L --> F
  F --> M[Worker access checks and React dashboard]
  J --> N[Local browser view]
  M --> N
```

| Implementation | Responsibilities |
| --- | --- |
| [UPB automation](tools/upb-download/README.md) and [UPW extension](tools/upw-download/README.md) | Playwright and a signed-in Chrome extension collect exports. Check filters, dates, manifests, counts and duplicates. |
| [UPB](tools/upb-daily-pipeline/README_CN.md) and [UPW](tools/upw-daily-pipeline/README_CN.md) pipelines | pandas and openpyxl parse files and map cards and UIDs. Fast mode reuses parsed inputs by digest and recalculates history. Re-export corrections from the source first. |
| [Lifecycle](tools/upw-download/staging_crm.py), [segments](tools/upw-download/segments.py) and [profiles](tools/upw-download/user_profiles.py) | SQLite tracks registrations, applications and coverage. Daily aggregation checks for duplicate orders across dates. Profiles and performance share [ownership logic](tools/upw-daily-pipeline/backfill_wallet_history.py). |
| [Worker](worker.ts), [dashboard](app/page.tsx) and [profile view](components/wallet-profiles.tsx) | Cloudflare Workers enforce access and read KV snapshots. React, TypeScript and vinext load modules on demand and filter private lists in the browser. |
| [Accounts](lib/security-http.ts) and [scope](lib/bd-scope.ts) | Durable Objects maintain accounts and sessions. Server-side filtering limits performance data. Session validation, TOTP, rate limits and audit records protect access. |

## Daily operations and release checks

- **Performance**. Open the desktop launcher `UPay每日数据操作台/00-打开操作中心.command`. For UPB, use 1 to download and 3 to update staging. For UPW, export via Chrome and choose 2 to import and stage, or 11 after import. Check the cutoff, daily amounts, cards, targets and attribution. Promote approved results with 4 for UPW or 5 for UPB. After a timeout use 7 or 8 to verify before retrying a write.
- **Lifecycle**. Run [03-UPW-导入CRM批次.command](tools/upw-download/03-UPW-导入CRM批次.command) with the local CRM database, 60 consecutive days of imported transactions and their manifests. Check completion and coverage. This generates local files. Refreshing the website only reads a published snapshot.
- **Lifecycle release**. Publish the verified simulated list `staging-segments.json` and summary `staging-crm.json` to staging KV keys `crm:wallet:staging:segments:v1` and `crm:wallet:staging:v1` respectively. Verify demo flags, batch digests, counts and daily amounts. Back up production first. Promote the accepted readback by changing only the environment marker and target keys from staging to production. Compare both published objects with the expected payloads and verify anonymous requests are denied.
- **API clients**. Place the Lark workbook in the desktop `07-API客户更新` folder. Merge by request number, back up and verify by readback. Update each environment separately. Time since submission cannot establish time at the current step. See the [updater guide](tools/api-client-update/README.md).

## Permissions and private data

Platform access selects UPB, UPW or both. Performance scope selects one BD, all BDs excluding in-house activity, or all data. API clients, BD account management, exports and lifecycle access are separate grants. The primary account can inspect login times, outcomes and recorded IPs per account.

**Lifecycle access covers all UPW user aggregates independently of BD performance scope.** The primary account has access by default. Others require an explicit grant from the primary account plus UPW access. Private files contain cross-BD data. Control file access separately. Keep `.local/`, SQLite files, real UIDs, raw workbooks, recovery keys, credentials and browser sessions out of Git and web assets.

## Development and recovery

Use Node.js 22.13 or later, Python 3 and the listed tool requirements. Configure private inputs, environment bindings and credentials separately. Use a dedicated Python virtual environment.

```sh
npm ci
python3 -m pip install -r tools/upw-download/requirements.txt -r tools/upw-daily-pipeline/requirements.txt
python3 -m pip install -r tools/upb-download/requirements.txt -r tools/upb-daily-pipeline/requirements.txt
npm run check:pipeline
npx tsc --noEmit
npm run build:staging
```

Deploy staging with `npm run deploy:staging`. Test roles, dates, local and simulated views and mismatched files. Use `npm run deploy:production` only after acceptance and authorization. Verify bindings, deployed version, login protection and snapshot readback. Git pushes, Worker deployments, performance releases and lifecycle releases are independent. Check data compatibility during rollback and restore both lifecycle objects from the same backup when needed.

Next priorities are investigating unresolved agency mappings and filling application history before evaluating retention and campaign impact. Current profiles do not yet include complete deposit, withdrawal, investment, sign-in or outreach history. See the [lifecycle roadmap](docs/UPW_CRM_ROADMAP_CN.md).

## Implementation notes and operational history

### Rebuilding an operator workstation

1. The repository contains source and synthetic tests. Restore protected inputs, mappings, targets, environment configuration, the browser extension and desktop launchers separately. Keep private files outside static assets. Each environment stores accounts in Durable Objects. Database scaffolding cannot restore the live accounts or the local CRM database.
2. Desktop folder `02-原始数据` holds real files. UPW organizes transactions by month, plus cards, relationships and configuration. Primary recovery launchers live under `06-账号管理`. Verify paths, permissions and backups in isolation before reconnecting production. [Migration](docs/RAW_DATA_MIGRATION_2026-11-11_CN.md) · [UPW layout](docs/UPW_DATA_LAYOUT_CN.md) · [Console](tools/operations-console/README.md)
3. Option 6 shows the last locally verified state. Options 9 and 10 open staging and production. Option 11 processes installed wallet inputs. Options 12 and 13 fully recalculate UPB and UPW respectively for staging. After changes to dates, amounts, statuses or FX, re-export affected periods and compare full and fast outputs on identical inputs.

### Diagnosing amounts, access and speed

| Symptom | Implementation | First check |
| --- | --- | --- |
| Changed StraitsX totals | New exports use 交易原始金额 and old exports use 交易金额. The older 原始交易金额 can be merchant currency | Verify headers and currency before checking FX and direction |
| Sudden parser misses | Code, dependencies or source digest changes invalidate cache. Damaged entries fall back to the source | Inspect hits, reparses and repairs. Time download, parse, aggregation and upload separately |
| BD selection rejected | The selector uses the current environment roster and the server checks again | Confirm the new BD was published in this environment. In-house cannot be a single BD binding |
| Fast return to security pages | [Security panel](components/security-panel.tsx) reuses short-lived content and reloads on return after 30 seconds or manual refresh. Hiding clears credentials and unloads transient secrets | Check current session validity independently of the visible page |
| Missing client request | [Validation](lib/api-clients.ts) checks required fields and duplicate request numbers, with a 5,000-record limit. Check HTTP body limits separately from desktop imports | Follow the request number through input, conversion, backup, environment readback and BD filter |

An earlier workstation experiment recorded 534.48 seconds to populate the UPB cache versus 144.18 seconds on full hits, with nine identical outputs. UPW took 16.27 and 8.02 seconds with seven matching outputs. These historical observations exclude cloud transfer and do not predict current latency. [UPB experiment](docs/UPB_CALCULATION_MODES_CN.md) · [UPW experiment](docs/UPW_CALCULATION_MODES_CN.md)

### Maintenance checklist

- **Development**　After binding changes run `node scripts/generate-worker-types.mjs` and check types. Verify `NEXT_PUBLIC_DEPLOYMENT_ENV` and [Vite configuration](vite.config.ts). Staging uses `upay-bd-ranking-staging` and production uses `upay-bd-ranking`. Separate Sheets, sync connections, KV, accounts, recovery public keys and migrations. Never copy a historical staging reset migration into production.
- **Tests**　If isolated Node 26 subprocesses crash, rerun the complete suite on a compatible version. For diagnosis use `node --test --test-isolation=none tests/*.test.mjs tests/*.test.cjs` and run the Python and Apps Script checks separately. Crashes and skips are not passes. Synthetic tests cannot verify actual export completeness.
- **Accounts**　Creation needs recent verification. Team resets require confirmation and still check authority and record an audit event. Administrators must enroll MFA. Device recovery depends on a separately protected Ed25519 private key. Handle loss or exposure as a key incident. [Security notes](docs/STAGING_ACCOUNT_SECURITY_CN.md)
- **Roadmap**　Prioritize automated regression, lag alerts and recovery drills. Then version business rules, stabilize agency IDs and connect approval events and follow-up outcomes. Multi-organization use would require separate tenant isolation, attachment permissions, retention and billing. [Earlier roadmap](docs/PROJECT_ROADMAP_2026-10-29_CN.md) · [Release history](docs/PRODUCTION_RELEASE_2026-11-26_CN.md) · [Previous full README](https://github.com/Karso1/CRM_BD_Ranking_Dashboard/blob/8dd0058/README.en.md)

[Knowledge tree](#learn)
