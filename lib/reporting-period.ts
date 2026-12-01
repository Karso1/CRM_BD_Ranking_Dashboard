/** Use each platform's reporting timezone for date cutoffs. */
export function reportingDate(platform:'business'|'wallet',now=new Date()):string {
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:platform==='wallet'?'Asia/Shanghai':'UTC',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const field=(type:string)=>parts.find(p=>p.type===type)!.value;
 return `${field('year')}-${field('month')}-${field('day')}`;
}
type ReportingPeriod = {start:string;end:string;daily?:{date:string}[]};

/** Monthly targets can appear before a month has any published daily data. */
export function defaultReportingPeriod<T extends ReportingPeriod & {id:string}>(periods:T[],today:string):T {
 if(!periods.length)throw new Error('No reporting periods');
 const month=today.slice(0,7);
 const eligible=periods.filter(p=>p.id<=month).sort((a,b)=>b.id.localeCompare(a.id));
 return eligible.find(p=>latestDailyDate(p,today)!==undefined)??eligible[0]??periods[0];
}
function latestDailyDate(period:ReportingPeriod,today:string):string|undefined {
 let latest:string|undefined;
 for(const {date} of period.daily??[]){
  if(date>=period.start&&date<=today&&(latest===undefined||date>latest))latest=date;
 }
 return latest;
}
export function reportingEnd(period:ReportingPeriod,today:string):string {
 return latestDailyDate(period,today)??(period.end<today?period.end:today);
}

/** Date-only reports count calendar days, independent of the viewer's DST zone. */
export function reportingDayCount(from:string,to:string):number {
 return Math.max(0,Math.floor((Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000)+1);
}

/** MTD compares actuals with the full monthly goal; ranges prorate by calendar days. */
export function periodTargetWeight(month:string,from:string,to:string,mode:'mtd'|'range'):number {
 const [year,number]=month.split('-').map(Number);
 const first=`${month}-01`,days=new Date(Date.UTC(year,number,0)).getUTCDate();
 const last=`${month}-${String(days).padStart(2,'0')}`;
 const start=from>first?from:first,end=to<last?to:last;
 if(start>end)return 0;
 return mode==='mtd'?1:((Date.parse(`${end}T00:00:00Z`)-Date.parse(`${start}T00:00:00Z`))/86400000+1)/days;
}

/** All-history opens at the supported reporting baseline; old dates stay selectable. */
export function defaultHistoryStart(first:string,last:string):string {
 const baseline='2026-01-01';
 return first<baseline&&last>=baseline?baseline:first;
}
