"""Verified card usage by business day. No user identifiers in HTML."""
from datetime import timedelta,datetime,date
from pathlib import Path
from zoneinfo import ZoneInfo
from tempfile import NamedTemporaryFile
from collections import Counter
from lifecycle import installed_transactions,DEFAULT_DB


def summarize(days, end):
    period = [end - timedelta(days=i) for i in reversed(range(30))]
    missing = [str(day) for day in period if day not in days]
    if missing:
        raise ValueError("缺少交易日 " + ", ".join(missing))
    seen, daily = set(), {}
    for day in period:
        if not seen.isdisjoint(days[day]):
            raise ValueError("跨日重复订单")
        seen.update(days[day])
        daily[day] = Counter(uid for _,uid,_,kind in days[day].values() if kind=='消费')
    recent = sum((daily[d] for d in period[-7:]), Counter())
    previous = sum((daily[d] for d in period[-14:-7]), Counter())
    return daily,recent,previous,len(seen)


def main():
    end = datetime.now(ZoneInfo('Asia/Shanghai')).date()-timedelta(days=1)
    start = end-timedelta(days=29)
    days = installed_transactions(start,end,Path.home()/'Downloads')
    daily,latest,prior,count = summarize(days,end)
    monthly = sum(daily.values(),Counter())
    cards = [('30 天消费人数',len(monthly)),('消费笔数',sum(monthly.values())),
             ('前 7 天消费人数',len(prior)),('近 7 天消费人数',len(latest))]
    both=len(prior.keys() & latest.keys())
    quiet=len(prior)-both
    active=len(latest)-both
    repeat=sum(1 for uid,v in prior.items() if v>=3 and uid not in latest)
    html=f"""<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>UPW 消费活跃度</title><style>
body{{margin:4% auto;width:min(96%,990px);background:#eff5f4;color:#16353b;font:15px/1.7 system-ui}}
section,article{{padding:18px;background:white;border-radius:14px;margin:10px 0}}
main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}}
b{{display:block;font-size:30px;color:#00775d}}
table{{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}}
td,th{{text-align:right;padding:7px;border-bottom:1px solid #ddeae6}}
td:first-child,th:first-child{{text-align:left}}meter{{width:90%}}h2{{margin:0}}
</style><body>UPAY WALLET　·　UTC+8　·　本机复盘<h1>消费活跃度</h1>
{start} 至 {end}　·　30 天已核对 {count:,} 条完成流水
<main>""" + ''.join(f'<article>{title}<b>{v:,}</b></article>' for title,v in cards)
    html+=f"""</main><section><h2>两周对比</h2>
<p>{end-timedelta(days=13)} 至 {end-timedelta(days=7)} 与 {end-timedelta(days=6)} 至 {end}</p>
两周都有消费 {both} 人，只有近一周有消费 {active} 人，只有前一周有消费 {quiet} 人。
其中前一周消费至少三笔、近一周没有消费的有 {repeat} 人。
<p>建议先排查节假日、卡片状态和交易失败，再决定是否跟进。单周没有消费不能判定为流失。仅统计交易类型为消费、状态已完成的记录，按提交时间归日，按 UID 去重。</p></section>
<section><table><tr><th>业务日</th><th>消费人数</th><th>相对峰值</th><th>消费笔数</th></tr>"""
    peak=max(1,max(map(len,daily.values())))
    for d,users in reversed(daily.items()):
        html+=f'<tr><td>{d}</td><td>{len(users)}</td><td><meter max="{peak}" value="{len(users)}"></meter></td><td>{sum(users.values()):,}</td></tr>'
    path=DEFAULT_DB.with_name("UPW消费活跃度.html")
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    with NamedTemporaryFile('w',dir=path.parent,encoding='utf-8',delete=False) as stream:
        stream.write(html+'</table></section></body></html>')
    Path(stream.name).replace(path)
    print(start,end,count,cards,both,active,quiet,repeat)


if __name__=='__main__':
    main()
