import { describe, expect, it } from "vitest";
import { aggregateByDate, aggregateByService, cleanUsage, detectWorsening, filterUsage, isValidDate, type UsageRow } from "./usage";
import data from "../../data/service-usage.json";

describe("usage cleaning",()=>{
  const result=cleanUsage(data as UsageRow[]);
  it("drops one exact duplicate and quarantines the conflicting casing variant",()=>{expect(result.quality.sourceRows).toBe(241);expect(result.quality.cleanedRows).toBe(239);expect(result.quality.duplicateRowsDropped).toBe(1);expect(result.quality.quarantinedRows).toBe(1);expect(result.rows.some(r=>r.service==="Payments-API")).toBe(false);});
  it("preserves both missing p95 values and excludes negative cost from totals",()=>{expect(result.quality.nullP95Rows).toBe(2);expect(result.quality.invalidCosts).toBe(1);expect(result.rows.filter(r=>r.p95_ms===null)).toHaveLength(2);const search=aggregateByService(result.rows).find(x=>x.service==="search")!;expect(search.cost_usd).toBeCloseTo(result.rows.filter(r=>r.service==="search"&&r.cost_valid).reduce((a,r)=>a+r.cost_usd,0));});
  it("flags the search IQR error and latency outliers and keeps them",()=>{expect(result.quality.outliers.filter(x=>x.service==="search"&&x.metric==="errors")).toHaveLength(5);expect(result.quality.outliers.filter(x=>x.service==="search"&&x.metric==="p95_ms")).toHaveLength(4);expect(result.rows.some(r=>r.date==="2026-10-30"&&r.service==="search")).toBe(true);});
  it("reports complete calendar dates and the missing web-gateway day",()=>{expect(result.quality.missingDates).toEqual([]);expect(result.quality.missingServiceDates).toEqual([{date:"2026-10-19",service:"web-gateway"}]);});
  it("aggregates and filters deterministically",()=>{const picked=filterUsage(result.rows,{service:"search",from:"2026-10-30",to:"2026-10-30",q:"southeast"});expect(picked).toHaveLength(1);expect(picked[0].errors).toBe(9911);expect(aggregateByDate(picked)[0].requests).toBe(picked[0].requests);});
  it("validates real calendar dates",()=>{expect(isValidDate("2026-10-30")).toBe(true);expect(isValidDate("2026-02-30")).toBe(false);expect(isValidDate("10/30/2026")).toBe(false);});
  it("flags seven-day worsening only when both windows are complete",()=>{expect(detectWorsening(result.rows).some(a=>a.service==="search")).toBe(true);const withGap=result.rows.filter(r=>!(r.date==="2026-10-27"&&r.service==="search"));expect(detectWorsening(withGap).some(a=>a.service==="search")).toBe(false);});
});
