import { NextRequest, NextResponse } from "next/server";
import { getBoard, normaliseDate } from "@/lib/engine/board";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const date = normaliseDate(params.get("date"));
  const board = await getBoard({
    date,
    sportsProvider: params.get("provider") ?? request.headers.get("x-sports-provider"),
    oddsProvider: params.get("oddsProvider") ?? request.headers.get("x-odds-provider"),
    sportsApiKey: request.headers.get("x-sports-key"),
    sportsHost: request.headers.get("x-sports-host"),
    oddsApiKey: request.headers.get("x-odds-key"),
  });
  return NextResponse.json(board, {
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
