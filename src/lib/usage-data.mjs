import rawRows from "../../data/service-usage.json" with { type: "json" };

const canonicalService = (value) => String(value ?? "").trim().toLowerCase();
const normalizeSearchText = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const roundCents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const stableRowKey = (row) => JSON.stringify(
  Object.keys(row).sort().map((key) => [key, row[key]]),
);

export function normalizeUsageRows(inputRows) {
  const seen = new Set();
  const grouped = new Map();
  let exactDuplicatesRemoved = 0;
  let serviceNamesNormalized = 0;
  let missingP95Rows = 0;
  let negativeCostRows = 0;

  for (const input of inputRows) {
    if (!input || typeof input !== "object") continue;
    const sourceKey = stableRowKey(input);
    if (seen.has(sourceKey)) {
      exactDuplicatesRemoved += 1;
      continue;
    }
    seen.add(sourceKey);

    const service = canonicalService(input.service);
    if (service !== String(input.service ?? "").trim()) serviceNamesNormalized += 1;
    if (input.p95_ms === null || input.p95_ms === undefined) missingP95Rows += 1;
    if (Number(input.cost_usd) < 0) negativeCostRows += 1;

    const key = `${input.date}\u0000${service}`;
    const current = grouped.get(key) ?? {
      date: input.date,
      service,
      requests: 0,
      errors: 0,
      p95_ms: null,
      costCents: 0,
      regions: new Set(),
      sourceRows: 0,
    };

    current.requests += Number(input.requests) || 0;
    current.errors += Number(input.errors) || 0;
    current.costCents += Math.round((Number(input.cost_usd) || 0) * 100);
    if (input.p95_ms !== null && input.p95_ms !== undefined && Number.isFinite(Number(input.p95_ms))) {
      current.p95_ms = current.p95_ms === null
        ? Number(input.p95_ms)
        : Math.max(current.p95_ms, Number(input.p95_ms));
    }
    if (input.region) current.regions.add(String(input.region));
    current.sourceRows += 1;
    grouped.set(key, current);
  }

  const rows = [...grouped.values()]
    .map(({ costCents, regions, ...row }) => ({
      ...row,
      cost_usd: roundCents(costCents / 100),
      regions: [...regions].sort(),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const observedDates = new Set(rows.map((row) => row.date));
  const observedServices = new Set(rows.map((row) => row.service));

  return {
    rows,
    quality: {
      sourceRows: inputRows.length,
      exactDuplicatesRemoved,
      serviceNamesNormalized,
      missingP95Rows,
      negativeCostRows,
      normalizedRows: rows.length,
      missingServiceDays: Math.max(0, observedDates.size * observedServices.size - rows.length),
    },
  };
}

const normalized = normalizeUsageRows(rawRows);
export const USAGE_ROWS = normalized.rows;
export const DATA_QUALITY = normalized.quality;
export const SERVICES = [...new Set(USAGE_ROWS.map((row) => row.service))].sort();
export const SOURCE_DATE_RANGE = {
  from: USAGE_ROWS[0]?.date ?? "",
  to: USAGE_ROWS.at(-1)?.date ?? "",
};

export function filterUsageRows(rows, filters = {}) {
  const service = filters.service && filters.service !== "all"
    ? canonicalService(filters.service)
    : null;
  const query = normalizeSearchText(filters.query);

  return rows.filter((row) => {
    if (service && row.service !== service) return false;
    if (filters.from && row.date < filters.from) return false;
    if (filters.to && row.date > filters.to) return false;
    if (query) {
      const searchable = normalizeSearchText(`${row.service} ${row.date} ${row.regions.join(" ")}`);
      if (!searchable.includes(query)) return false;
    }
    return true;
  });
}

export function calculateOverview(rows) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  return {
    requests,
    errors,
    errorRate: requests ? errors / requests : 0,
    costUsd: roundCents(rows.reduce((sum, row) => sum + row.cost_usd, 0)),
    services: new Set(rows.map((row) => row.service)).size,
  };
}

const shiftDate = (date, amount) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
};

export function findWorseningService(rows) {
  const dates = [...new Set(rows.map((row) => row.date))].sort();
  if (dates.length < 14) return null;

  const recentEnd = dates.at(-1);
  const recentStart = shiftDate(recentEnd, -6);
  const previousStart = shiftDate(recentEnd, -13);
  const recent = rows.filter((row) => row.date >= recentStart && row.date <= recentEnd);
  const previous = rows.filter((row) => row.date >= previousStart && row.date < recentStart);
  const services = [...new Set([...recent, ...previous].map((row) => row.service))];

  let worst = null;
  for (const service of services) {
    const recentRows = recent.filter((row) => row.service === service);
    const previousRows = previous.filter((row) => row.service === service);
    const recentTotals = calculateOverview(recentRows);
    const previousTotals = calculateOverview(previousRows);
    if (!recentTotals.requests || !previousTotals.requests) continue;
    const change = (recentTotals.errorRate - previousTotals.errorRate) * 100;
    if (!worst || change > worst.changePoints) {
      worst = {
        service,
        previousRate: previousTotals.errorRate,
        recentRate: recentTotals.errorRate,
        changePoints: change,
        previousRequests: previousTotals.requests,
        recentRequests: recentTotals.requests,
      };
    }
  }

  return worst && worst.changePoints > 0 ? worst : null;
}
