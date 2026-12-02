import { NextResponse } from "next/server";
import {
  DATA_QUALITY,
  SERVICES,
  SOURCE_DATE_RANGE,
  USAGE_ROWS,
  filterUsageRows,
} from "@service-usage/usage-data";

const isDate = (value: string | null) => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const service = params.get("service") ?? "all";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const query = params.get("q") ?? "";

  if (!isDate(from) || !isDate(to)) {
    return NextResponse.json({ error: "Dates must use YYYY-MM-DD format." }, { status: 400 });
  }
  if (from && to && from > to) {
    return NextResponse.json({ error: "The start date must be before the end date." }, { status: 400 });
  }

  const rows = filterUsageRows(USAGE_ROWS, { service, from, to, query });
  return NextResponse.json({
    rows,
    services: SERVICES,
    sourceDateRange: SOURCE_DATE_RANGE,
    dataQuality: DATA_QUALITY,
  }, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
  });
}
