"use client";

import { defaultReportingPeriod, reportingDate, reportingEnd, periodTargetWeight, reportingDayCount, defaultHistoryStart } from "@/lib/reporting-period";
import { ThemeToggle } from "@/components/theme-toggle";
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Activity, ArrowDown, ArrowUp, ArrowUpDown, BarChart3, ChevronDown, Download, LayoutDashboard, ShieldCheck, LogOut, RefreshCw, RotateCcw, Search, UsersRound, Waypoints, Zap } from "lucide-react";

import { DashboardDatePicker, FilterSelect } from "@/components/dashboard-filters";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { agentActivity, activityKey } from "@/lib/agent-activity";
import { AgentProfileButton } from "@/components/agent-profile";
import { findAgentProfile, compareCooperationStart, type AgentProfile } from "@/lib/agent-profiles";
import { displayedOwner as publicOwner, entityIdentity } from "@/lib/owner-display";
import { includesPlatform, isPlatformAccess, type Platform, type PlatformAccess } from "@/lib/platform-access";
import { createWorkbook, type WorkbookSheet } from "@/lib/xlsx-export";

const WalletLifecycle=lazy(()=>import("@/components/wallet-lifecycle").then(m=>({default:m.WalletLifecycle})));
const ApiClientUpdate=lazy(()=>import("@/components/api-client-update").then(m=>({default:m.ApiClientUpdate})));
const SecurityPanel=lazy(()=>import("@/components/security-panel").then(m=>({default:m.SecurityPanel})));
const Trend=lazy(()=>import("@/components/dashboard-charts").then(m=>({default:m.Trend})));
const Contribution=lazy(()=>import("@/components/dashboard-charts").then(m=>({default:m.Contribution})));
const Daily=lazy(()=>import("@/components/dashboard-charts").then(m=>({default:m.Daily})));

type View = "BD" | "总体" | "代理商" | "API";
type Lang = "zh" | "en";

type SortKey = "name" | "owner" | "target" | "recharge" | "rechargeAmount" | "completion" | "consumption" | "yesterday" | "cardsVirtual" | "cardsPhysical" | "status" | "cooperationStart";
type CardMetrics = { cards:number; cardsVirtual?:number; cardsPhysical?:number };
type Overall = { name:string; target:number; recharge:number; rechargeAmount?:number; consumption?:number; yesterday:number } & CardMetrics;
type Detail = { name:string; owner:string; type:"代理商"|"API"; recharge:number; rechargeAmount?:number; consumption:number; yesterday:number } & CardMetrics;
type RankingRow = (Overall & {owner:string;type:"BD"}) | Detail;
type Report = { date:string; details:Omit<Detail,"yesterday">[] };
type Period = { id:string; label:string; start:string; end:string; overall:Overall[]; details:Detail[]; daily:Report[] };
const isStaging = process.env.NEXT_PUBLIC_DEPLOYMENT_ENV === "staging";
// Never bundle complete dashboard snapshots into browser assets: a BD account
// must not be able to download other owners' data from a JavaScript chunk.
const emptyPeriod:Period = {id:"2026-09",label:"September 2026",start:"2026-09-01",end:"2026-09-28",overall:[],details:[],daily:[]};
const fallbackPeriods:Record<Platform,Period[]> = {business:[emptyPeriod],wallet:[emptyPeriod]};
type DashboardPayload = { scope?:{owner:string}; business?:{periods?:Period[];profiles?:AgentProfile[]}; wallet?:{periods?:Period[];profiles?:AgentProfile[]} };
const colors = ["#58d2a5", "#49a6f2", "#59d4e8", "#9b79e8", "#75889a"];
const money = (v:number) => v >= 1e6 ? `${(v/1e6).toFixed(2)}M` : v >= 1e3 ? `${Math.round(v/1e3).toLocaleString()}K` : Math.round(v).toLocaleString();
const number = (v:number) => v.toLocaleString("en-US",{maximumFractionDigits:0});
const optionalMoney = (v:number|undefined) => v===undefined?"—":money(v);
const virtualCards = (row:{cardsVirtual?:number}) => row.cardsVirtual ?? 0;
const physicalCards = (row:{cardsPhysical?:number}) => row.cardsPhysical ?? 0;
const words = {
 zh:{title:"趋势洞察",sub:"数据驱动增长 · 洞察成就未来",dashboard:"看板概览",team:"BD 排名",entities:"代理 / API 排名",trends:"趋势分析",imported:"已导入每日数据",export:"导出日报",month:"月份",allPeriods:"全部历史",basis:"统计口径",mtd:"截至日期（月累计）",range:"起止日期（跨月周期）",asOf:"截至",start:"开始日期",end:"结束日期",reset:"重置筛选",bd:"BD",allBd:"全部BD",recharge:"充值金额",completion:"完成率",dailyRecharge:"当日充值",averageDaily:"日均充值",search:"搜索 BD、代理商或 API",target:"月目标",cumulative:"累计充值",period:"周期充值",rate:"整体完成率",dailyNeed:"后续日均需完成",days:"周期天数",targetHint:"本月总目标",dateHint:"当前统计周期",cards:"开卡",virtualCards:"虚拟卡",physicalCards:"实体卡",cumulativeTrend:"累计充值趋势",actual:"实际累计充值",targetPace:"目标进度",contribution:"BD 贡献占比",daily:"每日充值金额",attention:"异常与关注",seeAll:"查看全部",ranking:"排行榜",overall:"总体",agents:"代理商",api:"API",rank:"排名",owner:"归属 BD",consumption:"累计消费",status:"状态",noTarget:"未设目标",monthTotal:"月累计",periodRange:"周期",above:"超目标",onTrack:"进度正常",watch:"需关注",behind:"落后",none:"当前没有需要特别关注的 BD",source:"数据来源：UB每日数据.xlsx · 数据会跟随日期、BD 与类型筛选联动",gap:"预计缺口",compared:"较前一日",language:"EN"},
 en:{title:"Trend Intelligence",sub:"Data-driven growth · Insight for what comes next",dashboard:"Overview",team:"BD Ranking",entities:"Agent / API Ranking",trends:"Trend Analysis",imported:"Daily data imported",export:"Export report",month:"Month",allPeriods:"All history",basis:"Calculation basis",mtd:"As-of date (month-to-date)",range:"Date range (cross-month)",asOf:"As of",start:"Start date",end:"End date",reset:"Reset filters",bd:"BD",allBd:"All BDs",recharge:"Recharge",completion:"Achievement rate",dailyRecharge:"Daily recharge",averageDaily:"Daily average",search:"Search BD, agent, or API",target:"Monthly target",cumulative:"Cumulative recharge",period:"Period recharge",rate:"Achievement rate",dailyNeed:"Required daily average",days:"Days in period",targetHint:"Total target this month",dateHint:"Current reporting period",cards:"Cards issued",virtualCards:"Virtual cards",physicalCards:"Physical cards",cumulativeTrend:"Cumulative recharge trend",actual:"Actual recharge",targetPace:"Target pace",contribution:"BD contribution",daily:"Daily recharge",attention:"Anomalies & attention",seeAll:"View all",ranking:"Leaderboard",overall:"Overall",agents:"Agents",api:"API",rank:"Rank",owner:"Owner BD",consumption:"Consumption",status:"Status",noTarget:"No target",monthTotal:"Month to date",periodRange:"Period",above:"Above target",onTrack:"On track",watch:"Needs attention",behind:"Behind",none:"No BDs need special attention right now",source:"Source: UB Daily Data.xlsx · Date, BD, and type filters are linked across the dashboard",gap:"Projected gap",compared:"vs previous day",language:"中文"}
} as const;

function Kpi({label,value,hint,icon,accent=false}:{label:string;value:string;hint:string;icon:React.ReactNode;accent?:boolean}){return <article className="kpi"><div><p>{label}</p><strong className={accent?"accent":""}>{value}</strong><span>{hint}</span></div><i>{icon}</i></article>}

class ModuleBoundary extends Component<{children:React.ReactNode;lang:Lang}> {
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  return this.state.failed?<button onClick={()=>window.location.reload()}>{this.props.lang==="zh"?"模块加载失败，重新加载":"Module unavailable. Reload"}</button>:this.props.children;
 }
}

function clearSiteCache(){
 try{for(const key of Object.keys(localStorage))if(key.startsWith(`upay-dashboard:${isStaging?"staging":"production"}:`))localStorage.removeItem(key)}catch{/* Storage may be disabled. */}
}

async function readJson<T>(url:string, signal:AbortSignal, timeout:number) {
 for(let attempt=0;;attempt++){
  const start=performance.now();
  let status=0;
  try {
   const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])});
   status=response.status;
   if(status===401||status===403){window.location.replace("/access");throw Error("Session expired")}
   if(!response.ok)throw Error("Request failed");
   const value= status===204 ? null : await response.json() as T;
   return {value,refresh:response.headers.get("X-Dashboard-Refresh")==="1"};
  } catch(error) {
   if(signal.aborted||attempt>=1||(status>=400&&status<500))throw error;
   await new Promise(resolve=>setTimeout(resolve,350));
  } finally {
   const name="upay:"+url.split("?")[0];
   if(performance.getEntriesByName(name).length>=50)performance.clearMeasures(name);
   performance.measure(name,{start,detail:{status,attempt}});
  }
 }
}

export default function Home(){
 const initialPeriod=fallbackPeriods.business.at(-1)!;
 const [periodSets,setPeriodSets]=useState<Record<Platform,Period[]>>(fallbackPeriods);
 const [profileSets,setProfileSets]=useState<Record<Platform,AgentProfile[]>>({business:[],wallet:[]});
 const [scopeOwner,setScopeOwner]=useState<string|null>(null);
 const [platformAccess,setPlatformAccess]=useState<PlatformAccess|null>(null);
 const [permissionError,setPermissionError]=useState(false);
 const [canExport,setCanExport]=useState(false);
 const [canManageAccounts,setCanManageAccounts]=useState(false);
 const [canApiClients,setCanApiClients]=useState(false);
 const [canLifecycle,setCanLifecycle]=useState(false);
 const [clientsVisited,setClientsVisited]=useState(false);
 const [securityVisited,setSecurityVisited]=useState({security:false,accounts:false});
 const [securityRefresh,setSecurityRefresh]=useState({security:0,accounts:0});
 const [platform,setPlatform]=useState<Platform>("business"),[lang,setLang]=useState<Lang>("en"),[month,setMonth]=useState(initialPeriod.id),[mode,setMode]=useState<"mtd"|"range">("mtd"),[start,setStart]=useState(initialPeriod.start),[end,setEnd]=useState(initialPeriod.end),[owner,setOwner]=useState("全部BD"),[view,setView]=useState<View>("BD"),[search,setSearch]=useState(""),[nav,setNav]=useState("dashboard"),[syncing,setSyncing]=useState(true),[syncFailed,setSyncFailed]=useState(false),[selectedContribution,setSelectedContribution]=useState<number|null>(null);
 const requestSequence=useRef(0);
 const logoutInProgress=useRef(false);
 const [loggingOut,setLoggingOut]=useState(false),[logoutError,setLogoutError]=useState(false);
 const [columnSort,setColumnSort]=useState<{key:SortKey;direction:"asc"|"desc"}|null>(null);
 const activeRequest=useRef<AbortController|null>(null);
 const lastChecked=useRef<Record<Platform,number>>({business:0,wallet:0});
 const previousLatest=useRef<Record<Platform,string>>({business:fallbackPeriods.business.at(-1)!.end,wallet:fallbackPeriods.wallet.at(-1)!.end});
 const lifecycleNav = nav==="lifecycle" && canLifecycle && platform==="wallet";
 const securityNav = (nav === "security" || (nav === "accounts" && canManageAccounts));
 const securityTitle = nav === "accounts" ? (lang === "zh" ? "账号管理" : "Account management") : (lang === "zh" ? "个人安全" : "Personal security");
 useEffect(() => {
  const query = new URLSearchParams(window.location.search);
  if (query.get("lang") === "zh") setLang("zh");
  if (query.get("settings") === "security") {setSecurityVisited(old=>({...old,security:true}));setNav("security");}
  if (query.get("settings") === "accounts") {setSecurityVisited(old=>({...old,accounts:true}));setNav("accounts");}
 }, []);
 const mounted=useSyncExternalStore(()=>()=>{},()=>true,()=>false);
 useEffect(()=>{clearSiteCache();},[]);
 useEffect(()=>{
  const controller=new AbortController();
  performance.mark("upay:app-start");
  const accessHint=document.documentElement.dataset.dashboardAccess;
  (async()=>{
   if(accessHint) return JSON.parse(accessHint);
   return (await readJson("/api/permissions",controller.signal,6000)).value;
  })().then(result=>{
   const permissions=result as {platformAccess?:unknown;canExport?:boolean;canManageAccounts?:boolean;canApiClients?:boolean;canLifecycle?:boolean}|null;
   if(controller.signal.aborted)return;
   if(!isPlatformAccess(permissions?.platformAccess))throw new Error("Invalid platform access");
   const access=permissions.platformAccess;
   setPlatform(current=>includesPlatform(access,current)?current:"wallet");
   performance.mark("upay:permissions-ready");
   setPlatformAccess(access);
   setCanExport(permissions.canExport===true);
   setCanManageAccounts(permissions.canManageAccounts===true);
   setCanLifecycle(permissions.canLifecycle===true);
   setCanApiClients(permissions.canApiClients===true);
  }).catch(()=>{if(!controller.signal.aborted){setPermissionError(true);setSyncing(false)}});
  return()=>controller.abort();
 },[]);
 // Render the dated, explicitly labelled snapshot while a live read is pending.
 const syncData=useCallback(async(nextPlatform:Platform=platform,force=false,silent=false)=>{
  if(logoutInProgress.current||!platformAccess||!includesPlatform(platformAccess,nextPlatform))return;
  if(!force&&Date.now()-lastChecked.current[nextPlatform]<60000){setSyncing(false);return}
  activeRequest.current?.abort();
  const controller=new AbortController();activeRequest.current=controller;
  const requestId=++requestSequence.current;
  const apply=(nextPeriods:Period[])=>setPeriodSets(current=>{
   // The serialized server response is authoritative, including corrected dates.
   return {...current,[nextPlatform]:nextPeriods};
  });
  // Private business data is loaded only from the current authenticated session.
  if(!silent)setSyncing(true);
  const url=`/api/dashboard?platform=${nextPlatform}`;
  const accept=(payload:DashboardPayload|null)=>{
   const next=payload?.[nextPlatform];
   if(!next?.periods?.length)throw Error("Missing periods");
   if(requestId!==requestSequence.current||controller.signal.aborted)return;
   apply(next.periods);
   setScopeOwner(payload?.scope?.owner??null);
   setProfileSets(current=>({...current,[nextPlatform]:next.profiles??[]}));
   setSyncFailed(false);
   setSyncing(false);
   performance.clearMarks("upay:ready:"+nextPlatform);
   performance.mark("upay:ready:"+nextPlatform);
  };
  try {
   const snapshot=force?null:await readJson<DashboardPayload>(url+"&cacheOnly=1",controller.signal,12000);
   if(snapshot?.value)accept(snapshot.value);
   if(!snapshot?.value||snapshot.refresh){
    accept((await readJson<DashboardPayload>(url,controller.signal,20000)).value);
   }
   if(requestId===requestSequence.current)lastChecked.current[nextPlatform]=Date.now();
  }catch{if(requestId===requestSequence.current&&!controller.signal.aborted)setSyncFailed(true)}
  finally{if(activeRequest.current===controller)activeRequest.current=null;if(requestId===requestSequence.current)setSyncing(false)}
 },[platform,platformAccess]);
 useEffect(()=>{
  let disposed=false,inFlight=false;
  const update=async()=>{if(disposed||logoutInProgress.current||inFlight||activeRequest.current||document.visibilityState==="hidden")return;inFlight=true;await syncData(platform,false,true);inFlight=false};
  const initial=window.setTimeout(()=>void update(),0);
  const interval=window.setInterval(()=>{if(document.visibilityState!=="hidden")void update()},30000);
  window.addEventListener("online",update);document.addEventListener("visibilitychange",update);
  return()=>{disposed=true;requestSequence.current++;activeRequest.current?.abort();activeRequest.current=null;window.clearTimeout(initial);window.clearInterval(interval);window.removeEventListener("online",update);document.removeEventListener("visibilitychange",update)};
 },[syncData,platform]);
 useEffect(()=>{
  const checkBackNavigation=(event:PageTransitionEvent)=>{if(event.persisted)window.location.reload()};
  window.addEventListener("pageshow",checkBackNavigation);
  return()=>window.removeEventListener("pageshow",checkBackNavigation);
 },[]);
 // Keep the default MTD selection following newly synced latest dates.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{const today=reportingDate(platform),latest=defaultReportingPeriod(periodSets[platform],today),latestEnd=reportingEnd(latest,today),oldEnd=previousLatest.current[platform];if(mode==="mtd"&&end===oldEnd&&(latestEnd!==end||latest.id!==month)){setMonth(latest.id);setStart(latest.start);setEnd(latestEnd)}previousLatest.current[platform]=latestEnd},[periodSets,platform,mode,month,start,end]);
 const t=words[lang],periods=periodSets[platform],period=periods.find(p=>p.id===month)??periods.at(-1)!;
 const firstDate=periods.at(0)!.start,lastDate=reportingEnd(defaultReportingPeriod(periods,reportingDate(platform)),reportingDate(platform));
 const historyStart=defaultHistoryStart(firstDate,lastDate);
 const activityAsOf=end<lastDate?end:lastDate;
 const activity=useMemo(()=>agentActivity(periods.flatMap(p=>p.daily),activityAsOf),[periods,activityAsOf]);
 const activityLabels=lang==="zh"?{active:"活跃",attention:"需关注",inactive:"不活跃",observing:"数据观察期"}:{active:"Active",attention:"Needs attention",inactive:"Inactive",observing:"Observing"};
 const ready=periods!==fallbackPeriods[platform];
 const isWallet=platform==="wallet";
 const displayedOwner=(rawOwner:string,name="")=>publicOwner(isWallet?"wallet":"business",rawOwner,name);
 const cumulativeLabel=isWallet?(lang==="zh"?"累计消费":"Cumulative consumption"):(lang==="zh"?"累计总金额":"Cumulative total amount");
 const periodLabel=isWallet?(lang==="zh"?"周期消费":"Period consumption"):(lang==="zh"?"周期总金额":"Period total amount");
 const dailyLabel=isWallet?(lang==="zh"?"当日消费":"Daily consumption"):(lang==="zh"?"当日总金额":"Daily total amount");
 const averageDailyLabel=isWallet?(lang==="zh"?"日均消费":"Average daily consumption"):(lang==="zh"?"日均总金额":"Average daily total amount");
 const availableViews:View[]=isWallet?["BD","总体","代理商"]:["BD","总体","代理商","API"];
 const countDays=reportingDayCount;
 const reports=useMemo(()=>{const source=mode==="range"?periods.flatMap(p=>p.daily):period.daily;const from=mode==="range"?start:period.start;return source.filter(r=>r.date>=from&&r.date<=end)},[periods,period,start,end,mode]);
 const details=useMemo(()=>{if(mode==="mtd"&&end===period.end)return period.details;const map=new Map<string,Detail>();reports.forEach(r=>r.details.forEach(x=>{const k=`${x.owner}|${x.type}|${x.name}`,a=map.get(k)??{...x,recharge:0,rechargeAmount:undefined,consumption:0,cards:0,cardsVirtual:0,cardsPhysical:0,yesterday:0};a.recharge+=x.recharge;if(x.rechargeAmount!==undefined)a.rechargeAmount=(a.rechargeAmount??0)+x.rechargeAmount;a.consumption+=x.consumption;a.cards+=x.cards;a.cardsVirtual=(a.cardsVirtual??0)+virtualCards(x);a.cardsPhysical=(a.cardsPhysical??0)+physicalCards(x);map.set(k,a)}));const last=new Map((reports.at(-1)?.details??[]).map(x=>[`${x.owner}|${x.type}|${x.name}`,x.recharge]));return [...map].map(([k,x])=>({...x,yesterday:mode==="mtd"?last.get(k)??0:x.recharge/Math.max(reports.length,1)}))},[period,reports,mode,end]);
 const allOverall=useMemo(()=>{if(mode==="mtd"&&end===period.end)return period.overall;const from=mode==="range"?start:period.start;const grouped=new Map<string,Overall>();periods.forEach(p=>{const overlapStart=from>p.start?from:p.start,overlapEnd=end<p.end?end:p.end;if(overlapStart>overlapEnd)return;const coverage=periodTargetWeight(p.id,from,end,mode);p.overall.forEach(x=>{const key=x.name.toLowerCase(),current=grouped.get(key)??{name:x.name,target:0,recharge:0,cards:0,cardsVirtual:0,cardsPhysical:0,yesterday:0};current.target+=x.target*coverage;if(x.rechargeAmount!==undefined&&current.rechargeAmount===undefined)current.rechargeAmount=0;if(x.consumption!==undefined&&current.consumption===undefined)current.consumption=0;grouped.set(key,current)})});const fallback=[...grouped.values()].find(x=>x.name.toLowerCase()==="others");details.forEach(x=>{const current=grouped.get(x.owner.toLowerCase())??fallback;if(current){current.recharge+=x.recharge;if(x.rechargeAmount!==undefined)current.rechargeAmount=(current.rechargeAmount??0)+x.rechargeAmount;current.consumption=(current.consumption??0)+x.consumption;current.cards+=x.cards;current.cardsVirtual=(current.cardsVirtual??0)+virtualCards(x);current.cardsPhysical=(current.cardsPhysical??0)+physicalCards(x);current.yesterday+=x.yesterday}});return [...grouped.values()]},[periods,period,details,mode,start,end]);
 const displayedOverall=useMemo(()=>{if(!isWallet)return allOverall;const grouped=new Map<string,Overall>();allOverall.forEach(x=>{const name=displayedOwner(x.name),current=grouped.get(name)??{name,target:0,recharge:0,cards:0,cardsVirtual:0,cardsPhysical:0,yesterday:0};current.target+=x.target;current.recharge+=x.recharge;current.cards+=x.cards;current.cardsVirtual=(current.cardsVirtual??0)+virtualCards(x);current.cardsPhysical=(current.cardsPhysical??0)+physicalCards(x);current.yesterday+=x.yesterday;grouped.set(name,current)});return [...grouped.values()]},[allOverall,isWallet]);
 const bds=useMemo(()=>[...new Set([...displayedOverall.map(x=>x.name),...details.map(x=>displayedOwner(x.owner,x.name))])].sort(),[displayedOverall,details]);
 const overall=displayedOverall.filter(x=>owner==="全部BD"||x.name.toLowerCase()===owner.toLowerCase());
 const ownerMatches=(rawOwner:string,name="")=>owner==="全部BD"||displayedOwner(rawOwner,name).toLowerCase()===owner.toLowerCase();
 const sourceForView=(selectedView:View):RankingRow[]=>selectedView==="BD"?overall.map(x=>({...x,owner:x.name,type:"BD" as const})):(()=>{
  const existing=details.filter(x=>(selectedView==="总体"||x.type===selectedView)&&ownerMatches(x.owner,x.name));
  const known=new Set(existing.map(x=>entityIdentity(platform,x.name,x.owner,x.type)));
  const roster=profileSets[platform].filter(x=>(selectedView==="总体"||x.type===selectedView)&&ownerMatches(x.owner,x.name))
   .filter(x=>!known.has(entityIdentity(platform,x.name,x.owner,x.type)))
   .map(x=>({name:x.name,owner:x.owner,type:x.type,recharge:0,consumption:0,yesterday:0,cards:0,cardsVirtual:0,cardsPhysical:0}));
  // Display-only exception: treserve's shared-card consumption is shown as recharge.
  // Keep the source data and BD performance aggregation unchanged.
  const displayed=isWallet?existing:existing.map(x=>x.name.trim().toLowerCase()==="treserve"?{...x,rechargeAmount:x.consumption}:x);
 return [...displayed,...roster];
 })();
 const rawRechargeAmount=(row:RankingRow)=>!isWallet&&row.type!=="BD"&&row.name.trim().toLowerCase()==="treserve"
  ?details.find(x=>x.name.trim().toLowerCase()==="treserve"&&x.owner===row.owner&&x.type===row.type)?.rechargeAmount
  :row.rechargeAmount;
 const profileFor=(row:RankingRow)=>row.type==="BD"?undefined:findAgentProfile(profileSets[platform],{name:row.name,owner:row.owner,type:row.type});
 const sortValue=(row:RankingRow,key:SortKey):string|number=>{
  const rate="target" in row&&row.target?row.recharge/row.target:0;
  if(key==="name")return row.name;
  if(key==="cooperationStart")return profileFor(row)?.cooperationStart??"";
  if(key==="owner")return displayedOwner(row.owner,row.name);
  if(key==="target")return "target" in row?row.target:0;
  if(key==="completion")return rate;
  if(key==="status")return row.type==="BD"?rate:({active:3,attention:2,observing:1,inactive:0}[activity.get(activityKey({name:row.name,owner:row.owner,type:row.type}))?.status??"observing"]);
  return row[key]??0;
 };
 const rowsForView=(selectedView:View)=>sourceForView(selectedView).filter(x=>`${x.name} ${displayedOwner(x.owner,x.name)} ${x.type}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>{
  const selectedSort=selectedView===view?columnSort:null;
  const key=selectedSort?.key??"recharge",left=sortValue(a,key),right=sortValue(b,key);
  if(key==="cooperationStart")return compareCooperationStart(String(left),String(right),selectedSort?.direction??"desc");
  const result=typeof left==="string"&&typeof right==="string"?left.localeCompare(right):Number(left)-Number(right);
  return (selectedSort?.direction==="asc"?1:-1)*result;
 });
 const rows=rowsForView(view);
 const rankingTotals=rows.reduce((sum,row)=>({
 target:sum.target+("target" in row?row.target:0),
  recharge:sum.recharge+row.recharge,
  rechargeAmount:sum.rechargeAmount+(rawRechargeAmount(row)??0),
  rechargeKnown:sum.rechargeKnown||rawRechargeAmount(row)!==undefined,
  consumption:sum.consumption+(row.consumption??0),
  consumptionKnown:sum.consumptionKnown||row.consumption!==undefined,
  yesterday:sum.yesterday+row.yesterday,
  cardsVirtual:sum.cardsVirtual+virtualCards(row),
  cardsPhysical:sum.cardsPhysical+physicalCards(row),
 }),{target:0,recharge:0,rechargeAmount:0,rechargeKnown:false,consumption:0,consumptionKnown:false,yesterday:0,cardsVirtual:0,cardsPhysical:0});
 const target=overall.reduce((s,x)=>s+x.target,0),recharge=overall.reduce((s,x)=>s+x.recharge,0),cards=overall.reduce((s,x)=>s+x.cards,0),cardsVirtual=overall.reduce((s,x)=>s+virtualCards(x),0),cardsPhysical=overall.reduce((s,x)=>s+physicalCards(x),0),yesterday=overall.reduce((s,x)=>s+x.yesterday,0),elapsed=mode==="range"?countDays(start,end):countDays(period.start,end),totalDays=mode==="range"?countDays(start,end):new Date(+period.id.slice(0,4),+period.id.slice(5),0).getDate();
 const totals={target,recharge,cards,cardsVirtual,cardsPhysical,yesterday,rate:target?recharge/target:0,dailyNeed:Math.max(target-recharge,0)/Math.max(totalDays-elapsed,1),elapsed,totalDays};
 const daily=reports.map(r=>({date:r.date.slice(5).replace("-","/"),amount:r.details.filter(x=>ownerMatches(x.owner,x.name)).reduce((s,x)=>s+x.recharge,0)}));
 let running=0;
 const trend=[];
 for(const x of daily){
  running+=x.amount;
  trend.push({...x,actual:running,target:totals.target*(trend.length+1)/totals.totalDays});
 }
 const contribution=[...overall].sort((a,b)=>b.recharge-a.recharge).map(x=>({...x,share:totals.recharge?x.recharge/totals.recharge:0}));
 const selectedContributionData=selectedContribution==null?undefined:contribution[selectedContribution];
 const attention=[...overall].filter(x=>x.target&&x.recharge/x.target<.7).sort((a,b)=>a.recharge/a.target-b.recharge/b.target).slice(0,5);
 const monthLabel=mode==="range"?`${start} — ${end}`:(lang==="zh"?period.label:new Intl.DateTimeFormat("en-US",{year:"numeric",month:"long"}).format(new Date(`${period.id}-01T00:00:00`)));

 const logout=async(event:React.FormEvent)=>{
  event.preventDefault();if(logoutInProgress.current)return;
  logoutInProgress.current=true;setLoggingOut(true);setLogoutError(false);requestSequence.current++;activeRequest.current?.abort();activeRequest.current=null;
  try{const response=await fetch("/access/logout",{method:"POST",credentials:"same-origin",redirect:"manual",signal:AbortSignal.timeout(8000)});
   if(response.type!=="opaqueredirect"&&response.status!==303&&!response.ok)throw new Error("Logout failed");
   clearSiteCache();window.location.replace(`/access?lang=${lang}`);
  }catch{logoutInProgress.current=false;setLoggingOut(false);setLogoutError(true);}
 };
 const go=(id:string,v?:View)=>{setNav(id);if(id==="security"||id==="accounts"){setSecurityVisited(old=>({...old,[id]:true}));window.scrollTo(0,0);return;}if(v){setView(v);setColumnSort(null)}document.getElementById(id==="dashboard"?"top":id==="trends"?"trend":"ranking")?.scrollIntoView({behavior:"smooth"})};
 const switchMonth=(id:string)=>{if(id==="all"){setMonth("all");setMode("range");setStart(historyStart);setEnd(lastDate);setOwner("全部BD");return}const next=periods.find(p=>p.id===id)!;setMonth(id);setStart(next.start);setEnd(next.end);setOwner("全部BD")};
 const switchMode=(nextMode:"mtd"|"range")=>{if(nextMode==="range"){setMode("range");setMonth("all");setStart(historyStart);setEnd(lastDate);return}const latest=defaultReportingPeriod(periods,reportingDate(platform));setMode("mtd");setMonth(latest.id);setStart(latest.start);setEnd(reportingEnd(latest,reportingDate(platform)))};
 const resetFilters=()=>{const latest=defaultReportingPeriod(periods,reportingDate(platform));setMonth(latest.id);setMode("mtd");setStart(latest.start);setEnd(reportingEnd(latest,reportingDate(platform)));setOwner("全部BD");setColumnSort(null);setSearch("");setView("BD")};
 const switchPlatform=(nextPlatform:Platform)=>{if(nextPlatform===platform||!platformAccess||!includesPlatform(platformAccess,nextPlatform))return;const next=defaultReportingPeriod(periodSets[nextPlatform],reportingDate(nextPlatform));if(nav==="lifecycle"&&nextPlatform!=="wallet")setNav("dashboard");setSyncFailed(false);setSyncing(false);setPlatform(nextPlatform);setMonth(next.id);setMode("mtd");setStart(next.start);setEnd(reportingEnd(next,reportingDate(nextPlatform)));setOwner("全部BD");setColumnSort(null);setView("BD");setSearch("")};
 const state=(rate?:number)=>rate==null?[t.noTarget,"neutral"]:rate>=1?[t.above,"green"]:rate>=.7?[t.onTrack,"blue"]:rate>=.43?[t.watch,"amber"]:[t.behind,"red"];
 const SortTh=({label,sortKey}:{label:string;sortKey:SortKey})=>{const active=columnSort?.key===sortKey,ascending=active&&columnSort?.direction==="asc",Icon=active?(ascending?ArrowUp:ArrowDown):ArrowUpDown;return <th aria-sort={active?(ascending?"ascending":"descending"):"none"}><button type="button" className={`sort-header ${active?"active":""}`} onClick={()=>setColumnSort({key:sortKey,direction:active?(ascending?"desc":"asc"):(sortKey==="name"||sortKey==="owner"?"asc":"desc")})}><span>{label}</span><Icon size={12}/></button></th>};
 const activityState=(row:{name:string;owner:string;type?:string})=>{
  const value=activity.get(activityKey({name:row.name,owner:row.owner,type:row.type??view}));
  const status=value?.status??"observing";
  const evidence=lang==="zh"?`近30天 ${value?.days??0} 个活跃日 · 最后 ${value?.last??"无记录"}`:`${value?.days??0} active days / 30 · Last ${value?.last??"none"}`;
  const description=lang==="zh"?`截至 ${activityAsOf}，按每日正消费记录判断。近30天至少3天且近14天有消费为活跃；30天无消费为不活跃；其余需关注。数据不足30天时进入观察期。`:`As of ${activityAsOf}, based on positive daily consumption. Active: 3+ days in 30 and activity in the last 14 days. Inactive: no activity in 30 days. Otherwise needs attention; incomplete 30-day coverage is observing.`;
  return {label:activityLabels[status],tone:status==="active"?"green":status==="attention"?"amber":"neutral",evidence,description};
 };
 const exportExcel=()=>{
  if(!canExport)return;
  const rechargeHeader=mode==="mtd"?cumulativeLabel:periodLabel;
  const dailyHeader=mode==="mtd"?dailyLabel:averageDailyLabel;
  const sheets:WorkbookSheet[]=[{
   name:"Info",
   headers:[lang==="zh"?"项目":"Field",lang==="zh"?"内容":"Value"],
   rows:[
    [lang==="zh"?"平台":"Platform",isWallet?"UPay Wallet":"UP Business"],
    [lang==="zh"?"统计口径":"Basis",mode==="mtd"?t.mtd:t.range],
    [lang==="zh"?"开始日期":"Start date",mode==="mtd"?period.start:start],
    [lang==="zh"?"结束日期":"End date",end],
    [lang==="zh"?"BD 筛选":"BD filter",scopeOwner??(owner==="全部BD"?t.allBd:owner)],
    [lang==="zh"?"搜索筛选":"Search filter",search],
    [lang==="zh"?"说明":"Note",lang==="zh"?"各榜单按当前筛选导出；Overall 为代理商与 API 合并明细，BD 为按 BD 汇总。":"Sheets follow current filters. Overall combines agent and API rows; BD is grouped by BD."],
   ],
  }];
  availableViews.forEach(selectedView=>{
   const data=rowsForView(selectedView);
   const isBd=selectedView==="BD";
   const isCombined=selectedView==="总体";
   const headers=[t.rank,isBd?"BD":isCombined?(lang==="zh"?"代理商 / API":"Agent / API"):selectedView==="代理商"?t.agents:t.api,...(isCombined?[lang==="zh"?"类型":"Type"]:[]),t.owner,...(isBd?[t.target,rechargeHeader,t.completion,...(isWallet?[]:[t.recharge,t.consumption])]:isWallet?[rechargeHeader]:[rechargeHeader,t.recharge,t.consumption]),dailyHeader,t.virtualCards,t.physicalCards,lang==="zh"?"状态 / 活跃度":"Status / Activity",...(!isBd?[lang==="zh"?"合作开始时间":"Cooperation start"]:[])];
   const records=data.map((row,index)=>{
    const bdRate=row.type==="BD"&&row.target?row.recharge/row.target*100:null;
    return [index+1,row.name,...(isCombined?[row.type==="代理商"?t.agents:row.type]:[]),displayedOwner(row.owner,row.name),...(isBd?[row.type==="BD"?row.target:0,row.recharge,bdRate,...(isWallet?[]:[row.rechargeAmount??null,row.consumption??null])]:isWallet?[row.recharge]:[row.recharge,row.rechargeAmount??null,row.consumption??null]),row.yesterday,virtualCards(row),physicalCards(row),isBd?state(bdRate==null?undefined:bdRate/100)[0]:activityState(row).label,...(!isBd?[profileFor(row)?.cooperationStart?.slice(0,10)??""]:[])];
   });
   const sums=data.reduce((acc,row)=>({target:acc.target+(row.type==="BD"?row.target:0),recharge:acc.recharge+row.recharge,rechargeAmount:acc.rechargeAmount+(rawRechargeAmount(row)??0),rechargeKnown:acc.rechargeKnown||rawRechargeAmount(row)!==undefined,consumption:acc.consumption+(row.consumption??0),consumptionKnown:acc.consumptionKnown||row.consumption!==undefined,yesterday:acc.yesterday+row.yesterday,virtual:acc.virtual+virtualCards(row),physical:acc.physical+physicalCards(row)}),{target:0,recharge:0,rechargeAmount:0,rechargeKnown:false,consumption:0,consumptionKnown:false,yesterday:0,virtual:0,physical:0});
   const total=["",lang==="zh"?"汇总":"Total",...(isCombined?[""]:[]),"",...(isBd?[sums.target,sums.recharge,sums.target?sums.recharge/sums.target*100:null,...(isWallet?[]:[sums.rechargeKnown?sums.rechargeAmount:null,sums.consumptionKnown?sums.consumption:null])]:isWallet?[sums.recharge]:[sums.recharge,sums.rechargeKnown?sums.rechargeAmount:null,sums.consumption]),sums.yesterday,sums.virtual,sums.physical,"",...(!isBd?[""]:[])];
   sheets.push({name:isBd?"BD":isCombined?"Overall":selectedView==="代理商"?"Agents":"API",headers,rows:[total,...records]});
  });
  sheets.push({name:"Daily",headers:[lang==="zh"?"日期":"Date",dailyHeader],rows:reports.map(report=>[report.date,report.details.filter(row=>ownerMatches(row.owner,row.name)).reduce((sum,row)=>sum+row.recharge,0)])});
  const workbook=createWorkbook(sheets);
  const blob=new Blob([new Uint8Array(workbook)],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");link.href=url;link.download=`UPay-${isWallet?"UPW":"UPB"}-${mode==="mtd"?period.start:start}-${end}.xlsx`;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60000);
 };
 return <main className="dashboard-shell" id="top"><aside className="side-nav"><div className="brand"><Image src="/upay-logo.png" alt="UPay" width={31} height={31}/><strong>UPay</strong></div><p className="nav-caption">{lang==="zh"?"快速定位":"QUICK JUMP"}</p><nav><button className={`nav-link ${nav==="dashboard"?"active":""}`} onClick={()=>go("dashboard","BD")}><LayoutDashboard size={18}/>{t.dashboard}</button><button className={`nav-link ${nav==="entities"?"active":""}`} onClick={()=>go("entities","代理商")}><Waypoints size={18}/>{isWallet?(lang==="zh"?"代理商排名":"Agent ranking"):t.entities}</button>{isWallet&&canLifecycle&&<button className={`nav-link ${lifecycleNav?"active":""}`} title={lang==="zh"?"用户生命周期":"User lifecycle"} onClick={()=>{setNav("lifecycle");window.scrollTo(0,0)}}><Activity size={18}/>{lang==="zh"?"用户生命周期":"User lifecycle"}</button>}{canApiClients&&<button className={`nav-link ${nav==="clients"?"active":""}`} onClick={()=>{setClientsVisited(true);setNav("clients")}}><UsersRound size={18}/>{lang==="zh"?"API 客户更新":"API client update"}</button>}{<button className={`nav-link ${nav==="security"?"active":""}`} onClick={()=>go("security")}><ShieldCheck size={18}/>{lang==="zh"?"个人安全":"Personal security"}</button>}{canManageAccounts&&<button className={`nav-link ${nav==="accounts"?"active":""}`} onClick={()=>go("accounts")}><UsersRound size={18}/>{lang==="zh"?"账号管理":"Accounts"}</button>}</nav></aside>
 <div className="workspace"><div hidden={nav!=="clients"}>{canApiClients&&clientsVisited&&<ModuleBoundary lang={lang}><Suspense fallback={<p role="status">{lang==="zh"?"加载中…":"Loading…"}</p>}><ApiClientUpdate lang={lang} onLanguage={()=>setLang(lang==="en"?"zh":"en")}/></Suspense></ModuleBoundary>}</div><div style={{display:nav==="clients"?"none":"contents"}}><header className="topbar"><div className="title-block"><p className="eyebrow">UP OPERATIONS · {isWallet?"UPAY WALLET":"UP BUSINESS"}{isStaging&&<span className="staging-badge">{lang==="zh"?"测试环境":"STAGING"}</span>}</p><h1>{lifecycleNav?(lang==="zh"?"用户生命周期":"User lifecycle"):securityNav?securityTitle:<><em>{lang==="zh"?"趋势":"Trend"}</em> {lang==="zh"?"洞察":"Intelligence"}</>}</h1>{!securityNav&&!lifecycleNav&&<p className="subtitle">{t.sub}</p>}</div><div className="topbar-actions"><ThemeToggle lang={lang}/>{platformAccess&&<div className="platform-switch" aria-label={lang==="zh"?"平台切换":"Platform switch"}>{includesPlatform(platformAccess,"business")&&<button className={!isWallet?"selected":""} onClick={()=>switchPlatform("business")}>UP Business</button>}{includesPlatform(platformAccess,"wallet")&&<button className={isWallet?"selected":""} onClick={()=>switchPlatform("wallet")}>UPay Wallet</button>}</div>}<button className="language-button" aria-label={lang==="zh"?"切换为英文":"Switch to Chinese"} onClick={()=>setLang(lang==="zh"?"en":"zh")}>{t.language}</button>{!lifecycleNav&&ready&&syncing&&<span className="sync-status" role="status" aria-live="polite">{lang==="zh"?"正在核对最新数据…":"Checking latest data…"}</span>}{!lifecycleNav&&<button className="icon-button" aria-label={lang==="zh"?"刷新数据":"Refresh dashboard data"} title={syncFailed?(lang==="zh"?"最新数据暂未核对成功，点击重试；当前保留上次数据":"Latest check failed. Click to retry; previous data is retained."):(lang==="zh"?"重新读取所选平台数据":"Refresh selected platform data")} onClick={()=>{if(securityNav){const page=nav==="accounts"?"accounts":"security";setSecurityRefresh(old=>({...old,[page]:old[page]+1}));}else if(permissionError)window.location.reload();else void syncData(platform,true);}} disabled={!securityNav&&syncing}><RefreshCw size={17} className={syncing?"spin":""}/></button>}{!lifecycleNav&&ready&&canExport&&<DropdownMenu><DropdownMenuTrigger asChild><button className="export-button" type="button" aria-label={lang==="zh"?"选择导出格式":"Choose export format"}><Download size={17}/><span>{lang==="zh"?"导出":"Export"}</span><ChevronDown className="export-chevron" size={14}/></button></DropdownMenuTrigger><DropdownMenuContent align="end" className="export-menu"><DropdownMenuItem className="export-menu-item" onSelect={()=>window.setTimeout(()=>window.print(),0)}>{lang==="zh"?"导出 PDF":"Export PDF"}</DropdownMenuItem><DropdownMenuItem className="export-menu-item" onSelect={exportExcel}>{lang==="zh"?"导出 Excel":"Export Excel"}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>}<form method="post" action="/access/logout" onSubmit={logout}><button className="icon-button" type="submit" disabled={loggingOut} aria-label={lang==="zh"?"退出登录":"Sign out"} title={lang==="zh"?"退出登录":"Sign out"}>{loggingOut?<RefreshCw size={17} className="spin"/>:<LogOut size={17}/>}</button></form>{logoutError&&<span role="alert" className="sync-status">{lang==="zh"?"退出超时，请重试":"Sign-out failed. Please retry."}</span>}</div></header>
 <div hidden={nav!=="security"}>{securityVisited.security&&<ModuleBoundary lang={lang}><Suspense fallback={<p role="status">{lang==="zh"?"加载中…":"Loading…"}</p>}><SecurityPanel accounts={false} active={nav==="security"} refresh={securityRefresh.security} lang={lang} title={lang==="zh"?"个人安全":"Personal security"}/></Suspense></ModuleBoundary>}</div>
 <div hidden={nav!=="accounts"}>{canManageAccounts&&securityVisited.accounts&&<ModuleBoundary lang={lang}><Suspense fallback={<p role="status">{lang==="zh"?"加载中…":"Loading…"}</p>}><SecurityPanel accounts active={nav==="accounts"} refresh={securityRefresh.accounts} lang={lang} title={lang==="zh"?"账号管理":"Accounts"}/></Suspense></ModuleBoundary>}</div>
 {!securityNav&&permissionError&&<p role="alert">{lang==="zh"?"无法读取账号权限，请刷新。":"Unable to load account permissions. Please refresh."}</p>}
 {canLifecycle&&isWallet&&!lifecycleNav&&!securityNav&&<button className="crm-mobile" onClick={()=>setNav("lifecycle")}>{lang==="zh"?"用户生命周期":"User lifecycle"}</button>}
 {lifecycleNav&&<ModuleBoundary lang={lang}><Suspense fallback={<p role="status">{lang==="zh"?"加载中…":"Loading…"}</p>}><WalletLifecycle lang={lang} back={()=>go("dashboard","BD")}/></Suspense></ModuleBoundary>}
 {!lifecycleNav&&!securityNav&&!permissionError&&!ready&&<section className="dashboard-pending" role="status">
  <p>{syncFailed?(lang==="zh"?"看板加载失败，请重试。":"Dashboard unavailable. Please retry."):(lang==="zh"?"正在加载看板…":"Loading dashboard…")}</p>
  {syncFailed?<button onClick={()=>{setSyncFailed(false);void syncData(platform,true)}}>{lang==="zh"?"重试":"Retry"}</button>:<><div aria-hidden="true"><i/><i/><i/><i/></div><form action="/" method="get"><button type="submit">{lang==="zh"?"重新加载":"Reload page"}</button></form></>}
 </section>}
 {!securityNav&&!lifecycleNav&&ready&&syncFailed&&<p role="alert">{lang==="zh"?"刷新失败，保留上次数据，数据截至 ":"Refresh failed. Showing previous data through "}{lastDate}</p>}
 {lifecycleNav || securityNav || !platformAccess || !ready ? null : <>
 <section className="control-row">
  <div className="filter-controls">
   <label className="filter-field"><span>{t.month}</span><FilterSelect ariaLabel={t.month} value={month} onChange={switchMonth} options={[{value:"all",label:t.allPeriods},...periods.map(p=>({value:p.id,label:lang==="zh"?p.label:new Intl.DateTimeFormat("en-US",{year:"numeric",month:"long"}).format(new Date(`${p.id}-01T00:00:00`))}))]}/></label>
   <label className="filter-field"><span>{t.basis}</span><FilterSelect ariaLabel={t.basis} value={mode} onChange={value=>switchMode(value as "mtd"|"range")} options={[{value:"mtd",label:t.mtd},{value:"range",label:t.range}]}/></label>
   {mode==="range"&&<div className="date-range-fields"><label className="filter-field"><span>{t.start}</span><DashboardDatePicker value={start} min={firstDate} max={end} onChange={setStart} lang={lang}/></label><span className="date-divider">→</span><label className="filter-field"><span>{t.end}</span><DashboardDatePicker value={end} min={start} max={lastDate} onChange={setEnd} lang={lang}/></label></div>}
   {mode==="mtd"&&<label className="filter-field"><span>{t.asOf}</span><DashboardDatePicker value={end} min={firstDate} max={lastDate} onChange={nextDate=>{const nextPeriod=periods.find(p=>p.id===nextDate.slice(0,7));if(!nextPeriod)return;setMonth(nextPeriod.id);setStart(nextPeriod.start);setEnd(nextDate)}} lang={lang}/></label>}
   <label className="filter-field"><span>{t.bd}</span><FilterSelect ariaLabel={t.bd} value={owner} onChange={setOwner} options={scopeOwner?[{value:"全部BD",label:scopeOwner}]:[{value:"全部BD",label:t.allBd},...bds.map(x=>({value:x,label:x}))]}/></label>
  </div>
  <div className="filter-utilities"><div className="filter-actions"><button className="reset-button" onClick={resetFilters}><RotateCcw size={14}/>{t.reset}</button><div className="search-box"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={isWallet?(lang==="zh"?"搜索 BD 或代理商":"Search BD or agent"):t.search}/></div></div></div>
 </section>
 <section className="kpi-strip"><Kpi label={t.target} value={money(totals.target)} hint={mode==="range"?`${monthLabel} · ${t.dateHint}`:`${monthLabel} · ${t.targetHint}`} icon={<Activity size={19}/>}/><Kpi label={mode==="mtd"?cumulativeLabel:periodLabel} value={money(totals.recharge)} hint={`${t.asOf} ${end}`} icon={<BarChart3 size={19}/>}/><Kpi label={t.rate} value={`${(totals.rate*100).toFixed(1)}%`} hint={isWallet?`${t.asOf} ${end}`:`${t.virtualCards} ${number(totals.cardsVirtual)} · ${t.physicalCards} ${number(totals.cardsPhysical)}`} icon={<Activity size={19}/>} accent/><Kpi label={mode==="mtd"?t.dailyNeed:t.days} value={mode==="mtd"?money(totals.dailyNeed):String(reports.length)} hint={mode==="mtd"?`${totals.totalDays-totals.elapsed} ${lang==="zh"?"天后截止":"days remaining"}`:t.dateHint} icon={<Zap size={19}/>}/></section>
 <section className="analytics-grid" id="trend"><article className="chart-panel trend-chart"><header><div><p className="eyebrow">PERFORMANCE TREND</p><h2>{isWallet?(lang==="zh"?"累计消费趋势":"Cumulative consumption trend"):(lang==="zh"?"累计总金额趋势":"Cumulative total amount trend")}</h2></div><div className="legend"><span className="actual">{isWallet?(lang==="zh"?"实际累计消费":"Actual consumption"):(lang==="zh"?"实际累计总金额":"Actual total amount")}</span><span className="pace">{t.targetPace}</span></div></header><div className="chart-body">{mounted&&<ModuleBoundary lang={lang}><Suspense fallback={null}><Trend {...{trend}}/></Suspense></ModuleBoundary>}</div><footer><span>{t.target} <b>{money(totals.target)}</b></span><span>{t.gap} <b className={totals.target>totals.recharge?"negative":"positive"}>{money(Math.max(totals.target-totals.recharge,0))}</b></span></footer></article>
 <article className="chart-panel contribution"><header><div><p className="eyebrow">CONTRIBUTION</p><h2>{t.contribution}</h2></div></header><div className="contribution-body"><div className="donut-wrap">{mounted&&<ModuleBoundary lang={lang}><Suspense fallback={null}><Contribution {...{contribution,colors,selectedContribution,setSelectedContribution}}/></Suspense></ModuleBoundary>}<div><strong>{money(selectedContributionData?.recharge??totals.recharge)}</strong><span>{selectedContributionData?.name??(isWallet?(lang==="zh"?"总消费":"Total consumption"):(lang==="zh"?"总金额":"Total amount"))}</span></div></div><div className="contribution-list">{contribution.map((x,i)=><button type="button" className={selectedContribution===i?"active":""} key={x.name} onClick={()=>setSelectedContribution(selectedContribution===i?null:i)}><i style={{background:colors[i%colors.length]}}/><b title={x.name}>{x.name}</b><span>{(x.share*100).toFixed(1)}%</span><em>{money(x.recharge)}</em></button>)}</div></div></article>
 <article className="chart-panel daily-chart"><header><div><p className="eyebrow">DAILY VELOCITY</p><h2>{isWallet?(lang==="zh"?"每日消费金额":"Daily consumption"):(lang==="zh"?"每日总金额":"Daily total amount")}</h2></div><div className="daily-summary"><strong>{money(totals.yesterday)}</strong><span>{t.compared}</span></div></header><div className="chart-body">{mounted&&<ModuleBoundary lang={lang}><Suspense fallback={null}><Daily {...{daily}}/></Suspense></ModuleBoundary>}</div></article>
 <article className="attention-panel"><header><div><p className="eyebrow">ACTION QUEUE</p><h2>{t.attention}</h2></div><button onClick={()=>go("team","BD")}>{t.seeAll} →</button></header><div className="attention-list">{attention.length?attention.map((x,i)=><button key={x.name} onClick={()=>{setSearch(x.name);go("team","BD")}}><i className={i<2?"high":"medium"}>!</i><span><b>{x.name}</b><small>{lang==="zh"?`月度进度仅 ${(x.recharge/x.target*100).toFixed(1)}%`:`Monthly progress is ${(x.recharge/x.target*100).toFixed(1)}%`}</small></span><time>{end}</time></button>):<p className="empty-note">{t.none}</p>}</div></article></section>
 <section className="ranking-panel" id="ranking">
  <header><div><p className="eyebrow">LEADERBOARD</p><h2>{t.ranking}</h2></div><div className="view-tabs">{availableViews.map(x=><button key={x} className={view===x?"selected":""} onClick={()=>{setView(x);setColumnSort(null)}}>{x==="BD"?"BD":x==="总体"?t.overall:x==="代理商"?t.agents:t.api}</button>)}</div></header>
  <div className="table-wrap"><table><thead><tr>
   <th>{t.rank}</th><SortTh label={view==="BD"?"BD":view==="总体"?(lang==="zh"?"代理商 / API":"Agent / API"):view==="代理商"?t.agents:t.api} sortKey="name"/>
   {view==="总体"&&<th>{lang==="zh"?"类型":"Type"}</th>}<SortTh label={t.owner} sortKey="owner"/>
   {view==="BD"?<><SortTh label={t.target} sortKey="target"/><SortTh label={mode==="mtd"?cumulativeLabel:periodLabel} sortKey="recharge"/><SortTh label={t.completion} sortKey="completion"/>{!isWallet&&<><SortTh label={t.recharge} sortKey="rechargeAmount"/><SortTh label={t.consumption} sortKey="consumption"/></>}</>:isWallet?<SortTh label={mode==="mtd"?cumulativeLabel:periodLabel} sortKey="recharge"/>:<><SortTh label={mode==="mtd"?cumulativeLabel:periodLabel} sortKey="recharge"/><SortTh label={t.recharge} sortKey="rechargeAmount"/><SortTh label={t.consumption} sortKey="consumption"/></>}
   <SortTh label={mode==="mtd"?dailyLabel:averageDailyLabel} sortKey="yesterday"/><SortTh label={t.virtualCards} sortKey="cardsVirtual"/><SortTh label={t.physicalCards} sortKey="cardsPhysical"/><SortTh label={view==="BD"?t.status:lang==="zh"?"活跃度":"Activity"} sortKey="status"/>{view!=="BD"&&<SortTh label={lang==="zh"?"合作开始时间":"Cooperation start"} sortKey="cooperationStart"/>}
  </tr></thead><tbody><tr className="ranking-summary"><td></td><td className="summary-name">{lang==="zh"?"汇总":"Total"}</td>{view==="总体"&&<td></td>}<td></td>
   {view==="BD"?<><td>{money(rankingTotals.target)}</td><td className="money">{money(rankingTotals.recharge)}</td><td>{rankingTotals.target?`${(rankingTotals.recharge/rankingTotals.target*100).toFixed(1)}%`:"—"}</td>{!isWallet&&<><td>{rankingTotals.rechargeKnown?money(rankingTotals.rechargeAmount):"—"}</td><td>{rankingTotals.consumptionKnown?money(rankingTotals.consumption):"—"}</td></>}</>:isWallet?<td className="money">{money(rankingTotals.recharge)}</td>:<><td className="money">{money(rankingTotals.recharge)}</td><td>{rankingTotals.rechargeKnown?money(rankingTotals.rechargeAmount):"—"}</td><td>{money(rankingTotals.consumption)}</td></>}
   <td>{money(rankingTotals.yesterday)}</td><td>{number(rankingTotals.cardsVirtual)}</td><td>{number(rankingTotals.cardsPhysical)}</td><td></td>{view!=="BD"&&<td></td>}
  </tr>{rows.map((row,i)=>{const rate=row.type==="BD"&&row.target?row.recharge/row.target:undefined,[label,tone]=state(rate),entityStatus=activityState(row);return <tr key={`${row.type}-${row.name}-${row.owner}`}><td><span className={`rank ${i<3?"top":""}`}>{i+1}</span></td><td className="name-cell"><i>{row.name[0]?.toUpperCase()}</i>{row.type==="BD"?<b>{row.name}</b>:<AgentProfileButton name={row.name} owner={displayedOwner(row.owner,row.name)} category={row.type} profile={profileFor(row)} lang={lang}/>}</td>{view==="总体"&&<td>{row.type==="代理商"?t.agents:row.type}</td>}<td>{displayedOwner(row.owner,row.name)}</td>
   {row.type==="BD"?<><td>{money(row.target)}</td><td className="money">{money(row.recharge)}</td><td><div className="rate-cell"><b>{rate==null?"—":`${(rate*100).toFixed(1)}%`}</b><span><i style={{width:`${Math.min((rate??0)*100,100)}%`}}/></span></div></td>{!isWallet&&<><td>{optionalMoney(row.rechargeAmount)}</td><td>{optionalMoney(row.consumption)}</td></>}</>:isWallet?<td className="money">{money(row.recharge)}</td>:<><td className="money">{money(row.recharge)}</td><td>{optionalMoney(row.rechargeAmount)}</td><td>{money(row.consumption)}</td></>}
   <td>{money(row.yesterday)}</td><td>{number(virtualCards(row))}</td><td>{number(physicalCards(row))}</td><td>{row.type==="BD"?<span className={`status ${tone}`}>{label}</span>:<div title={entityStatus.description}><span className={`status ${entityStatus.tone}`}>{entityStatus.label}</span><small className="activity-evidence">{entityStatus.evidence}</small></div>}</td>{view!=="BD"&&<td className="cooperation-date">{profileFor(row)?.cooperationStart?.slice(0,10)??""}</td>}
  </tr>})}</tbody></table></div>
 </section><p className="data-note">{lang==="zh"?"运营数据仅供业务参考，具体数据以财务数据为准":"Operational data is for business reference only; please refer to Finance records for official figures."}</p></>}</div></div></main>
}
