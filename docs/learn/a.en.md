# A · From back office to source files

[Knowledge tree](../../README.en.md#learn) · [中文](a.zh.md)

**Implementation** [tools/upb-download/download.py](../../tools/upb-download/download.py) · **Related tests** [tests/test_upb_download.py](../../tests/test_upb_download.py)

- [A1 · How a query becomes a file](#a1)
- [A2 · Identifying the correct export](#a2)
- [A3 · Split windows and version differences](#a3)
- [A4 · Wallet extension and local import](#a4)
- [A5 · Why a baseline can look old](#a5)

<a name="a1"></a>

## A1 · How a query becomes a file

[tools/upb-download/download.py](../../tools/upb-download/download.py) · Find `prepare_page` · [中文](a.zh.md#a1)

The operator signs in to Chrome. Python uses Playwright to select the time window, status and order type, run the query, request an export and stage the result. The result count supplies a reconciliation point.

**Risk and limits**　A successful click can still leave a stale filter and produce a well-formed but wrong file.

**Check and improve**　Mix parent and child orders in a fixture. Check both the selected value and the exported rows.

<a name="a2"></a>

## A2 · Identifying the correct export

[tools/upb-download/download.py](../../tools/upb-download/download.py) · Find `select_new_task` · [中文](a.zh.md#a2)

Compare the task list before submission with the later candidates. The difference separates new work from old exports. Check columns and dates again when the file arrives.

**Risk and limits**　Two operators can create jobs concurrently. A timeout can leave a running job behind.

**Check and improve**　Test no new job, one new job and ambiguous candidates. Prefer a durable server job ID when available.

<a name="a3"></a>

## A3 · Split windows and version differences

[tools/upb-download/download.py](../../tools/upb-download/download.py) · Find `split_window` · [中文](a.zh.md#a3)

Large daily queries can be split into smaller windows. Check second-level boundaries using 00:00:00–11:59:59 and 12:00:00–23:59:59. The repository baseline uses SAFE_EXPORT_ROWS of 18,000.

**Risk and limits**　A separate operator build uses a 100,000 limit for four spending channels. Neither constant guarantees the server limit.

**Check and improve**　Inspect CHANNEL_SOURCES and the splitting function in the installed build. Compare part counts, unique IDs and boundary seconds.

<a name="a4"></a>

## A4 · Wallet extension and local import

[tools/upw-download/import_exports.py](../../tools/upw-download/import_exports.py) · Find `UPW` · [中文](a.zh.md#a4)

The extension uses the signed-in browser to export cards, transactions and relationships with a manifest. The local importer validates files and backs them up. Imported dates guide the next download.

**Risk and limits**　Filenames and modification times alone cannot establish completeness. A full card snapshot has a different cadence from daily transactions.

**Check and improve**　Trace one manifest day to its installed file. Expose separate last-exported, last-imported and last-published dates.

<a name="a5"></a>

## A5 · Why a baseline can look old

[tools/upw-daily-pipeline/backfill_wallet_history.py](../../tools/upw-daily-pipeline/backfill_wallet_history.py) · Find `read_relationship_with_updates` · [中文](a.zh.md#a5)

New registrations can live in incremental files. The pipeline reads the baseline and updates, normalizes textual UIDs and deduplicates the merged rows. Inspect the final record for a new user.

**Risk and limits**　The last baseline row cannot establish freshness. Spreadsheet type conversion can damage identifiers.

**Check and improve**　Update one existing UID and add one new UID. Population should rise by one and the existing row should follow version order.

## Diagnosing an export

The UI reports 3,663 rows and the file shows 3,664. Check header handling, unique card IDs and successful states, then check for concurrent changes. Do not treat a difference of one as automatic approval.

---

[Knowledge tree](../../README.en.md#learn) · [B · UPB calculations in Python](b.en.md)
