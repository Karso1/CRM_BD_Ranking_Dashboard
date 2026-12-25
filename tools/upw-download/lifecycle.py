#!/usr/bin/env python3
"""Validate and import a UPW CRM batch into a local, restartable SQLite store."""

import argparse
from contextlib import closing
import csv
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import sqlite3
from zoneinfo import ZoneInfo


DEFAULT_DB = Path(__file__).resolve().parent / ".local" / "lifecycle.sqlite3"
WALLET_FILES = Path(__file__).resolve().parents[1] / "daily-operations" / "03-原始数据" / "UPW每日数据" / "total data" / "01-交易数据"
DATE_FIELDS = {"registrations": "registered_at", "applications": "applied_at"}
SCHEMA = """
CREATE TABLE IF NOT EXISTS registrations (
  uid TEXT PRIMARY KEY, registered_at TEXT NOT NULL, master_uid TEXT NOT NULL, parent_uid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  application_id TEXT PRIMARY KEY, uid TEXT NOT NULL, status TEXT NOT NULL,
  applied_at TEXT NOT NULL, updated_at TEXT NOT NULL, collected_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS completed_transactions (
  order_id TEXT PRIMARY KEY, uid TEXT NOT NULL, submitted_at TEXT NOT NULL, kind TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS coverage (
  source TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (source, day)
);
CREATE INDEX IF NOT EXISTS applications_user ON applications (uid, applied_at);
CREATE INDEX IF NOT EXISTS transactions_user ON completed_transactions (uid, submitted_at);
"""


def validate_batch(batch):
    if batch["version"] != 1 or batch["timezone"] != "Asia/Shanghai":
        raise ValueError("CRM 批次的版本或时区不匹配")
    start, end = (date.fromisoformat(batch[key]) for key in ("start", "end"))
    snapshot = datetime.fromisoformat(batch["collected_at"])
    if snapshot.utcoffset() is None:
        raise ValueError("采集时间缺少时区")
    captured = snapshot.astimezone(ZoneInfo("Asia/Shanghai"))
    if not start <= end < captured.date() or (end - start).days >= 31:
        raise ValueError("CRM 批次日期无效")
    normalized = {}
    for source, event_field in DATE_FIELDS.items():
        records = batch[source]["rows"]
        count = batch[source]["count"]
        if type(count) is not int or count != len(records):
            raise ValueError(f"{source} 条数与后台总数不符")
        keys = set()
        normalized[source] = []
        for row in records:
            key = row["uid"] if source == "registrations" else row["application_id"]
            event = datetime.strptime(row[event_field], "%Y-%m-%d %H:%M:%S")
            if not key.isascii() or not key.isdecimal() or not row["uid"].isascii() or not row["uid"].isdecimal():
                raise ValueError(f"{source} 存在无效记录编号或 UID")
            if key in keys or not start <= event.date() <= end:
                raise ValueError(f"{source} 存在重复记录或超出批次日期")
            keys.add(key)
            if source == "registrations":
                normalized[source].append((key, row[event_field], row["master_uid"], row["parent_uid"]))
            else:
                updated = datetime.strptime(row["updated_at"], "%Y-%m-%d %H:%M:%S")
                if updated < event or not row["status"].strip():
                    raise ValueError("开卡申请更新时间或状态无效")
                normalized[source].append((key, row["uid"], row["status"], row[event_field],
                                           row["updated_at"], captured.isoformat()))
    return start, end, normalized


def read_transactions(day, paths):
    records = {}
    for path in paths:
        with path.open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                key, uid = row["订单编号"].strip(), row["用户UID"].strip()
                submitted = datetime.strptime(row["交易提交时间"], "%Y-%m-%d %H:%M:%S")
                if (not key or not uid.isascii() or not uid.isdecimal() or submitted.date() != day or
                        row["状态"].strip() != "已完成" or key in records):
                    raise ValueError("交易文件存在重复订单、非已完成流水或日期不匹配")
                records[key] = (key, uid, submitted.isoformat(sep=" "), row["交易类型"].strip())
    return records


def installed_transactions(start, end, downloads):
    """Match installed CSV parts to the original browser count receipts."""
    counts = {}
    for manifest in sorted((downloads / "UPW").glob("upw-export-*.json")):
        settings = json.loads(manifest.read_text(encoding="utf-8"))
        for entry in settings.get("transactions", []):
            day = date.fromisoformat(entry["date"])
            if not start <= day <= end:
                continue
            count = entry["count"]
            if type(count) is not int or count <= 0 or counts.get(day, count) != count:
                raise ValueError(f"{day} 的原始交易验收条数不一致")
            counts[day] = count
    result = {}
    for day, count in sorted(counts.items()):
        files = sorted(WALLET_FILES.rglob(f"三方金融卡-交易记录-{day}-part*.csv"))
        if not files:
            continue
        records = read_transactions(day, files)
        if len(records) != count:
            raise ValueError(f"{day} 本机交易文件与后台清单条数不一致")
        result[day] = records
    return result


def activation_report(connection, start, end):
    report = []
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        last_day = day + timedelta(days=7)
        required_days = [(day + timedelta(days=index)).isoformat() for index in range(8)]
        covered = {
            row[0] for row in connection.execute(
                "SELECT day FROM coverage WHERE source='transactions' AND day BETWEEN ? AND ?",
                (day.isoformat(), last_day.isoformat()),
            )
        }
        registered = connection.execute(
            "SELECT COUNT(*) FROM registrations WHERE substr(registered_at,1,10)=?",
            (day.isoformat(),),
        ).fetchone()[0]
        mature = last_day <= end and covered.issuperset(required_days)
        first_spend = None
        if mature:
            first_spend = connection.execute("""
                SELECT COUNT(*) FROM registrations r WHERE substr(r.registered_at,1,10)=?
                AND EXISTS (SELECT 1 FROM completed_transactions t
                  WHERE t.uid=r.uid AND t.kind='消费' AND t.submitted_at >= r.registered_at
                    AND t.submitted_at <= datetime(r.registered_at, '+7 days'))
            """, (day.isoformat(),)).fetchone()[0]
        report.append({
            "registered_date": day.isoformat(), "registered_users": registered,
            "seven_day_first_spend_users": first_spend,
            "seven_day_first_spend_rate": first_spend / registered if mature and registered else None,
        })
    return report


def card_snapshot(end, downloads):
    """Accept only the installed snapshot matching an original export receipt."""
    import hashlib
    installed = WALLET_FILES.parent / '02-用户卡片' / '金融卡三方 - 用户卡片最新.csv'
    if not installed.is_file():
        return None
    digest = hashlib.sha256(installed.read_bytes()).digest()
    for manifest in sorted((downloads / 'UPW').glob(f'upw-export-{end}*.json'), reverse=True):
        receipt = json.loads(manifest.read_text(encoding='utf-8'))
        card = receipt.get('cards') or {}
        original = Path(card.get('path') or '').resolve()
        if (receipt.get('as_of') != str(end) or downloads.resolve() not in original.parents
                or not original.name.startswith('金融卡三方 - 用户卡片') or not original.is_file()
                or hashlib.sha256(original.read_bytes()).digest() != digest):
            continue
        by_user, seen = {}, set()
        with installed.open(encoding='utf-8-sig', newline='') as stream:
            for row in csv.DictReader(stream):
                uid, key = row['用户UID'], row['用户卡ID']
                if (not uid.isdecimal() or not key.isdecimal() or key in seen or row['卡状态'] != '申请成功'
                        or row['是否激活'] not in ('是','否') or row['销卡状态'] not in ('已注销','未注销')):
                    return None
                seen.add(key)
                if row['创建时间'][:10] <= str(end):
                    status = 1 if row['销卡状态'] == '已注销' else (3 if row['是否激活'] == '是' else 2)
                    by_user[uid] = max(status, by_user.get(uid, 0))
        if len(seen) == card.get('count'):
            return by_user
    return None


def local_review(db, path, downloads=None):
    """Build a private rolling report using coverage, independent of batch order."""
    import tempfile
    from html import escape
    days = {source: {date.fromisoformat(row[0]) for row in db.execute(
        "SELECT day FROM coverage WHERE source=?", (source,))}
        for source in ('registrations', 'applications', 'transactions')}
    end = max(days['registrations'])
    start = max(min(days['registrations']), end - timedelta(days=29))
    span = [start + timedelta(days=i) for i in range((end-start).days+1)]
    missing = [(label, d) for label, source in zip(('注册','申请','交易'), days)
               for d in span if d not in days[source]]
    header = f"""<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>UPW · 新客运营复盘</title>
<style>
body{{background:#f3f7f6;color:#16353b;font:15px/1.65 system-ui;margin:4vw auto;width:min(94%,1050px)}}
header,b,strong,summary{{color:#00765e}}header{{font-weight:700;letter-spacing:.14em}}
h1,h2,p{{margin:.5em 0}}h2{{font-size:19px}}section,details{{background:white;border:1px solid #d9e6e3;
border-radius:14px;padding:20px;margin:16px 0;overflow:auto}}summary{{cursor:pointer;font-weight:bold}}
main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}}
article{{padding:16px;background:#123e42;color:#e0f8f2;border-radius:12px}}big{{display:block;font-size:30px;font-weight:650}}
table{{width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}}
td,th{{padding:9px;text-align:right;border-bottom:1px solid #e6eeeb}}td:first-child,th:first-child{{text-align:left}}
th,small{{color:#526d73}}tr:hover{{background:#f1faf7}}aside{{color:#954615;background:#fff2dc;padding:12px}}
</style><body><header>UPAY WALLET　 /　 本机专用</header><h1>新客运营复盘</h1>
<p>{start} 至 {end}　·　UTC+8　·　仅按注册用户统计</p>"""
    if end < datetime.now(ZoneInfo('Asia/Shanghai')).date() - timedelta(days=1):
        header += '<aside>历史快照，尚未更新到昨天。跟进前请重新采集。</aside>'
    if missing:
        body = '<aside>数据不完整，暂停显示转化指标和跟进名单。请补齐以下日期后重新导入。</aside><section>' + '<br>'.join(
            f'{name}　{d}' for name,d in missing) + '</section>'
    else:
        cutoff = (end+timedelta(days=1)).isoformat()
        rows = db.execute("""
          SELECT r.uid,r.registered_at,
            (SELECT min(applied_at) FROM applications WHERE uid=r.uid
               AND applied_at>=r.registered_at AND applied_at<:stop),
            (SELECT min(updated_at) FROM applications WHERE uid=r.uid AND status='申请成功'
               AND applied_at>=r.registered_at AND updated_at<:stop),
            (SELECT min(submitted_at) FROM completed_transactions WHERE uid=r.uid
               AND kind='消费' AND submitted_at>=r.registered_at AND submitted_at<:stop)
          FROM registrations r WHERE registered_at>=:start AND registered_at<:stop ORDER BY 4,1
        """, {'start':start.isoformat(), 'stop':cutoff}).fetchall()
        cohorts = activation_report(db,start,end)
        eligible = [c for c in cohorts if c['seven_day_first_spend_users'] is not None]
        n = sum(c['registered_users'] for c in eligible)
        k = sum(c['seven_day_first_spend_users'] for c in eligible)
        rate = f'{k/n:.2%}' if n else '—'
        comparison = ''
        if n:
            comparison = '<table><tr><th>注册后</th><th>提交过申请</th><th>观察到申请成功</th><th>已消费</th></tr>'
            mature_rows = [r for r in rows if date.fromisoformat(r[1][:10]) <= end - timedelta(days=7)]
            for hours in (24,72,168):
                counts = [0,0,0]
                for _,reg,*events in mature_rows:
                    deadline = (datetime.fromisoformat(reg) + timedelta(hours=hours)).isoformat(sep=' ')
                    for index,event in enumerate(events):
                        counts[index] += int(bool(event) and event <= deadline)
                comparison += f'<tr><td>{hours} 小时</td>' + ''.join(
                    f'<td>{value} 人 · {value/n:.2%}</td>' for value in counts) + '</tr>'
            comparison += '</table><p>表内三个时点使用同一批满 7 天的新客。上方人数卡片包含仍在观察的新客。</p>'
        snapshot = card_snapshot(end, downloads) if downloads else None
        labels = ['未匹配卡片', '仅见已注销卡', '未注销卡均显示未激活', '有未注销卡显示已激活']
        queue = [(uid,reg,success,labels[snapshot.get(uid,0)] if snapshot is not None else '快照未核验')
                 for uid,reg,_,success,spent in rows if success and not spent]
        if snapshot is None:
            note = '本次没有匹配的已核验卡片快照，卡片状态请到后台确认。'
        else:
            note = '　·　'.join(f'{label} {sum(record[3] == label for record in queue)} 人' for label in reversed(labels))
            note += '。卡片按 UID 匹配，取截止日及以前创建的卡在导出时的状态，不能推断激活日期或某笔申请对应的卡。'
        cards = [('注册人数',len(rows)), ('提交过申请',sum(bool(r[2]) for r in rows)),
                 ('有成功申请',sum(bool(r[3]) for r in rows)), ('已消费',sum(bool(r[4]) for r in rows)),
                 ('7 天首刷率',rate)]
        body = '<main>' + ''.join(f'<article>{label}<big>{value}</big></article>' for label,value in cards) + '</main>'
        body += f"""<section><h2>首刷观察</h2><p>已对账 {len(span)} 天　·　满观察期 {len(eligible)} 批　·　{n} 人中 {k} 人在注册后 168 小时内完成首笔消费。</p>
{comparison}<small>各项按 UID 独立去重，统计到截止日结束。申请成功以当前状态和更新时间判断，不能确认卡片已激活。消费按已完成的消费订单提交时间计算，排除退款、取现及开卡费用。</small></section>
<details><summary>申请成功、尚未观察到消费　·　{len(queue)} 人　 /　展开核查</summary>
<p>{note}</p><p>先到后台确认卡片激活、最新消费与服务记录，再决定是否需要帮助。未自动联系用户。含 UID，请勿转发。</p>
<table><tr><th>UID</th><th>注册时间</th><th>成功申请更新时间</th><th>卡片快照</th></tr>"""
        body += ''.join('<tr>'+''.join(f'<td>{escape(v)}</td>' for v in record)+'</tr>' for record in queue)
        body += """</table></details><section><h2>按注册日查看</h2><table>
<tr><th>注册日</th><th>注册人数</th><th>7 天内首刷</th><th>7 天首刷率</th></tr>"""
        for c in reversed(cohorts):
            users, pct = c['seven_day_first_spend_users'], c['seven_day_first_spend_rate']
            label = '观察中' if users is None else (f'{pct:.2%}' if pct is not None else '—')
            body += f"<tr><td>{c['registered_date']}</td><td>{c['registered_users']}</td><td>{users if users is not None else '—'}</td><td>{label}</td></tr>"
        body += '</table></section>'
    with tempfile.NamedTemporaryFile('w', dir=path.parent, encoding='utf-8', delete=False) as stream:
        stream.write(header + body + '</body></html>')
    os.replace(stream.name, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("batch", type=Path, nargs="?")
    parser.add_argument("--review", action="store_true")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--latest", action="store_true", help="读取下载文件夹内最新的 CRM 批次")
    parser.add_argument("--match-installed-transactions", action="store_true", help="用导出清单对账已安装的逐日交易")
    parser.add_argument("--format", choices=("json", "text"), default="json")
    parser.add_argument("--transactions", type=Path, nargs="+", default=[])
    parser.add_argument("--transaction-count", type=int, help="同日后台已完成交易总数")
    args = parser.parse_args()
    if bool(args.batch) == args.latest:
        parser.error("请选择 CRM 批次文件，或使用 --latest")
    downloads = Path.home() / "Downloads"
    batch_path = args.batch
    if args.latest:
        batch_path = max(downloads.glob("upw-crm-*.json"), key=lambda path: path.stat().st_mtime_ns, default=None)
        if batch_path is None:
            parser.error("下载文件夹未找到 CRM 批次，请先完成 Chrome 采集")
    start, end, sources = validate_batch(json.loads(batch_path.read_text(encoding="utf-8")))
    transaction_days = {}
    if args.transactions or args.transaction_count is not None:
        if args.match_installed_transactions or start != end or args.transaction_count is None or args.transaction_count < 0:
            parser.error("交易导入需要单日批次及非负的后台总数")
        transactions = read_transactions(start, args.transactions)
        if len(transactions) != args.transaction_count:
            parser.error("交易文件条数与后台总数不符")
        transaction_days[start] = transactions
    if args.match_installed_transactions:
        transaction_days = installed_transactions(start, end, downloads)
    os.umask(0o077)
    args.db.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(args.db)) as connection:
        connection.executescript(SCHEMA)
        with connection:
            # Refuse a shrinking snapshot instead of retaining phantom users or
            # silently deleting earlier records based on a partial query.
            for table, key, field in (("registrations","uid","registered_at"),
                                      ("applications","application_id","applied_at")):
                incoming = {row[0] for row in sources[table]}
                previous = {r[0] for r in connection.execute(
                    f"SELECT {key} FROM {table} WHERE substr({field},1,10) BETWEEN ? AND ?",
                    (start.isoformat(),end.isoformat()))}
                if previous - incoming:
                    raise ValueError(f"{table} 本次缺失已入库编号 {len(previous-incoming)} 条，请核对日期及权限")
            connection.executemany("""
                INSERT INTO registrations VALUES (?, ?, ?, ?)
                ON CONFLICT(uid) DO UPDATE SET registered_at=excluded.registered_at,
                  master_uid=excluded.master_uid, parent_uid=excluded.parent_uid
            """, sources["registrations"])
            connection.executemany("""
                INSERT INTO applications VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(application_id) DO UPDATE SET uid=excluded.uid, status=excluded.status,
                  applied_at=excluded.applied_at, updated_at=excluded.updated_at, collected_at=excluded.collected_at
                WHERE excluded.updated_at > applications.updated_at OR
                  (excluded.updated_at = applications.updated_at AND excluded.collected_at >= applications.collected_at)
            """, sources["applications"])
            for source in sources:
                connection.executemany("INSERT OR IGNORE INTO coverage VALUES (?, ?)", (
                    (source, (start + timedelta(days=offset)).isoformat())
                    for offset in range((end - start).days + 1)
                ))
            for day, transactions in transaction_days.items():
                connection.execute("DELETE FROM completed_transactions WHERE substr(submitted_at, 1, 10) = ?", (day.isoformat(),))
                connection.executemany("INSERT INTO completed_transactions VALUES (?, ?, ?, ?)", transactions.values())
                connection.execute("INSERT OR IGNORE INTO coverage VALUES ('transactions', ?)", (day.isoformat(),))
        found = connection.execute("""
            SELECT COUNT(*),
              SUM(EXISTS (SELECT 1 FROM applications a WHERE a.uid=r.uid
                AND a.applied_at >= r.registered_at AND substr(a.applied_at,1,10) <= ?)),
              SUM(EXISTS (SELECT 1 FROM applications a WHERE a.uid=r.uid AND a.status='申请成功'
                AND a.applied_at >= r.registered_at AND substr(a.updated_at,1,10) <= ?))
            FROM registrations r WHERE substr(r.registered_at,1,10) BETWEEN ? AND ?
        """, (end.isoformat(), end.isoformat(), start.isoformat(), end.isoformat())).fetchone()
        covered = connection.execute("""
            SELECT COUNT(*) FROM coverage WHERE source='transactions' AND day BETWEEN ? AND ?
        """, (start.isoformat(), end.isoformat())).fetchone()[0]
        observed_purchase_users = None
        if covered == (end - start).days + 1:
            observed_purchase_users = connection.execute("""
                SELECT COUNT(*) FROM registrations r
                WHERE substr(r.registered_at,1,10) BETWEEN ? AND ? AND EXISTS (
                  SELECT 1 FROM completed_transactions t WHERE t.uid=r.uid AND t.kind='消费'
                    AND t.submitted_at >= r.registered_at AND substr(t.submitted_at,1,10) <= ?
                )
            """, (start.isoformat(), end.isoformat(), end.isoformat())).fetchone()[0]
        report = {
            "start": start.isoformat(), "end": end.isoformat(), "registrations": len(sources["registrations"]),
            "applications": len(sources["applications"]),
            "completed_transactions": sum(map(len, transaction_days.values())) if transaction_days else None,
            "cohort_applied": found[1] or 0, "cohort_application_success_by_updated_date": found[2] or 0,
            "transaction_days_verified": covered, "cohort_observed_purchase_users": observed_purchase_users,
            "seven_day_activation_by_registration_date": activation_report(connection, start, end),
        }
        if args.review:
            review = args.db.with_name("UPW新客复盘.html")
            local_review(connection, review, downloads)
            report["review"] = str(review)
            if args.format == "text":
                print(f"本地报告 {review}")
        if args.format == "json":
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            print(f"CRM 批次涵盖 {start} 至 {end}（UTC+8）")
            print(f"注册 {report['registrations']:,} 人，开卡申请 {report['applications']:,} 笔")
            print(f"交易已对账 {covered}/{(end - start).days + 1} 天")
            if report["completed_transactions"] is not None:
                print(f"本次合并已完成交易 {report['completed_transactions']:,} 条")
            mature = [row for row in report["seven_day_activation_by_registration_date"]
                      if row["seven_day_first_spend_rate"] is not None]
            for cohort in mature:
                print(f"{cohort['registered_date']} 注册新客，7 天内首刷 "
                      f"{cohort['seven_day_first_spend_users']}/{cohort['registered_users']} "
                      f"（{cohort['seven_day_first_spend_rate']:.2%}）")
            if not mature:
                print("本批暂没有覆盖完整 7 天观察窗口的注册批次")


if __name__ == "__main__":
    main()
