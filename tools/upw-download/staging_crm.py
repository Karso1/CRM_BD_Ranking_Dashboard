"""Build UPW metrics and optional separate, restricted review lists."""
import csv
import json
import sqlite3
from collections import Counter
from contextlib import closing
from datetime import datetime, timedelta, date
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo
from lifecycle import DEFAULT_DB, WALLET_FILES, installed_transactions

DAY = timedelta(days=1)


def cohorts(db, daily, end):
    coverage = {name: {date.fromisoformat(d) for d, in db.execute(
        "SELECT day FROM coverage WHERE source=?", (name,))}
        for name in ('registrations','applications')}
    dates = sorted(coverage['registrations'] & daily.keys())
    if not dates:
        return None
    eligible = Counter()
    retained = Counter()
    groups = []
    for d in dates:
        users = db.execute("""SELECT uid,registered_at,
            (SELECT min(applied_at) FROM applications WHERE uid=r.uid AND applied_at>=r.registered_at),
            (SELECT min(updated_at) FROM applications WHERE uid=r.uid AND applied_at>=r.registered_at
             AND status='申请成功') FROM registrations r WHERE substr(registered_at,1,10)=?""",
            (str(d),)).fetchall()
        row = {'day':str(d),'users':len(users),'retained':{}}
        for n in [1,3,7,14,30]:
            if d+n*DAY>end:
                continue
            eligible[n]+=len(users)
            row['retained'][str(n)]=sum(uid in daily[d+n*DAY]['users'] for uid,*_ in users)
            retained[n]+=row['retained'][str(n)]
            if n>7:
                continue
            app_known=all(d+i*DAY in coverage['applications'] for i in range(n+1))
            counts=[0,0,0]
            for uid,reg,apply,success in users:
                deadline=(datetime.fromisoformat(reg)+n*DAY).isoformat(sep=' ')
                counts[0]+=int(bool(apply) and apply<=deadline)
                counts[1]+=int(bool(success) and success<=deadline)
                counts[2]+=any(reg<=ts<=deadline for i in range(n+1)
                               for ts in daily[d+i*DAY]['users'].get(uid,[]))
            row[str(n)]=counts if app_known else [None,None,counts[2]]
        groups.append(row)
    return dict(groups=groups,retention=[[n,eligible[n],retained[n]] for n in (1,7,14,30)])


def date_ranges(daily):
    """Grow the selected and immediately preceding windows one day at a time."""
    dates = sorted(daily)
    if not dates or (dates[-1]-dates[0]).days+1 != len(dates):
        raise ValueError('消费日期不连续')
    counts = [{uid:len(ts) for uid,ts in daily[d]['users'].items()} for d in dates]
    amounts = [sum(daily[d]['amounts'].values()) for d in dates]
    result = {}
    for start, first in enumerate(dates):
        now, before = Counter(), Counter()
        amount = prior = Decimal(0)
        for stop in range(start, len(dates)):
            n = stop-start+1
            now.update(counts[stop])
            amount += amounts[stop]
            bands = [0]*4
            for v in now.values():
                bands[(v>=2)+(v>=5)+(v>=10)] += 1
            row = dict(days=n, users=len(now), orders=sum(now.values()),
                       amount=float(amount), frequency=bands)
            if start >= n:
                before.update(counts[start-n])
                prior += amounts[start-n]
                both = len(before.keys() & now.keys())
                row.update(previous=len(before), previousAmount=float(prior),
                           previousOrders=sum(before.values()), both=both,
                           paused=len(before)-both, newOnly=len(now)-both,
                           review=sum(v>=3 and u not in now for u,v in before.items()),
                           decline=sum(v>=3 and 0<now[u]*2<=v for u,v in before.items()))
            result[f'{first}/{dates[stop]}'] = row
    return result


def build(end, *, lists=False):
    start=end-59*DAY
    verified=installed_transactions(start,end,Path.home()/'Downloads')
    if len(verified)!=60:
        raise ValueError("交易未覆盖连续 60 天，停止生成")
    ids=set()
    daily={}
    for d,orders in verified.items():
        if not ids.isdisjoint(orders):
            raise ValueError("跨日重复")
        ids.update(orders)
        users={}
        amounts=Counter()
        for f in WALLET_FILES.rglob(f"三方金融卡-交易记录-{d}-part*.csv"):
            with f.open(encoding='utf-8-sig',newline='') as stream:
                for r in csv.DictReader(stream):
                    if r['交易类型'].strip()!='消费':
                        continue
                    uid=r['用户UID'].strip()
                    amount,currency=r['用户卡流水'].split()
                    value=-Decimal(amount.replace(',', ''))
                    if currency!='USDT' or not value.is_finite() or value<0:
                        raise ValueError("消费币种或方向异常")
                    users.setdefault(uid,[]).append(r['交易提交时间'])
                    amounts[uid]+=value
        count=sum(map(len,users.values()))
        if count!=sum(x[3]=='消费' for x in orders.values()):
            raise ValueError("消费条数不一致")
        daily[d]=dict(users=users,count=count,amounts=amounts)
    ranges = date_ranges(daily)
    periods = [ranges[f'{end-(n-1)*DAY}/{end}'] for n in (1,7,30)]
    with closing(sqlite3.connect(DEFAULT_DB.as_uri()+'?mode=ro',uri=True)) as db:
        activation=cohorts(db,daily,end)
    summary = dict(environment='staging',platform='wallet',version=1,end=str(end),periods=periods,ranges=ranges,
                daily=[[str(d),len(g['users']),g['count'],float(sum(g['amounts'].values()))] for d,g in sorted(daily.items())],
                activation=activation)


    if lists:
        from segments import save_lists
        from user_profiles import save_profiles
        save_profiles(daily,end,summary,DEFAULT_DB)
        save_lists(daily,end,summary,DEFAULT_DB.parent)
    return summary


if __name__=='__main__':
    result=build(datetime.now(ZoneInfo('Asia/Shanghai')).date()-DAY, lists=True)
    path=DEFAULT_DB.with_name('staging-crm.json')
    path.write_text(json.dumps(result,allow_nan=False))
    print('本地快照已生成，尚未上传。')
