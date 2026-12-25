"use client";

import { useEffect, useState } from "react";
import { createWorkbook } from "@/lib/xlsx-export";

export type SegmentMeta = {batch:string; counts:number[]};
type Row = [string,number,number,number,number,number,string,number,string,number|null];

export function WalletSegments({lang,end,meta}:{lang:string;end:string;meta?:SegmentMeta}) {
  const t=(zh:string,en:string)=>lang==="zh"?zh:en;
  const [index,select]=useState(0);
  const [local,setLocal]=useState<Row[][]|null>(null);
  const [error,setError]=useState(false);
  async function loadFile(file:File) {
    setLocal(null);
    setError(false);
    try {
      const bytes=await file.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
      if(hash!==meta?.batch) throw Error();
      const data=JSON.parse(new TextDecoder().decode(bytes));
      if(data.end!==end || data.groups.length!==5 || meta.counts.some((n,i)=>data.groups[i].length!==n)) throw Error();
      setLocal(data.groups);
    } catch { setError(true); }
  }
  const names=[t("高频中断","Paused"),t("频次下降","Frequency drop"),t("金额下降","Spend drop"),
    t("高消费","Top spenders"),t("沉睡回流","Reactivated")];
  const rules=[
    t("前7天至少3笔，近7天无消费。","At least 3 prior purchases, none this week."),
    t("前7天至少3笔，近7天仍有消费，笔数下降至少50%。","At least 3 prior purchases, still active with at least 50% fewer purchases."),
    t("前7天消费金额大于零，近7天仍有消费记录，金额下降至少50%。","Positive prior spend, still purchasing with at least a 50% drop in spend."),
    t("近30天消费用户按金额取前10%，人数向上取整，含末位并列。","Top 10% by 30-day spend, rounded up including ties."),
    t("近7天恢复消费，两次消费之间至少有30个完整自然日无消费。仅含60天内能确认上一次消费的用户。","Purchased this week after at least 30 full inactive days. Both purchases must be visible within 60 days.")
  ];
  const day=(n:number)=>new Date(Date.parse(end)-n*86400000).toISOString().slice(0,10);
  if(!meta) return <p>{t("本批次暂无名单","No lists for this batch")}</p>;
  return <>
    <div className="lc-row"><b>{day(6)} – {end}</b><span>{t("前7天","Previous 7 days")} {day(13)} – {day(7)} · {t("近30天","Last 30 days")} {day(29)} – {end}</span></div>
    <article><div className="lc-row">
      <b>{local?t("本机真实名单 · 未上传","Local data · not uploaded"):t("演示模式 · 人数真实，编号和明细为模拟数据","Demo · actual counts, simulated IDs and details")}</b>
      {local?<button onClick={()=>setLocal(null)}>{t("清除本机视图","Clear local view")}</button>:<label className="seg-load">
        {t("读取本机名单","Open local list")}<input type="file" accept=".json" onChange={e=>{
          const f=e.target.files?.[0]; if(f) void loadFile(f); e.target.value="";
        }}/></label>}
    </div>
    {!local&&<small>{t("选择本机分群文件，浏览器仅在本地核对和读取。","Select the matching file. Checked and read locally.")} UPW-{end}.json</small>}
    {error&&<p role="alert">{t("文件与当前批次不符，未载入。","Batch mismatch. File not loaded.")}</p>}</article>
    <div className="lc-cards">{names.map((name,i)=><button className="segment-choice" key={i}
      aria-pressed={index===i} onClick={()=>select(i)}>{name}<strong>{meta.counts[i]}</strong></button>)}</div>
    <article>
      <h2>{names[index]}</h2>
      <p>{rules[index]}</p>
      <small>{t("各组可重叠。名单仅供核查，触达前请复核最新交易、退订与触达权限。","Groups can overlap. Check recent activity, opt-outs and outreach permissions before use.")}</small>
      <Details key={meta.batch+index+Boolean(local)} local={local?.[index]} {...{meta,index,t,end}} name={(local?"":"DEMO-")+names[index]}/>
    </article>
  </>;
}

function Details({meta,index,t,end,name,local}:{local?:Row[];meta:SegmentMeta;index:number;t:(zh:string,en:string)=>string;end:string;name:string}) {
  const [rows,setRows]=useState<Row[]|null>(local??null);
  const [failed,fail]=useState(false);
  const [query,search]=useState("");
  const [page,go]=useState(0);
  useEffect(()=>{
    if(local) return;
    const ac=new AbortController();
    fetch(`/api/wallet-segments?group=${index}&batch=${meta.batch}`,{cache:"no-store",signal:ac.signal})
      .then(async res=>{
        if(res.status===401) location.replace("/access");
        if(!res.ok) throw Error();
        const data=await res.json() as {batch:string;rows:Row[]};
        if(data.batch!==meta.batch || !Array.isArray(data.rows) || data.rows.length!==meta.counts[index] ||
          new Set(data.rows.map(r=>r[0])).size!==data.rows.length) throw Error();
        if(!ac.signal.aborted) setRows(data.rows);
      }).catch(()=>{if(!ac.signal.aborted) fail(true)});
    return ()=>ac.abort();
  },[index,meta,local]);
  if(!rows) return <p role="status">{failed?t("名单不可用，请点上方重新读取。","List unavailable. Reload above."):t("加载中…","Loading…")}</p>;
  const matches=rows.filter(r=>r[0].includes(query.trim()));
  const headers=["UID",t("前7天笔数","Prior 7d count"),t("近7天笔数","Last 7d count"),t("前7天 USDT","Prior 7d USDT"),
    t("近7天 USDT","Last 7d USDT"),t("近30天 USDT","Last 30d USDT"),t("最后消费日","Last purchase"),t("未消费天数","Days inactive")];
  if(index===4) headers.push(t("回流日期","Return date"),t("回流前空白天数","Inactive before return"));
  function download(only:boolean) {
    const size=only?1:headers.length;
    const bytes=createWorkbook([{name,headers:headers.slice(0,size),rows:matches.map(r=>r.slice(0,size))}]);
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    a.download=`UPW-${name}-${end}-${matches.length}-${only?"UID":"Details"}.xlsx`;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  return <>
    <div className="lc-row segment-tools"><div>
      <input type="search" aria-label="UID" placeholder={t("搜索 UID","Search UID")} value={query}
        onChange={e=>{search(e.target.value);go(0)}}/>
      <span>{t("匹配","Matched")} {matches.length} / {rows.length}</span></div>
      <div><button disabled={!matches.length} onClick={()=>download(false)}>{t("下载明细","Download details")} · {matches.length}</button>
      <button disabled={!matches.length} onClick={()=>download(true)}>{t("仅下载 UID","UIDs only")} · {matches.length}</button></div>
    </div>
    <div style={{overflowX:"auto"}}><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{matches.slice(page*20,page*20+20).map(r=><tr key={r[0]}>{r.slice(0,headers.length).map((v,i)=>
        <td key={i}>{typeof v==="number" ? v.toLocaleString("en-US",{maximumFractionDigits:8}):v}</td>)}</tr>)}</tbody></table></div>
    {!matches.length?<p>{t("没有匹配的用户","No matches")}</p>:<div className="lc-row segment-tools">
      <button disabled={!page} onClick={()=>go(page-1)}>{t("上一页","Previous")}</button>
      <span>{page+1} / {Math.ceil(matches.length/20)}</span>
      <button disabled={(page+1)*20>=matches.length} onClick={()=>go(page+1)}>{t("下一页","Next")}</button>
    </div>}
  </>;
}
