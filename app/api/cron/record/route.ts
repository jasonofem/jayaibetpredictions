import { NextRequest, NextResponse } from "next/server";
import { getBoard, watToday } from "@/lib/engine/board";
import { recordMatchday } from "@/lib/results/store";

export const dynamic = "force-dynamic";

/**
 * Daily cron: freeze the published ladder for today's WAT matchday.
 * Idempotent — an already-recorded rung is never rewritten.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const date = watToday();
  const board = await getBoard({ date });
  const result = await recordMatchday(date, board);
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}
