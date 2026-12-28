import { NextRequest, NextResponse } from "next/server";
import { getBoard, normaliseDate } from "@/lib/engine/board";

export const dynamic = "force-dynamic";

/**
 * Slip-only view of the board: every ladder rung with the legs that build it and
 * the price it actually pays at the counter. Small enough to check on a phone.
 */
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

  const rungs = board.slips.map((slip) => ({
    target: slip.target,
    tier: slip.tier,
    oneIn: Math.max(2, Math.round(1 / Math.max(slip.jointProbability, 0.002))),
    achieved: slip.achieved,
    // A 2x double paying 1.91x is a normal banker, not a shortfall.
    short: slip.achieved < slip.target * (slip.tier === "starter" ? 0.93 : 0.985),
    legs: slip.legs.length,
    leagues: slip.leagues,
    jointProbability: Number(slip.jointProbability.toFixed(4)),
    notes: slip.notes,
    selections: slip.legs.map((leg) => ({
      fixture: `${leg.home} v ${leg.away}`,
      league: leg.leagueName,
      market: leg.selection,
      odds: leg.odds,
      probability: Number(leg.probability.toFixed(3)),
    })),
  }));

  return NextResponse.json(
    {
      date: board.meta.date,
      source: board.meta.source,
      sportsProvider: board.meta.providerLabel,
      oddsProvider: board.meta.oddsProviderLabel,
      fixtures: board.meta.fixtures,
      picks: board.meta.picks,
      pool: board.pool.length,
      rungs,
      notes: board.meta.notes,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
