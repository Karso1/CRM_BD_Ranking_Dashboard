# G · From request to visualization

[Knowledge tree](../../README.en.md#learn) · [中文](g.zh.md)

**Implementation** [app/page.tsx](../../app/page.tsx) · **Related tests** [tests/reporting-period.test.mjs](../../tests/reporting-period.test.mjs)

- [G1 · Why the shell appears first](#g1)
- [G2 · Caches, retries and stale responses](#g2)
- [G3 · Cross-month targets and defaults](#g3)
- [G4 · Bars, cumulative areas and contribution rings](#g4)
- [G5 · Rankings, agency activity and exports](#g5)

<a name="g1"></a>

## G1 · Why the shell appears first

[worker.ts](../../worker.ts) · Find `HTMLRewriter` · [中文](g.zh.md#g1)

After sign-in the Worker adds a permission hint to HTML and preloads a cacheOnly request for an accessible platform. React reads the hint or fetches permissions. Charts, accounts, clients and lifecycle load on demand. Business endpoints verify the session independently.

**Risk and limits**　Shell, permissions, data and chart code have separate latency. A visible title cannot identify the bottleneck.

**Check and improve**　Compare upay:app-start, upay:permissions-ready and platform-ready marks. Track cold and warm 95th-percentile times separately.

<a name="g2"></a>

## G2 · Caches, retries and stale responses

[app/page.tsx](../../app/page.tsx) · Find `syncData` · [中文](g.zh.md#g2)

Read the published snapshot first. A 204 or refresh hint leads to a normal request. Snapshot and normal attempts have 12- and 20-second limits. Eligible errors get at most one retry after 350 ms. AbortController and a sequence number prevent stale platform results from replacing newer ones.

**Risk and limits**　Per-attempt limits do not bound the whole page. A valid snapshot can also be old.

**Check and improve**　Simulate slow UPB followed by fast UPW. Only UPW should remain. Diagnose permission, cache, origin and rendering times separately.

<a name="g3"></a>

## G3 · Cross-month targets and defaults

[lib/reporting-period.ts](../../lib/reporting-period.ts) · Find `periodTargetWeight` · [中文](g.zh.md#g3)

Compute today in each business timezone. defaultReportingPeriod prefers the latest month with an eligible daily row. reportingEnd selects its last eligible date. Month-to-date keeps the full target. A range weights each month by inclusive covered days divided by days in the month.

**Risk and limits**　A target-only month should not displace actual data. Local clocks can give 23-hour days around DST.

**Check and improve**　With April target 300 and May 620, April 30 through May 2 gives 300÷30 plus 620×2÷31, or 50. Repeat for a leap year.

<a name="g4"></a>

## G4 · Bars, cumulative areas and contribution rings

[components/dashboard-charts.tsx](../../components/dashboard-charts.tsx) · Find `Trend` · [中文](g.zh.md#g4)

React sums filtered reports.details into daily amount. app/page.tsx accumulates actual and calculates target as goal times point index divided by total days. Contributions sort by BD amount. Recharts maps dates to x, amounts to height and contribution values to pie slices.

**Risk and limits**　The display field recharge also carries wallet spending. Missing dates can shift index-based pacing. A zero denominator gives no meaningful share.

**Check and improve**　Use 20, 0, 30 and expect cumulative 20, 20, 50. Remove day two and observe the difference. Add gap markers and calendar-based pacing.

<a name="g5"></a>

## G5 · Rankings, agency activity and exports

[lib/agent-activity.ts](../../lib/agent-activity.ts) · Find `agentActivity` · [中文](g.zh.md#g5)

Search and sort within the selected ranking. Agency identity combines owner, type and name. Only positive spending counts as an active day. Active requires three days in 30 and one in 14. Otherwise incomplete coverage gives observing first. createWorkbook builds worksheet XML and packages XLSX.

**Risk and limits**　Renames can split history. Search totals may differ from global KPIs. Export permission cannot control a downloaded copy.

**Check and improve**　Test identical names under different owners. Compare counts, unrounded amounts and dates under identical filters. Move to stable agency IDs.

## Lab · build a trend from daily values

Run with Node. Assume a goal of 90 over three complete days. Each point depends only on the current and preceding days. Chart components render the resulting series.

```js
const values = [20, 0, 30];
let running = 0;
const points = values.map((amount, i) => {
  running += amount;
  return { actual: running, target: 90 * (i + 1) / values.length };
});
console.table(points);
if (points.at(-1).actual !== 50) throw Error("Unexpected cumulative total");
```

---

[Knowledge tree](../../README.en.md#learn) · [F · Permissions, audit and onboarding](f.en.md) · [H · Release, diagnosis and next steps](h.en.md)
