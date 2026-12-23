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

  const requested = watToday();
  // An empty matchday rolls forward, so the ladder that gets stored belongs to
  // the date the board is actually for — otherwise the legs could never be graded.
  const board = await getBoard({ date: requested });
  const result = await recordMatchday(board.meta.date, board);
  return NextResponse.json(
    { ok: true, requested, ...result },
    { headers: { "Cache-Control": "no-store" } },
  );
}
