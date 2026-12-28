# UPay Operations Dashboard and User Lifecycle

[中文](README.md) · [Production](https://upaydashboard.com/) · [Staging](https://staging.upaydashboard.com/) · [Operator guide in Chinese](tools/daily-operations/00-先看这里.md)

The dashboard helps operators identify who contributed to performance, which users need follow-up and how to trace a metric to its source. UP Business (UPB) and UPay Wallet (UPW) have separate performance calculations. User lifecycle analysis currently covers UPW. Use Finance records for settlement.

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
