"use client";

import { useEffect, useState } from "react";
import { WalletProfiles, type ProfileMeta } from "./wallet-profiles";
import { WalletSegments, type SegmentMeta } from "./wallet-segments";
import { WalletSpendChange } from "./wallet-spend-change";
import { RefreshCw } from "lucide-react";

type Period = {
  days:number; users:number; orders:number; amount:number; previous:number; previousAmount:number;
  previousOrders:number; both:number; paused:number; newOnly:number; review:number; decline:number; frequency:number[];
};
type Group = {day:string;users:number;retained:Record<number,number|undefined>} & Partial<Record<1|3|7,[number|null,number|null,number]>>;
type Snapshot = {
  ranges:Record<string,Period>; segments?:SegmentMeta; profiles?:ProfileMeta; end:string; daily:[string,number,number,number][]; periods:Period[];
  activation:null|{groups:Group[];retention:[number,number,number][]};
};
const num=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
const rate=(n:number,d:number)=>d?(100*n/d).toFixed(2)+"%":"—";
const shift=(end:string,offset:number)=>new Date(Date.parse(end)+offset*86400000).toISOString().slice(0,10);

type Span=[string,string];
function DateRange({label,min,max,value,change,zh}:{
  label:string;min:string;max:string;value:Span;change:(v:Span)=>void;zh:boolean
}) {
  return <div className="lc-dates" role="group" aria-label={label}>
    <b>{label}</b>
    {value.map((v,i)=><label key={i}>
      {i===0?(zh?"开始":"From"):(zh?"结束":"To")}
      <input type="date" min={min} max={max} value={v} onChange={e=>{
        const date=e.currentTarget.value;
        change(i===0?[date,value[1]]:[value[0],date]);
      }}/>
    </label>)}
    <button aria-pressed={value[0]===min&&value[1]===max} onClick={()=>change([min,max])}>{zh?"全部日期":"All dates"}</button>
  </div>;
}

export function WalletLifecycle({lang,back}:{lang:string;back:()=>void}) {
  const t=(zh:string,en:string)=>lang==="zh"?zh:en;
  const [data,setData]=useState<Snapshot|null>(null);
  const [failed,setFailed]=useState(false);
  const [reload,setReload]=useState(0);
  const [tab,select]=useState(0);
  const [period,range]=useState<Span|null>(null);
  const [registered,filterDates]=useState<Span|null>(null);
  const [metric,choose]=useState<1|2|3>(1);
  const [windowSize,observe]=useState<1|3|7>(7);
  useEffect(()=>{
    const ac=new AbortController();
    fetch("/api/wallet-lifecycle",{signal:ac.signal,cache:"no-store"}).then(async res=>{
      if(res.status===401)location.replace("/access");
      if(!res.ok)throw Error();
      const body=await res.json() as Snapshot & {version:number;environment:string;platform:string};
      if(body?.version!==1||body.environment!==(process.env.NEXT_PUBLIC_DEPLOYMENT_ENV??"production")||body.platform!=="wallet"||body.daily?.length!==60||body.periods?.length!==3||!body.ranges)throw Error();
      if(!ac.signal.aborted)setData(body);
    }).catch(()=>{if(!ac.signal.aborted)setFailed(true)});
    return ()=>ac.abort();
  },[reload]);
  const tabs=[t("消费活跃","Activity"),t("新客转化","Activation"),t("留存与预警","Retention & alerts"),t("数据覆盖","Coverage"),t("用户分群","Segments"),...(data?.profiles?[t("用户 360°","User 360°"), t("消费变化","Spend changes")]:[])];
  const metrics=[t("消费人数","Spenders"),t("消费笔数","Purchases"),t("消费金额 · USDT","Spend · USDT")];
  const first=data?.daily[0][0]??"";
  const last=data?.end??"";
  const [since,until]=period??[last?shift(last,-6):"",last];
  const current=data?.ranges[since+"/"+until];
  const compare=current?.previous!=null;
  const all=data?.activation?.groups??[];
  const minReg=all[0]?.day??"";
  const maxReg=all[all.length-1]?.day??"";
  const [from,to]=registered??[minReg,maxReg];
  const validReg=from>=minReg&&to<=maxReg&&from<=to&&!!from;
  const groups=validReg?all.filter(g=>g.day>=from&&g.day<=to):[];
  const retention=[1,7,14,30].map(n=>{
    const eligible=groups.filter(g=>g.retained[n]!=null);
    return [n,eligible.reduce((sum,g)=>sum+g.users,0),eligible.reduce((sum,g)=>sum+g.retained[n]!,0)];
  });
  const ready=groups.filter(g=>g[windowSize]);
  const total=ready.reduce((s,g)=>s+g.users,0);
  const converted=ready.reduce((s,g)=>s+(g[windowSize]?.[2]||0),0);
  const points=data?.daily.filter(d=>d[0]>=since&&d[0]<=until)||[];
  const max=Math.max(1,...points.map(d=>d[metric]));
  const missing=t("待补采","Missing source");
  const pending=t("观察中","Observing");
  const cards=(values:[string,string,string][])=><div className="lc-cards">{values.map(([key,value,desc])=>
    <article key={key}><span>{key}</span><strong>{value}</strong><small>{desc}</small></article>)}</div>;
  const coverage=all.length?minReg+" – "+maxReg+" · "+all.length+t(" 个注册日"," cohorts"):missing;
  const invalid=t("请在可用日期内选择起止日期，开始日期不能晚于结束日期。","Choose dates within coverage, with start on or before end.");
  const cohortNote=!validReg&&all.length?invalid:!groups.length?missing:
    groups.length+t(" 个注册日"," cohorts")+(shift(from,groups.length-1)!==to?t(" · 仅统计已采集日期"," · covered dates only"):"");
  const registrationFilter=all.length?<DateRange label={t("注册日期","Registration")} min={minReg} max={maxReg}
    value={[from,to]} change={filterDates} zh={lang==="zh"}/>:null;
  return <section className="lc">
    <div className="lc-row"><button onClick={back}>← {t("返回看板","Dashboard")}</button>
      <span>UPW · UTC+8 · {t("交易截至","Transactions through")} {data?.end||"—"}</span>
      <button onClick={()=>{setData(null);range(null);filterDates(null);setFailed(false);setReload(n=>n+1)}}><RefreshCw size={14}/>{t("重新读取","Reload")}</button></div>
    <div className="lc-row lc-tabs">{tabs.map((label,i)=><button key={label} aria-pressed={tab===i} onClick={()=>select(i)}>{label}</button>)}</div>
    {!data?<p role="status">{failed?t("暂时无法读取数据，请重试。","Data unavailable. Please retry."):t("读取中…","Loading…")}</p>:<>
    {(tab===0||tab===2)&&<article>
      <div className="lc-row">
        <DateRange label={t("消费日期","Purchases")} min={first} max={last} value={[since,until]} change={range} zh={lang==="zh"}/>
        <div>{[1,7,30].map(n=><button key={n} aria-pressed={until===last&&current?.days===n}
          onClick={()=>range([shift(last,1-n),last])}>{t("近 ","Last ")}{n}{t(" 天",n===1?" day":" days")}</button>)}</div>
      </div>
      <p role="status">{!current?invalid:compare?t("对比前期 ","Prior period ")+shift(since,-current.days)+" – "+shift(since,-1)
        :t("前期数据不足，无法计算同期对比与预警。","Insufficient prior data for comparisons and alerts.")}
        {" · "}{t("可选 ","Available ")}{first} – {last}</p>
    </article>}
    {tab===0&&current&&<>
      {cards([...[current.users,current.orders,current.amount].map((v,i):[string,string,string]=>[metrics[i],num(v),t("前期 ","Prior ")+(compare?num([current.previous,current.previousOrders,current.previousAmount][i]):"—")]),
        [t("平均每笔 · USDT","Avg. purchase · USDT"),current.orders?num(current.amount/current.orders):"—",t("消费金额 ÷ 笔数","Spend / purchases")]])}
      <article><div className="lc-row"><h2>{points.length}{t(" 天趋势"," days")}</h2>
      <div>{metrics.map((m,i)=><button key={m} aria-pressed={metric===i+1} onClick={()=>choose((i+1) as 1|2|3)}>{m}</button>)}</div></div>
      <div className="lc-chart">{points.map(d=><div key={d[0]} title={d[0]+" · "+num(d[metric])}>
        <small>{num(d[metric])}</small><i style={{height:135*d[metric]/max+"px"}}/><span>{d[0].slice(5)}</span></div>)}</div>
      <small>{t("按提交时间统计已完成的消费，按 UID 去重。金额取用户卡流水支出，不含取现、开卡费，不扣退款。","Completed purchases by submission date, unique users. Card debits exclude ATM and fees, before refunds.")}</small></article>
      <article><h2>{t("按消费频次分组","Purchase frequency")}</h2>
      {current.frequency.map((v,i)=><div key={i} className="lc-band"><span>{["1","2–4","5–9","10+"][i]}{t(" 笔"," purchases")}</span><progress max={current.users||1} value={v}/><b>{v} · {rate(v,current.users)}</b></div>)}</article>
    </>}
    {tab===1&&<><div className="lc-row">{registrationFilter}<div>{([1,3,7] as const).map(n=><button key={n} aria-pressed={windowSize===n} onClick={()=>observe(n)}>{24*n} {t("小时","hours")}</button>)}</div></div>
      <small>{cohortNote} · {t("可选 ","Available ")}{coverage}</small>
      {groups.length>0&&<>{cards([[t("注册人数","Registrations"),groups.length?num(groups.reduce((s,g)=>s+g.users,0)):"—",cohortNote],
        [t("满观察期人数","Eligible users"),num(total),t("按完整注册日纳入","Full registration days")],
        [t("首刷人数","First spenders"),total?num(converted):"—",windowSize*24+" h"],
        [t("首刷率","First spend rate"),rate(converted,total),t("首刷人数 ÷ 满观察期人数","First spenders / eligible users")]])}
      <article><h2>{t("按注册日追踪","Registration cohorts")}</h2>
      <p>{t("各列按注册后所选时长独立统计。成功申请按当前状态和更新时间估算，无法确认激活时间。申请覆盖不足时，仍可单独核对消费。","Each metric uses the selected hours from registration. Successful applications use status and update time, not activation time. Purchases are verified independently.")}</p>
      <table><thead><tr>{[t("注册日期","Registered"),t("注册","Users"),t("申请开卡","Applied"),t("申请成功","Approved"),t("首刷","First spend"),t("首刷率","Rate")].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{groups.map(g=>{const row=g[windowSize];return <tr key={g.day}><td>{g.day}</td><td>{g.users}</td>{[0,1,2].map(i=><td key={i}>{row?row[i]??missing:pending}</td>)}<td>{row?rate(row[2],g.users):pending}</td></tr>})}</tbody></table></article></>}</>}
    {tab===2&&<>
      {current&&compare&&<>
      {cards([[t("连续消费","Returning"),num(current.both),t("两期均有消费","Both periods")],[t("本期有、前期无","Current only"),num(current.newOnly),t("可能含回流用户","Includes reactivations")],
        [t("本期中断","Paused"),num(current.paused),t("仅前期有消费","Prior only")],[t("连续消费占比","Repeat rate"),rate(current.both,current.previous),t("以前期人数为基数","Of prior spenders")]])}
      <article><h2>{t("优先核查","Review queue")}</h2>
      <p><b>{current.review}</b>　{t("前期至少消费 3 笔，本期没有消费。先核对卡片状态和失败记录。","At least 3 prior purchases and none now. Check card status and declines.")}</p>
      <p><b>{current.decline}</b>　{t("前期至少消费 3 笔，本期仍有消费但笔数下降至少一半。","At least 3 prior purchases, still active with at least a 50% drop in count.")}</p>
      <small>{t("以上为试行规则，只提示核查，未判定流失或发送消息。","Trial thresholds for review only. No churn assignment or outreach.")}</small></article>
      </>}
      <article><div className="lc-row"><h2>{t("注册后指定日消费率","Purchase rate on day N")}</h2>{registrationFilter}</div><p>{cohortNote} · {t("当天消费人数 ÷ 已到该日的注册人数，与累计首刷率分开计算。","Spenders on the exact calendar day / eligible registrations.")}</p>
      <div className="lc-cards">{groups.length>0&&retention.map(([n,u,r])=><div key={n}>D{n}<strong>{u?rate(r,u):pending}</strong><small>{u?r+" / "+u:"—"}</small></div>)}</div></article></>}
    {tab===6&&data.profiles&&<WalletSpendChange key={data.profiles.batch} lang={lang} end={data.end} meta={data.profiles} ranges={data.ranges}/>}
    {tab===5&&data.profiles&&<WalletProfiles key={data.profiles.batch} lang={lang} end={data.end} meta={data.profiles}/>}
    {tab===4&&<WalletSegments lang={lang} end={data.end} meta={data.segments}/>}
    {tab===3&&<article><h2>{t("数据来源与缺口","Sources and gaps")}</h2>
      {[[t("交易 · 消费频次与金额","Card purchases"),data.daily[0][0]+" – "+data.end],
        [t("注册与开卡申请","Registration and applications"),coverage],
        [t("渠道获客与国家分布","Acquisition and geography"),t("渠道与地区字段","Channel and region")],
        [t("身份认证","KYC"),t("提交、通过与失败时间","Submission and decision history")],
        [t("首充与资金留存","Funding"),t("钱包充提与余额快照","Deposits, withdrawals and balances")],
        [t("卡片激活与拒付原因","Card activation and declines"),t("激活事件与失败交易","Activation events and failed orders")],
        [t("理财","Wealth"),t("申购、赎回、持仓和收益","Orders, holdings and earnings")],
        [t("登录和活动效果","Login and campaign ROI"),t("登录明细、活动参与、成本与对照组","Login events, participation, costs and controls")],
        [t("长期价值与季节性","Lifetime value and seasonality"),t("更长历史与同期基准","Longer history and comparable periods")]
      ].map(([title,desc],i)=><div className="lc-row lc-source" key={title}><b>{title}</b><span>{i>1?missing+" · ":""}{desc}</span></div>)}</article>}
    </>}
  </section>
}
