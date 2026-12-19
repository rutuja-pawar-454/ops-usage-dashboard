# Ops Usage Monitor

A small Next.js operations dashboard backed by the checked-in JSON snapshot. No database or extra UI libraries are required.

## Run locally

```bash
npm install && npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Run the unit suite with `npx vitest run src/lib/usage.test.ts`.

## Source data anomalies

| Finding | Count | Handling |
|---|---:|---|
| Source rows | 241 | JSON array with seven consistent fields |
| Exact duplicate | 1 extra row | Drop exact repeat |
| `Payments-API` variant | 1 | Quarantine due to conflicting same-day identity/metrics |
| Cleaned rows | 239 | After duplicate and quarantine |
| Null `p95_ms` | 2 | Preserve as missing, never coerce to zero |
| Negative `cost_usd` | 1 | Flag row and exclude that value from cost totals |
| IQR outlier metrics | 10 | Flag and retain (5 search error counts, 4 search p95 values, 1 negative cost) |
| Missing calendar dates | 0 | All dates from 2026-10-01 through 2026-10-30 occur |
| Missing service-date records | 1 | `web-gateway`, 2026-10-19 |
| Stringified numbers, invalid dates, negative requests/errors/latency, errors greater than requests | 0 | None found |

The worsening alert compares the most recent seven complete daily error-rate observations to the preceding seven calendar days per service. It skips any comparison with a missing day. Outlier rows remain visible so the operational trend is not hidden.

## Future improvement

Add source-file schema validation at ingestion time so malformed records are rejected or quarantined before they reach the dashboard.
