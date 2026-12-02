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

## Data handling

The source file is kept unchanged at `packages/usage-data/data/service-usage.json`. The data package applies a repeatable normalization step when the API loads it:

- Service names are trimmed and lowercased, so `Payments-API` maps to `payments-api`.
- Exact duplicate rows are removed.
- Rows for the same service and date are combined: requests, errors, and costs are summed. This combines capitalization variants into one daily service record.
- p95 values are not additive. For a combined day, the dashboard shows the highest available reported p95 as a conservative signal. Missing p95 values remain missing.
- Negative cost is retained as a credit and included in net spend.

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

Import the Git repository into Vercel and set the project root directory to `apps/dashboard`. The app uses the workspace package in `packages/usage-data`; make sure the deployment includes source files outside the app root if Vercel asks. No environment variables or writable filesystem are required; the JSON dataset is bundled with the app.

## One thing I would change

For production latency analysis, I would retain request-level latency samples or histogram buckets and calculate percentiles from those. Taking the highest reported daily p95 is a conservative display rule, not a statistically correct way to combine percentiles.
