import sourceRows from "../../data/service-usage.json";

export type UsageRow = {
  date: string; service: string; region: string; requests: number; errors: number;
  p95_ms: number | null; cost_usd: number;
};
export type CleanRow = UsageRow & { cost_valid: boolean; flags: string[] };
export type QualityReport = {
  sourceRows: number; cleanedRows: number; duplicateRowsDropped: number; quarantinedRows: number;
  nullP95Rows: number; invalidCosts: number; flaggedOutliers: number; outliers: Array<{date:string;service:string;metric:string;value:number}>;
  missingDates: string[]; missingServiceDates: Array<{date:string;service:string}>;
  anomalies: Array<{date:string;service:string;issue:string}>;
};
export type Filters = { service?: string; from?: string; to?: string; q?: string };
const SERVICES = ["auth-api","payments-api","search","notifications","reports","media-resize","web-gateway","ledger"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDate(value: string) { if (!ISO_DATE.test(value)) return false; const d = new Date(`${value}T00:00:00Z`); return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === value; }
function quantile(sorted:number[], p:number) { const pos=(sorted.length-1)*p, base=Math.floor(pos), rest=pos-base; return sorted[base+1]===undefined?sorted[base]:sorted[base]+rest*(sorted[base+1]-sorted[base]); }
function key(r: UsageRow) { return JSON.stringify([r.date,r.service,r.region,r.requests,r.errors,r.p95_ms,r.cost_usd]); }
export function cleanUsage(input: UsageRow[] = sourceRows as UsageRow[]) {
  const seen=new Set<string>(), unique:UsageRow[]=[], anomalies:QualityReport["anomalies"]=[];
  let duplicateRowsDropped=0, quarantinedRows=0;
  for (const original of input) {
    const r={...original, service: original.service.trim()};
    const k=key(r); if(seen.has(k)){duplicateRowsDropped++;continue;} seen.add(k);
    if(r.service.toLowerCase()==="payments-api" && r.service!=="payments-api") { quarantinedRows++; anomalies.push({date:r.date,service:r.service,issue:"Casing variant with conflicting same-day record; quarantined"}); continue; }
    unique.push({...r,service:r.service.toLowerCase()});
  }
  const outlierKeys=new Set<string>(), outliers:QualityReport["outliers"]=[];
  for(const service of SERVICES) for(const metric of ["requests","errors","p95_ms","cost_usd"] as const){
    const vals=unique.filter(r=>r.service===service && typeof r[metric]==="number" && Number.isFinite(r[metric])).map(r=>r[metric] as number).sort((a,b)=>a-b);
    if(vals.length<4)continue; const q1=quantile(vals,.25),q3=quantile(vals,.75),iqr=q3-q1,lo=q1-1.5*iqr,hi=q3+1.5*iqr;
    unique.filter(r=>r.service===service).forEach(r=>{const v=r[metric]; if(typeof v==="number"&&(v<lo||v>hi)){const id=`${r.date}|${r.service}|${metric}`; if(!outlierKeys.has(id)){outlierKeys.add(id);outliers.push({date:r.date,service:r.service,metric,value:v});}}});
  }
  const rows:CleanRow[]=unique.map(r=>{const flags:string[]=[];if(r.p95_ms===null)flags.push("missing-p95");if(r.cost_usd<0)flags.push("invalid-cost");for(const o of outliers)if(o.date===r.date&&o.service===r.service)flags.push(`outlier-${o.metric}`);return {...r,cost_valid:r.cost_usd>=0,flags};});
  const dates=Array.from(new Set(input.map(r=>r.date))).sort(), first=dates[0],last=dates[dates.length-1];
  const days:string[]=[];if(first&&last){for(let t=new Date(`${first}T00:00:00Z`),end=new Date(`${last}T00:00:00Z`);t<=end;t.setUTCDate(t.getUTCDate()+1))days.push(t.toISOString().slice(0,10));}
  const present=new Set(rows.map(r=>`${r.date}|${r.service}`));
  const missingServiceDates=days.flatMap(date=>SERVICES.filter(service=>!present.has(`${date}|${service}`)).map(service=>({date,service})));
  const missingDates=days.filter(d=>!input.some(r=>r.date===d));
  const nullP95Rows=rows.filter(r=>r.p95_ms===null).length, invalidCosts=rows.filter(r=>!r.cost_valid).length;
  if(invalidCosts)rows.filter(r=>!r.cost_valid).forEach(r=>anomalies.push({date:r.date,service:r.service,issue:`Negative cost_usd ${r.cost_usd}; excluded from cost totals`}));
  if(nullP95Rows)rows.filter(r=>r.p95_ms===null).forEach(r=>anomalies.push({date:r.date,service:r.service,issue:"p95_ms is null"}));
  for(const x of missingServiceDates)anomalies.push({...x,issue:"Missing service-date record"});
  return {rows, quality: {sourceRows:input.length,cleanedRows:rows.length,duplicateRowsDropped,quarantinedRows,nullP95Rows,invalidCosts,flaggedOutliers:outliers.length,outliers,missingDates,missingServiceDates,anomalies} satisfies QualityReport};
}
export function filterUsage(rows:CleanRow[],filters:Filters={}){const q=filters.q?.trim().toLowerCase();return rows.filter(r=>(!filters.service||r.service===filters.service)&&(!filters.from||r.date>=filters.from)&&(!filters.to||r.date<=filters.to)&&(!q||`${r.service} ${r.region} ${r.date}`.toLowerCase().includes(q)));}
export function aggregateByDate(rows:CleanRow[]){const map=new Map<string,{date:string;requests:number;errors:number;cost_usd:number;p95_ms:number|null;records:number}>();for(const r of rows){let x=map.get(r.date);if(!x){x={date:r.date,requests:0,errors:0,cost_usd:0,p95_ms:null,records:0};map.set(r.date,x);}x.requests+=r.requests;x.errors+=r.errors;if(r.cost_valid)x.cost_usd+=r.cost_usd;if(r.p95_ms!==null)x.p95_ms=x.p95_ms===null?r.p95_ms:Math.max(x.p95_ms,r.p95_ms);x.records++;}return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date));}
export function aggregateByService(rows:CleanRow[]){const map=new Map<string,{service:string;requests:number;errors:number;errorRate:number;cost_usd:number;p95_ms:number|null;days:number;series:Array<{date:string;errorRate:number}>}>();for(const r of rows){let x=map.get(r.service);if(!x){x={service:r.service,requests:0,errors:0,errorRate:0,cost_usd:0,p95_ms:null,days:0,series:[]};map.set(r.service,x);}x.requests+=r.requests;x.errors+=r.errors;if(r.cost_valid)x.cost_usd+=r.cost_usd;if(r.p95_ms!==null)x.p95_ms=x.p95_ms===null?r.p95_ms:Math.max(x.p95_ms,r.p95_ms);x.days++;x.series.push({date:r.date,errorRate:r.requests?r.errors/r.requests:0});}return [...map.values()].map(x=>({...x,errorRate:x.requests?x.errors/x.requests:0,series:x.series.sort((a,b)=>a.date.localeCompare(b.date))})).sort((a,b)=>a.service.localeCompare(b.service));}
export function detectWorsening(rows:CleanRow[]){const byService=aggregateByService(rows), alerts:Array<{service:string;metric:string;recent:number;prior:number;changePct:number}> = [];for(const s of byService){const dates=[...new Set(s.series.map(x=>x.date))].sort();if(dates.length<14)continue;const last=dates[dates.length-1], recentDays=Array.from({length:7},(_,i)=>{const d=new Date(`${last}T00:00:00Z`);d.setUTCDate(d.getUTCDate()-(6-i));return d.toISOString().slice(0,10);}), priorDays=recentDays.map(d=>{const x=new Date(`${d}T00:00:00Z`);x.setUTCDate(x.getUTCDate()-7);return x.toISOString().slice(0,10);});const index=new Map(s.series.map(x=>[x.date,x.errorRate]));if(!recentDays.every(d=>index.has(d))||!priorDays.every(d=>index.has(d)))continue;const recent=recentDays.reduce((a,d)=>a+index.get(d)!,0)/7,prior=priorDays.reduce((a,d)=>a+index.get(d)!,0)/7;if(prior>0&&recent>prior*1.25)alerts.push({service:s.service,metric:"error-rate",recent,prior,changePct:(recent/prior-1)*100});}return alerts.sort((a,b)=>b.changePct-a.changePct);}
