"use client";
import {useMemo,useState} from "react";

export type ProfileMeta={batch:string;count:number;matched:number};
type Match="parent"|"master"|"exception"|"unmapped"|"missing";
type Profile=[string,string,string,string,Match,number|null,number[],[string,number,number][],[string,string][]];
type Batch={end:string;applicationDays:string[];rows:Profile[]};
const number=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
const pageSize=10;

export function WalletProfiles({lang,end,meta}:{lang:string;end:string;meta:ProfileMeta}){
  const t=(cn:string,en:string)=>lang==="zh"?cn:en;
  const [batch,setBatch]=useState<Batch|null>(null);
  const [status,setStatus]=useState(""),[query,search]=useState(""),[bd,owner]=useState("");
  const [tag,segment]=useState(""),[page,turn]=useState(0),[selected,choose]=useState(0);
  const day=(n:number)=>new Date(Date.parse(end)-n*86400000).toISOString().slice(0,10);
  const age=(d:string)=>(Date.parse(end)-Date.parse(d))/86400000;
  const rows=useMemo<Profile[]>(()=>batch?.rows??[
    ["DEMO-001",day(91),"BD A","Alpha","parent",3,[0],[[day(12),3,125],[day(8),1,19]],[]],
    ["DEMO-002",day(23),"BD B","Beta","master",3,[],[[day(2),2,48]],[]],
    ["DEMO-003",day(6),"","","unmapped",0,[],[],[]]
  ],[batch,end]);
  const owners=useMemo(()=>Array.from(new Set(rows.map(r=>r[2]).filter(Boolean))).sort(),[rows]);
  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return rows.filter(r=>(!bd||(bd==="?"?!r[2]:r[2]===bd))&&(!tag||r[6].includes(Number(tag)))&&
      (!q||r[0].toLowerCase()===q||r[3].toLowerCase().includes(q)));
  },[rows,bd,tag,query]);
  function reset(){turn(0);choose(0)}
  function clear(){setBatch(null);setStatus("");owner("");search("");segment("");reset()}
  async function load(file:File){
    clear();setStatus("loading");
    try{
      const bytes=await file.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
      if(hash!==meta.batch)throw Error();
      const data:Batch=JSON.parse(new TextDecoder().decode(bytes));
      if(data.end!==end||data.rows.length!==meta.count)throw Error();
      setBatch(data);setStatus("");
    }catch{setStatus("error")}
  }
  const labels=[t("高频中断","Paused"),t("频次下降","Frequency drop"),t("金额下降","Spend drop"),t("高消费","Top spenders"),t("沉睡回流","Reactivated")];
  const rule={parent:t("上一级 UID","Direct parent"),master:t("总代 UID","Master agent"),exception:t("归属例外规则","Owner exception"),unmapped:t("未命中代理配置","No configured match"),missing:t("缺少关系记录","Missing relationship")};
  const pending=t("待核对","Unassigned");
  const cards=[t("未见成功开卡","No approved card found"),t("仅有已注销卡","Closed only"),t("有未激活卡","Not activated"),t("有已激活卡","Activated")];
  const list=filtered.slice(page*pageSize,(page+1)*pageSize);
  const r=list[selected],last=r?.[7].at(-1)?.[0];
  return <>
    <article><div className="lc-row"><b>UPW · {end} · {number(meta.count)} {t("人","users")} · {t("已匹配（含自营）","Matched incl. in-house")} {number(meta.matched)} · {pending} {number(meta.count-meta.matched)}</b>
    {batch?<button onClick={clear}>{t("清除本机视图","Clear local view")}</button>:<label className="seg-load">{t("读取本机画像","Open local profiles")}<input disabled={status==="loading"} type="file" accept=".json" onChange={e=>{
      const f=e.target.files?.[0];if(f)void load(f);e.target.value="";
    }}/></label>}</div>
    <p role="status">{batch?t("真实画像 · 仅在本机读取，离开画像页即清除","Local profiles · cleared when leaving this tab"):
      status==="loading"?t("正在核对文件","Verifying file"):status==="error"?t("文件与当前批次不符，仍显示示例，请选择 ","File mismatch. Still showing examples. Select "):
      t("下方为模拟示例。查看真实 UID 请选择本机文件 ","Examples below. To view real profiles, open ")}{!batch&&"UPW-360-"+end+".json"}</p>
    <div className="lc-row segment-tools"><input type="search" placeholder={t("完整 UID 或代理名","Exact UID or agent")} value={query} onChange={e=>{search(e.target.value);reset()}}/>
      <select aria-label="BD" value={bd} onChange={e=>{owner(e.target.value);reset()}}><option value="">{t("全部 BD","All BDs")}</option><option value="?">{pending}</option>{owners.map(x=><option key={x}>{x}</option>)}</select>
      <select aria-label={t("分群","Segment")} value={tag} onChange={e=>{segment(e.target.value);reset()}}><option value="">{t("全部分群","All segments")}</option>{labels.map((x,i)=><option key={x} value={i}>{x}</option>)}</select>
      <span>{number(filtered.length)} {t("条结果","results")}</span>
    </div></article>
    {r&&<div className="profile-grid">
      <article>{list.map((p,i)=><button className="profile-pick" key={p[0]} aria-pressed={selected===i} onClick={()=>choose(i)}><span>{p[0]}</span><span>{p[2]||pending}</span></button>)}
      <div className="lc-row"><button disabled={!page} onClick={()=>{turn(page-1);choose(0)}}>←</button>{page+1} / {number(Math.ceil(filtered.length/pageSize))}<button disabled={(page+1)*pageSize>=filtered.length} onClick={()=>{turn(page+1);choose(0)}}>→</button></div></article>
      <article><div className="lc-row"><h2>UID {r[0]}</h2><b>{r[6].map(i=>labels[i]).join(" · ")}</b></div>
      <div className="lc-cards">
        <div>BD · {rule[r[4]]}<strong>{r[2]||pending}</strong>{t("代理","Agent")} · {r[3]||"—"}</div>
        <div>{t("注册至今（天）","Days since registration")}<strong>{r[1]?age(r[1]):"—"}</strong>{r[1]||"—"}</div>
        <div>{t("距上次消费（天）","Days since spend")}<strong>{last?age(last):"—"}</strong>{last||t("近 60 天无消费","None in 60 days")}</div>
      </div>
      <p>{t("卡片快照","Cards")} · {r[5]===null?t("未核验","Unverified"):cards[r[5]]}</p>
      <p>{t("申请记录","Applications")} · {r[8].map(a=>a.join(" ")).join(" / ")||"—"}</p>
      {batch&&<small>{t("申请仅覆盖以下日期，缺失不代表未申请","Application coverage only. Missing does not imply no application")} · {batch.applicationDays.join(", ")||"—"}</small>}
      <table><thead><tr><th>{t("消费区间","Spend period")}</th><th>{t("笔数","Purchases")}</th><th>USDT</th></tr></thead><tbody>
      {[[6,0],[13,7],[29,0],[59,0]].map(([a,b])=>{
        const part=r[7].filter(x=>x[0]>=day(a)&&x[0]<=day(b));
        return <tr key={a}><td>{day(a)} – {day(b)}</td><td>{number(part.reduce((s,x)=>s+x[1],0))}</td><td>{number(part.reduce((s,x)=>s+x[2],0))}</td></tr>
      })}</tbody></table>
      {!!last&&<details><summary>{t("逐日消费 · 近 60 天","Daily spend · last 60 days")}</summary><table><tbody>{r[7].slice().reverse().map(([date,n,sum])=><tr key={date}><td>{date}</td><td>{n} {t("笔","purchases")}</td><td>{number(sum)} USDT</td></tr>)}</tbody></table></details>}
      </article></div>}
  </>;
}
