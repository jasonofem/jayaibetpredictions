import { NextRequest, NextResponse } from "next/server";
import { boardForApi, normaliseDate } from "@/lib/engine/board";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const date = normaliseDate(request.nextUrl.searchParams.get("date"));
  const board = boardForApi(date);
  return NextResponse.json(board, {
    headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" },
  });
}
