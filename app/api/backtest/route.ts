import { NextRequest, NextResponse } from "next/server";
import { runBacktest } from "@/lib/engine/backtest";
import { normaliseDate } from "@/lib/engine/board";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const today = normaliseDate(request.nextUrl.searchParams.get("date"));
  const days = Math.min(30, Math.max(3, Number(request.nextUrl.searchParams.get("days") ?? 14)));
  const report = runBacktest(today, days);
  return NextResponse.json(report, {
    headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1800" },
  });
}
