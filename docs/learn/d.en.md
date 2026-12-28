# D · Lifecycle, profiles and decisions

[Knowledge tree](../../README.en.md#learn) · [中文](d.zh.md)

**Implementation** [tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · **Related tests** [tests/test_upw_ranges.py](../../tests/test_upw_ranges.py)

- [D1 · What SQLite can answer](#d1)
- [D2 · How 60 days produce 1,830 windows](#d2)
- [D3 · First purchase, D7 and maturity](#d3)
- [D4 · Turning segments into hypotheses](#d4)
- [D5 · Opening profiles without uploading UIDs](#d5)

<a name="d1"></a>

## D1 · What SQLite can answer

[tools/upw-download/lifecycle.py](../../tools/upw-download/lifecycle.py) · Find `coverage` · [中文](d.zh.md#d1)

Local tools/upw-download/.local/lifecycle.sqlite3 stores registrations, applications and coverage. Coverage is source-specific and dated. Spending also uses installed transactions and export manifests.

**Risk and limits**　A single application cannot prove the whole day was captured. Transaction coverage does not establish signup coverage.

**Check and improve**　List covered days by source and remove one middle day in a fixture. Identify affected metrics and build a source-specific backfill queue.

<a name="d2"></a>

## D2 · How 60 days produce 1,830 windows

[tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · Find `date_ranges` · [中文](d.zh.md#d2)

Fix a start date, extend the end one day at a time and accumulate per-UID counts in a Counter. There are 60 possible ends for the first start, then 59 down to 1. This gives 60×61÷2 intervals. Compare against the immediately preceding equal-length interval.

**Risk and limits**　Adding daily headcounts double counts repeat users. A missing baseline cannot support a change rate.

**Check and improve**　Day one has A and B, day two B and C. Count three users and four purchases. Estimate quadratic interval growth before extending to years.

<a name="d3"></a>

## D3 · First purchase, D7 and maturity

[tools/upw-download/staging_crm.py](../../tools/upw-download/staging_crm.py) · Find `cohorts` · [中文](d.zh.md#d3)

Group registrations by date and check whether each cohort has matured. Search purchases from registration through 24, 72 or 168 hours. D7 asks about the seventh calendar day after signup. Approval uses current status and update time as a proxy.

**Risk and limits**　A purchase late on day seven can exceed 168 hours. Immature users in the denominator depress conversion.

**Check and improve**　A signup at 08:00 with first spend at 20:00 on day seven meets D7 but misses 168 hours. Prefer actual approval events when available.

<a name="d4"></a>

## D4 · Turning segments into hypotheses

[tools/upw-download/segments.py](../../tools/upw-download/segments.py) · Find `segment_rows` · [中文](d.zh.md#d4)

Compare adjacent weeks for pauses and declines in frequency or amount. Rank 30-day spend for high spenders and detect returns after at least 30 complete blank days. Labels can overlap.

**Risk and limits**　A decline alone cannot distinguish seasonality, failed payments or changes in demand.

**Check and improve**　Rule out gaps, deduplicate users and inspect a sample. For permitted outreach, keep a control group and compare seven-day recovery and complaint rates.

<a name="d5"></a>

## D5 · Opening profiles without uploading UIDs

[tools/upw-download/user_profiles.py](../../tools/upw-download/user_profiles.py) · Find `save_profiles` · [中文](d.zh.md#d5)

Join registration, owners, cards, labels, daily amounts and applications by UID. The private JSON stays local. Snapshot profiles contains only batch, count and matched. The browser checks digest, date and count, then filters by exact UID or agent and pages ten rows at a time.

**Risk and limits**　The file spans BDs. A digest verifies identity but provides neither encryption nor authorization. Sixty silent days cannot prove lifetime inactivity.

**Check and improve**　Try two files with the same date and different contents. Add schema versioning, least-scope files, access records and retention rules.

## Read-only lab · inspect local coverage

Run from the repository root. The query returns only sources, dates and counts. Compare the expected inclusive day count with the distinct covered days to identify gaps.

```python
import sqlite3
from contextlib import closing
uri = "file:tools/upw-download/.local/lifecycle.sqlite3?mode=ro"
with closing(sqlite3.connect(uri, uri=True)) as db:
    for row in db.execute("SELECT source, MIN(day), MAX(day), COUNT(DISTINCT day) FROM coverage GROUP BY source"):
        print(row)
```

---

[Knowledge tree](../../README.en.md#learn) · [C · UPW performance and data quality](c.en.md) · [E · From password to full access](e.en.md)
