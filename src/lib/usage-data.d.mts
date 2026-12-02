export type UsageRow = {
  date: string;
  service: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
  regions: string[];
  sourceRows: number;
};

export type DataQuality = {
  sourceRows: number;
  exactDuplicatesRemoved: number;
  serviceNamesNormalized: number;
  missingP95Rows: number;
  negativeCostRows: number;
  normalizedRows: number;
  missingServiceDays: number;
};

export type UsageFilters = {
  service?: string;
  from?: string;
  to?: string;
  query?: string;
};

export const DATA_QUALITY: DataQuality;
export const SERVICES: string[];
export const SOURCE_DATE_RANGE: { from: string; to: string };
export const USAGE_ROWS: UsageRow[];
export function normalizeUsageRows(rawRows: unknown[]): { rows: UsageRow[]; quality: DataQuality };
export function filterUsageRows(rows: UsageRow[], filters?: UsageFilters): UsageRow[];
export function calculateOverview(rows: UsageRow[]): {
  requests: number;
  errors: number;
  errorRate: number;
  costUsd: number;
  services: number;
};
export function findWorseningService(rows: UsageRow[]): {
  service: string;
  previousRate: number;
  recentRate: number;
  changePoints: number;
  previousRequests: number;
  recentRequests: number;
} | null;
