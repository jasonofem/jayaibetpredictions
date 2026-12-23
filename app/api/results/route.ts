import { NextRequest, NextResponse } from "next/server";
import { loadHistory, recordMatchday, settleMatchday } from "@/lib/results/store";
import { getBoard, normaliseDate, watToday } from "@/lib/engine/board";
import { dbConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * The results ledger.
 *  GET  → recorded ladder history, graded against final scores
 *  POST → { action: "record" | "settle" | "sync" } for the current matchday
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const today = normaliseDate(params.get("date"));
  const days = Math.min(60, Math.max(1, Number(params.get("days") ?? 21) || 21));
  try {
    const history = await loadHistory(today, days);
    return NextResponse.json(history, { headers: { "Cache-Control": "private, max-age=30" } });
  } catch (err) {
    // Surface the driver message: a bad DATABASE_URL should be fixable from the
    // tab, not a blank 500.
    return NextResponse.json(
      { configured: true, error: err instanceof Error ? err.message : "Database query failed" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!dbConfigured()) {
    return NextResponse.json(
      {
        error: "No database connected",
        hint: "Add Neon from the Vercel Storage tab (or set DATABASE_URL) and redeploy.",
      },
      { status: 503 },
    );
  }

  let action = "sync";
  try {
    const body = (await request.json()) as { action?: string };
    if (body?.action) action = body.action;
  } catch {
    // No body: treat as a full sync.
  }

  const date = watToday();
  const out: Record<string, unknown> = { date, action };
  try {

  if (action === "record" || action === "sync") {
    const board = await getBoard({ date });
    out.boardDate = board.meta.date;
    out.record = await recordMatchday(board.meta.date, board);
  }
  if (action === "settle" || action === "sync") {
    // Yesterday's late kickoffs can still be open; grade both days.
    const yesterday = new Date(`${date}T12:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    out.settle = await settleMatchday(yesterday.toISOString().slice(0, 10));
    out.settleToday = await settleMatchday(date);
  }

  } catch (err) {
    return NextResponse.json(
      { ...out, error: err instanceof Error ? err.message : "Database query failed" },
      { status: 500 },
    );
  }

  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
