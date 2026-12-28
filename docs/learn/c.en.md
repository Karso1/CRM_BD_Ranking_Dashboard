# C · UPW performance and data quality

[Knowledge tree](../../README.en.md#learn) · [中文](c.zh.md)

**Implementation** [tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · **Related tests** [tests/test_wallet_owner_exception.py](../../tests/test_wallet_owner_exception.py)

- [C1 · Why identifiers stay textual](#c1)
- [C2 · How two joins select a BD](#c2)
- [C3 · Why in-house and unresolved can coexist](#c3)
- [C4 · How a refund changes two views](#c4)
- [C5 · What the parser cache stores](#c5)

<a name="c1"></a>

## C1 · Why identifiers stay textual

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · Find `as_text` · [中文](c.zh.md#c1)

A UID identifies a person, a user card ID identifies a card and an order number identifies an event. Decide what a row represents before choosing a key. Count distinct registrants and cards separately.

**Risk and limits**　Deduplicating orders by UID loses repeat purchases. Conversion to text cannot restore digits already lost in export.

**Check and improve**　Test one user, two cards and three purchases. Expect 1, 2 and 3. Add per-source type and uniqueness contracts.

<a name="c2"></a>

## C2 · How two joins select a BD

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · Find `resolve_population` · [中文](c.zh.md#c2)

Left-join on master UID and then parent UID so unmatched users survive. parent_bd.combine_first(master_bd) chooses the parent first and fills gaps from the master. Apply owner exceptions last while retaining the agent.

**Risk and limits**　A repeated mapping key would multiply users. load_configuration rejects duplicate nonempty parent or master keys.

**Check and improve**　Give a user master A and parent B. Expect B, then A after removing the parent rule. Add effective dates to preserve ownership history.

<a name="c3"></a>

## C3 · Why in-house and unresolved can coexist

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · Find `create_backfill` · [中文](c.zh.md#c3)

Performance retains transaction value by filling missing BD and agent with UPay after a left join. Registrations use mapped users. Profiles keep missing relationships and missing configuration separate. A configured employee outside the BD roster maps to UPay.

**Risk and limits**　Treating every unidentified transaction as direct acquisition inflates the in-house interpretation. Profile population, reported signups and spenders use different denominators.

**Check and improve**　Prioritize unresolved orders by amount. Report separate coverage ratios for users and value.

<a name="c4"></a>

## C4 · How a refund changes two views

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · Find `net_consumption` · [中文](c.zh.md#c4)

Concatenate exports in version order, keep the latest order, then apply configured statuses and types. Negate the signed card flow for performance. Lifecycle sums only purchase outflows in USDT with Decimal.

**Risk and limits**　Performance includes configured withdrawals and refunds. A gap between the views alone cannot establish missing data.

**Check and improve**　With purchase −100, ATM −20 and refund +15, expect 105 net and 100 in lifecycle. Break down differences by type before tracing orders.

<a name="c5"></a>

## C5 · What the parser cache stores

[tools/upw-daily-pipeline/wallet_table_cache.py](../../tools/upw-daily-pipeline/wallet_table_cache.py) · Find `cache` · [中文](c.zh.md#c5)

Caches hold parsed rows. UPB ExcelReadCache keys compressed JSON by source SHA-256, script and parser versions and requested columns. UPW has its own table cache. Fast runs still apply joins, deduplication, currency conversion where relevant and aggregation.

**Risk and limits**　A hit says nothing about upstream changes that were never exported. Parsed rows remain sensitive.

**Check and improve**　Compare output hashes between full and fast runs on identical inputs. Then change only the mapping and check historical ownership again.

## Lab · ownership and target rounding

Wallet divides the monthly goal across listed BDs and UPay. For 100 split across two BDs and in-house, BDs receive 33.33 each and UPay gets 33.34. The example below isolates owner precedence.

```python
import pandas as pd
users = pd.DataFrame({"uid":["001","002","003"], "parent":["p","x","y"], "master":["m","m","z"]})
parents = users["parent"].map({"p":"B"})
masters = users["master"].map({"m":"A"})
users["bd"] = parents.combine_first(masters).fillna("unassigned")
assert users["bd"].tolist() == ["B","A","unassigned"]
print(users)
```

---

[Knowledge tree](../../README.en.md#learn) · [B · UPB calculations in Python](b.en.md) · [D · Lifecycle, profiles and decisions](d.en.md)
