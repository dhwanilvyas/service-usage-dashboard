# Service usage dashboard

A 30-day operations dashboard for eight services. It serves a small JSON API and a React dashboard from one Next.js application.

**Live dashboard:** [service-usage-dashboard-psi.vercel.app](https://service-usage-dashboard-psi.vercel.app)

## Run locally

Requires Node.js 20.9 or newer and npm.

```sh
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The API is available at `/api/usage`.

## API

`GET /api/usage` returns normalized daily service records, the available service names, source date range, and data quality counts. It accepts optional filters:

| Query | Example | Meaning |
| --- | --- | --- |
| `service` | `service=payments-api` | Select one service |
| `from` | `from=2026-10-05` | Include dates on or after this day |
| `to` | `to=2026-10-20` | Include dates on or before this day |
| `q` | `q=ap-south-1` | Search service, date, or region |

The API returns all 239 normalized daily records without pagination. That is a small response for this 30-day, eight-service dataset, and the dashboard needs the complete selected range for its summary metrics, trend line, and service ranking. If the dataset grows substantially, I would move those calculations into server-side summaries and paginate the detailed breakdown.

## Data handling

The source file is kept unchanged at `data/service-usage.json`; the cleanup happens at API load time in `src/lib/usage-data.mjs`. Source row numbers below count JSON records from 1, not file lines.

| Source data | Handling |
| --- | --- |
| Row 91 duplicates row 90 exactly: 2026-10-12 `payments-api`, 92,895 requests, 280 errors, p95 167 ms, $92.04 | Drop the duplicate row. |
| Row 152 spells the service `Payments-API`; row 147 is the same service and day with lowercase spelling | Normalize the name, then combine the two rows for 2026-10-19: 683,433 requests, 1,182 errors, $244.01, and the highest reported p95 of 183 ms. |
| Row 38 (`media-resize`, 2026-10-05) and row 114 (`auth-api`, 2026-10-15) have `p95_ms: null` | Keep p95 missing; do not invent a latency value. |
| Row 67 (`search`, 2026-10-09) has `cost_usd: -130.28` | Keep it as a credit and include it in net spend. |
| `web-gateway` has no row for 2026-10-19 | Leave the service-day absent; do not add a zero-usage row. |

The normalizer also trims and lowercases service names and removes exact duplicates before grouping by service and date. For a grouped day, requests, errors, and costs are summed; p95 uses the highest available report because percentiles are not additive.

For the supplied file, this produces 239 daily service records from 241 source rows, covering eight normalized services. It removes one exact duplicate, normalizes one service name, retains two missing p95 values, and keeps one negative cost row.

One service-day is absent in the 30-day window. It stays absent; the dashboard does not impute a zero-usage record.

The service trend callout compares the latest seven calendar days in the selected range with the preceding seven days. It ranks services by increase in error-rate percentage points and appears when any service's rate rose.

## Checks

```sh
npm test
npm run lint
npm run build
```

The data tests cover exact duplicate removal, service-name normalization, aggregation, missing latency, negative credits, filters, summary calculations, and worsening-service detection.

## Deploy to Vercel

Import the Git repository into Vercel with the project root at the repository root. No environment variables or writable filesystem are required; the JSON dataset is bundled with the app.

## One thing I would change

For production latency analysis, I would retain request-level latency samples or histogram buckets and calculate percentiles from those. Taking the highest reported daily p95 is a conservative display rule, not a statistically correct way to combine percentiles.
