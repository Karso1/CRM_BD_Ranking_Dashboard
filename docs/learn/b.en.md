# B · UPB calculations in Python

[Knowledge tree](../../README.en.md#learn) · [中文](b.zh.md)

**Implementation** [tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · **Related tests** [tests/test_business_card_dedup.py](../../tests/test_business_card_dedup.py)

- [B1 · Excel to DataFrame](#b1)
- [B2 · Why card deduplication comes first](#b2)
- [B3 · Recharge, shared mode and double counting](#b3)
- [B4 · Spending, refunds, FX and PhotonPay](#b4)
- [B5 · Combining three tables into daily results](#b5)

<a name="b1"></a>

## B1 · Excel to DataFrame

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · Find `read_matching_sheet` · [中文](b.zh.md#b1)

The reader locates a sheet by required columns and selects useful fields. A DataFrame is a table with named columns. choose accepts alternative headers across export versions. Dates and amounts get separate conversions.

**Risk and limits**　A familiar header can change meaning. Failed conversions may silently remove rows during filtering.

**Check and improve**　Track input, accepted and rejected counts per source. Remove the transaction-time header from a fixture and examine whether the source is skipped.

<a name="b2"></a>

## B2 · Why card deduplication comes first

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · Find `load_card_data` · [中文](b.zh.md#b2)

Within a workbook, retain the earliest application with row order as a tie-breaker. Across workbooks, prefer the newer source version. Then require a valid date, known kind, success and a positive fee. Pivot by card kind. Manual rows supplement mapping by user card ID.

**Risk and limits**　Filtering failures first could resurrect an older success. Channel card IDs can be reused.

**Check and improve**　An old success superseded by failure contributes zero. Check that a free card can support mapping without adding a paid opening.

<a name="b3"></a>

## B3 · Recharge, shared mode and double counting

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · Find `load_recharges` · [中文](b.zh.md#b3)

Use creation date and recharge amount for successful candidates. Deduplicate candidates by order and resolve the client mode. Keep the recharge metric but include it in total only for recharge-mode clients. Shared clients contribute net spending.

**Risk and limits**　Adding funding and spending can count money twice. Success filtering precedes recharge deduplication, so check later reversals separately.

**Check and improve**　Client A funds 100 and spends 60. B funds 200 and spends 150. With A in recharge mode and B shared, expect 250.

<a name="b4"></a>

## B4 · Spending, refunds, FX and PhotonPay

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · Find `load_transactions` · [中文](b.zh.md#b4)

The baseline recognizes Passto, Reap and StraitsX. The first two export by update time and StraitsX by transaction time. Calculation uses transaction day. Deduplicate by channel, transaction ID and direction. Settlement outranks completion, then success or preauthorization. Credits reduce spending. Divide Passto amounts by the latest available DEXHKUS rate on or before the day.

**Risk and limits**　The separate local PhotonPay variant uses update day, settled purchase parent orders, USD transaction amount and main ID. A baseline checkout alone cannot reproduce four-channel output.

**Check and improve**　At an illustrative 7.8 HKD per USD, 780 spent and 78 refunded net to 90 USD. Test same-direction duplicates alongside opposite flows.

<a name="b5"></a>

## B5 · Combining three tables into daily results

[tools/upb-daily-pipeline/build_business_history.py](../../tools/upb-daily-pipeline/build_business_history.py) · Find `combine_metrics` · [中文](b.zh.md#b5)

Resolve configured historical agents first, then fall back to card ID. Aggregate cards, recharges and purchases separately. Align by date, BD, agent and category. groupby creates groups with the same dimensions and sum reduces the metrics before monthly rollup.

**Risk and limits**　Joining two funding rows to three purchases by UID directly produces six rows and inflated sums.

**Check and improve**　Reconcile at day, agent and month levels. Add a breakdown of value by attribution source and unresolved value.

## Lab · recompute mode-dependent totals with pandas

This small example assumes validated, deduplicated inputs. Change the second mode and explain the difference.

```python
import pandas as pd
df = pd.DataFrame([
    ("A", "recharge", 100, 60),
    ("B", "shared", 200, 150),
], columns=["bd", "mode", "funded", "spent"])
assert df["mode"].isin(["recharge", "shared"]).all()
df["amount"] = df["funded"].where(df["mode"].eq("recharge"), df["spent"])
totals = df.groupby("bd")["amount"].sum()
assert totals.to_dict() == {"A": 100, "B": 150}
print(totals.sum())  # 250
```

---

[Knowledge tree](../../README.en.md#learn) · [A · From back office to source files](a.en.md) · [C · UPW performance and data quality](c.en.md)
