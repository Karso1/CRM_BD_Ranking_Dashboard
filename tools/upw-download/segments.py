"""Local UPW review lists. Keep all artifacts in the ignored private directory."""
import hashlib
import json
from collections import Counter, defaultdict
from datetime import timedelta
from secrets import token_hex

LABELS = ['高频中断','频次下降','金额下降','高消费','沉睡回流']
HEADERS = ['UID','前7天笔数','近7天笔数','前7天 USDT','近7天 USDT','近30天 USDT','最后消费日','未消费天数','回流日期','回流前空白天数']


def segment_rows(daily, end):
    if set(daily) != {end-timedelta(days=i) for i in range(60)}:
        raise ValueError('需要连续60天交易')
    history = defaultdict(list)
    counts = [Counter(), Counter()]
    amounts = [Counter(), Counter()]
    month = Counter()
    for day in sorted(daily):
        age = (end-day).days
        for uid, timestamps in daily[day]['users'].items():
            history[uid].append(day)
            value = daily[day]['amounts'][uid]
            if age < 30:
                month[uid] += value
            if age < 14:
                counts[age//7][uid] += len(timestamps)
                amounts[age//7][uid] += value
    ranked = sorted(month.values(), reverse=True)
    cutoff = ranked[(len(ranked)-1)//10] if ranked else None
    groups = [[] for _ in LABELS]
    for uid, dates in sorted(history.items()):
        now, prev = (c[uid] for c in counts)
        cur, old = (a[uid] for a in amounts)
        returns = [(str(b), (b-a).days-1) for a,b in zip(dates,dates[1:])
                   if (end-b).days < 7 and (b-a).days > 30]
        row = [uid, prev, now, float(old), float(cur), float(month[uid]),
               str(dates[-1]), (end-dates[-1]).days, *(returns or [('',None)])[0]]
        flags = [prev >= 3 and not now, prev >= 3 and 0 < now*2 <= prev,
                 now > 0 and old > 0 and cur*2 <= old,
                 uid in month and month[uid] >= cutoff, bool(returns)]
        for group, include in zip(groups, flags):
            if include:
                group.append(row)
    for group, idx in zip(groups,[3,1,3,5,9]):
        group.sort(key=lambda row: -row[idx])
    return groups


def save_lists(daily, end, summary, folder):
    from openpyxl import Workbook
    from openpyxl.utils import get_column_letter
    groups = segment_rows(daily,end)
    weekly = summary['periods'][1]
    if [len(g) for g in groups[:2]] != [weekly['review'],weekly['decline']]:
        raise ValueError('名单与看板人数不一致')
    payload = json.dumps(dict(end=str(end),groups=groups),allow_nan=False,separators=(',',':')).encode()
    batch = hashlib.sha256(payload).hexdigest()
    summary['segments'] = dict(batch=batch,counts=list(map(len,groups)))
    # Only demo identifiers and simulated metrics go to staging.
    samples = []
    aliases = {}
    for index, group in enumerate(groups):
        rows = []
        for j, item in enumerate(group):
            uid = aliases.setdefault(item[0], 'DEMO-'+token_hex(6))
            prev = [4,6,2,5,0][index]
            now = [0,2,2,4,1][index]
            age = 7+j%7 if index==0 else j%7
            last = str(end-timedelta(days=age))
            price = 10+j%20
            old = prev*price
            cur = now*price if index!=2 else price
            rows.append([uid,prev,now,old,cur,old+cur+(5000 if index==3 else 0),last,age,
                         last if index==4 else '',30 if index==4 else None])
        samples.append(rows)
    detail = dict(environment='staging',platform='wallet',version=1,end=str(end),batch=batch,groups=samples,demo=True)
    private = folder/'UPW用户分群'
    private.mkdir(mode=0o700,exist_ok=True)
    local = private/f'UPW-{end}.json'
    tmp = local.with_suffix('.tmp')
    tmp.write_bytes(payload)
    tmp.chmod(0o600)
    tmp.replace(local)
    book = Workbook()
    book.remove(book.active)
    for name, rows in zip(LABELS,groups):
        sheet = book.create_sheet(name)
        sheet.append(HEADERS)
        for row in rows:
            sheet.append(row)
        sheet.freeze_panes = 'B2'
        sheet.auto_filter.ref = sheet.dimensions
        for i in range(1,len(HEADERS)+1):
            sheet.column_dimensions[get_column_letter(i)].width = 21
        for cell in sheet[1]:
            from openpyxl.styles import Font, PatternFill
            cell.font = Font(bold=True,color='FFFFFF')
            cell.fill = PatternFill('solid',fgColor='087F68')
    path = private/f'UPW用户分群-{end}.xlsx'
    tmp = path.with_suffix('.tmp.xlsx')
    book.save(tmp)
    tmp.chmod(0o600)
    tmp.replace(path)
    if groups:
        export = Workbook()
        export.remove(export.active)
        for name, rows in zip(LABELS,groups):
            sheet = export.create_sheet(name)
            sheet.column_dimensions['A'].width=24
            sheet.append(['UID'])
            for row in rows:
                sheet.append([row[0]])
        target=private/f'UPW-UID-{end}.xlsx'
        export.save(target)
        target.chmod(0o600)
    path = folder/'staging-segments.json'
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(detail,allow_nan=False))
    tmp.chmod(0o600)
    tmp.replace(path)
    print('UPW',end,dict(zip(LABELS,map(len,groups))))
