import { NextRequest, NextResponse } from "next/server";
import { watToday } from "@/lib/engine/board";
import { settleMatchday } from "@/lib/results/store";

export const dynamic = "force-dynamic";

/**
 * Daily cron: grade the open legs for today and yesterday against ESPN final
 * scores. Yesterday is included because late kickoffs spill past midnight WAT.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const date = watToday();
  const yesterday = new Date(`${date}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const prior = yesterday.toISOString().slice(0, 10);

  const previous = await settleMatchday(prior);
  const current = await settleMatchday(date);
  return NextResponse.json({ ok: true, previous, current }, { headers: { "Cache-Control": "no-store" } });
}
