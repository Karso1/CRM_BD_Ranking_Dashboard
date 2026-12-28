# H · Release, diagnosis and next steps

[Knowledge tree](../../README.en.md#learn) · [中文](h.zh.md)

**Implementation** [tools/daily-operations/90-系统维护/pipeline.py](../../tools/daily-operations/90-系统维护/pipeline.py) · **Related tests** [tests/test_pipeline.py](../../tests/test_pipeline.py)

- [H1 · Evidence for a performance release](#h1)
- [H2 · Sheets, Apps Script and KV](#h2)
- [H3 · Lifecycle promotion and rollback](#h3)
- [H4 · Timeouts, failures and verification](#h4)
- [H5 · From dashboard to CRM](#h5)

<a name="h1"></a>

## H1 · Evidence for a performance release

[tools/daily-operations/90-系统维护/pipeline.py](../../tools/daily-operations/90-系统维护/pipeline.py) · Find `validated_staging` · [中文](h.zh.md#h1)

An environment lock coordinates runs. Staging builds daily metrics, monthly targets and agency profiles. Readback precedes a last_success.json receipt with status, code version and output digests. Production checks receipt, outputs and configuration before reusing accepted results.

**Risk and limits**　Publishing an older batch after editing ownership can hide a new BD. Frontend filters cannot repair missing source rows.

**Check and improve**　Change a fixture mapping after acceptance and expect old evidence to fail. Show version, data cutoff and approval together on a release page.

<a name="h2"></a>

## H2 · Sheets, Apps Script and KV

[app/api/dashboard/route.ts](../../app/api/dashboard/route.ts) · Find `isPublishedDashboard` · [中文](h.zh.md#h2)

Environment-specific Sheets hold performance aggregates. Apps Script exposes them and trusted sync refreshes the Worker snapshot. Visitor reads prefer the platform KV snapshot after environment and period checks. A cache-only miss returns 204. Normal requests can use fallback reads.

**Risk and limits**　Multiple sheets and separate KV keys cannot switch atomically as a unit. Code rollback does not restore stored data.

**Check and improve**　Compare local, cloud and web daily values for the same platform and environment. Publish immutable batches, then switch a single active pointer after acceptance.

<a name="h3"></a>

## H3 · Lifecycle promotion and rollback

[worker.ts](../../worker.ts) · Find `wallet-segments` · [中文](h.zh.md#h3)

Real lists stay local. Staging KV stores a summary and a separate simulated list. Group reads check batch, demo marker, group and size. Back up old production keys and promote accepted copies with only environment and target-key changes.

**Risk and limits**　Separate writes can briefly disagree. Investigate batch identity on a 409. Never substitute a real list for a demo list.

**Check and improve**　Restore matching summary, demo list and private local copy together. Add schemaVersion, manifests and retained rollback versions.

<a name="h4"></a>

## H4 · Timeouts, failures and verification

[tools/daily-operations/90-系统维护/sync_common.py](../../tools/daily-operations/90-系统维护/sync_common.py) · Find `assert_source` · [中文](h.zh.md#h4)

A timeout only establishes that a response was late. Inspect run history and target state first. Compare daily amounts, cards, targets and cutoff using the same platform, business date and filters. Verify-only avoids another upload.

**Risk and limits**　Monthly totals can hide offsetting daily discrepancies. Check authentication for 401 and authorization for 403. Cache-only 204 can mean a miss.

**Check and improve**　Add 10 on one day and subtract 10 on another in a fixture. Expect daily reconciliation to reject it. Alert on last success, lag and failure cause.

<a name="h5"></a>

## H5 · From dashboard to CRM

[docs/UPW_CRM_ROADMAP_CN.md](../../docs/UPW_CRM_ROADMAP_CN.md) · Find `UPW` · [中文](h.zh.md#h5)

Available evidence includes signups, partial applications, card snapshots and purchases. First quantify missing dates, unresolved value and match coverage. Then review stage-based queues and record follow-up outcomes. Add funding, investment, campaigns and seasonal comparisons only after validating coverage.

**Risk and limits**　Labels do not establish cause. Measuring only participants introduces selection bias. Annual comparisons need sufficient history and consistent definitions.

**Check and improve**　Define eligibility, contact permission, observation window and stop conditions. Compare seven-day first-purchase rates against controls alongside complaints, opt-outs and cost. These are proposed extensions.

## Incident drill · which layer is stale

Record time, environment, platform and cutoff. Find the first mismatch before deciding whether to collect, calculate, verify or publish again.

| Symptom | Inspect | Next action |
|---|---|---|
| New BD absent | Effective mapping, roster, increments | Recalculate staging and verify targets and zero-activity roster |
| Only profiles stale | Lifecycle snapshot and local digest | Inspect this release without resending performance |
| Blank dashboard | Session, grants, 204, chart assets | Distinguish denial, no publication and load failure |
| Cloud write timed out | Receipt and current cloud data | Read back before deciding whether to retry |

---

[Knowledge tree](../../README.en.md#learn) · [G · From request to visualization](g.en.md)
