import test from "node:test";
import assert from "node:assert/strict";
import {
  DATA_QUALITY,
  SERVICES,
  USAGE_ROWS,
  calculateOverview,
  filterUsageRows,
  findWorseningService,
  normalizeUsageRows,
} from "../src/lib/usage-data.mjs";

const sampleRow = (overrides = {}) => ({
  date: "2026-10-01",
  service: "payments-api",
  region: "ap-south-1",
  requests: 100,
  errors: 2,
  p95_ms: 120,
  cost_usd: 1.25,
  ...overrides,
});

test("normalizes service casing, deduplicates exact rows, and aggregates daily totals", () => {
  const duplicate = sampleRow();
  const rows = [
    duplicate,
    { ...duplicate },
    sampleRow({ service: "Payments-API", requests: 25, errors: 3, p95_ms: 90, cost_usd: 0.4 }),
  ];

  const result = normalizeUsageRows(rows);
  assert.equal(result.quality.exactDuplicatesRemoved, 1);
  assert.equal(result.quality.serviceNamesNormalized, 1);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].service, "payments-api");
  assert.equal(result.rows[0].requests, 125);
  assert.equal(result.rows[0].errors, 5);
  assert.equal(result.rows[0].cost_usd, 1.65);
  assert.equal(result.rows[0].p95_ms, 120);
  assert.equal(result.rows[0].sourceRows, 2);
});

test("keeps missing latency and negative cost values intact", () => {
  const result = normalizeUsageRows([
    sampleRow({ p95_ms: null, cost_usd: -12.34 }),
  ]);
  assert.equal(result.rows[0].p95_ms, null);
  assert.equal(result.rows[0].cost_usd, -12.34);
  assert.equal(result.quality.missingP95Rows, 1);
  assert.equal(result.quality.negativeCostRows, 1);
});

test("the supplied data normalizes to eight services and documents its rough edges", () => {
  assert.equal(DATA_QUALITY.sourceRows, 241);
  assert.equal(DATA_QUALITY.exactDuplicatesRemoved, 1);
  assert.equal(DATA_QUALITY.serviceNamesNormalized, 1);
  assert.equal(DATA_QUALITY.missingP95Rows, 2);
  assert.equal(DATA_QUALITY.negativeCostRows, 1);
  assert.equal(USAGE_ROWS.length, 239);
  assert.equal(SERVICES.length, 8);
  assert.equal(DATA_QUALITY.missingServiceDays, 1);
});

test("filters rows by service, date range, and search text", () => {
  const rows = normalizeUsageRows([
    sampleRow(),
    sampleRow({ date: "2026-10-02", service: "search", region: "us-east-1" }),
  ]).rows;
  assert.equal(filterUsageRows(rows, { service: "PAYMENTS-API" }).length, 1);
  assert.equal(filterUsageRows(rows, { from: "2026-10-02", to: "2026-10-02" }).length, 1);
  assert.equal(filterUsageRows(rows, { query: "east" }).length, 1);
});

test("calculates error rates from summed errors and requests", () => {
  const rows = normalizeUsageRows([
    sampleRow({ requests: 100, errors: 2 }),
    sampleRow({ date: "2026-10-02", requests: 300, errors: 3 }),
  ]).rows;
  assert.equal(calculateOverview(rows).errorRate, 5 / 400);
});

test("highlights the service with a rising recent error rate", () => {
  const rows = [];
  for (let day = 1; day <= 14; day += 1) {
    const date = `2026-10-${String(day).padStart(2, "0")}`;
    rows.push({
      ...sampleRow({ date, service: "steady", requests: 1000, errors: 10 }),
      sourceRows: 1,
      regions: ["ap-south-1"],
    });
    rows.push({
      ...sampleRow({ date, service: "rising", requests: 1000, errors: day <= 7 ? 10 : 30 }),
      sourceRows: 1,
      regions: ["ap-south-1"],
    });
  }
  const insight = findWorseningService(rows);
  assert.equal(insight.service, "rising");
  assert.ok(Math.abs(insight.changePoints - 2) < 1e-12);
});
