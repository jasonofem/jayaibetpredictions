import type { Board, Fixture, Pick, Slip } from "@/lib/types";
import { buildFixtures } from "@/lib/data/fixtures";
import { buildPickBoard } from "@/lib/engine/picks";
import { buildSlipLadder } from "@/lib/engine/slips";
import { round } from "@/lib/model/rng";

const cache = new Map<string, Board>();

export function watToday(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function normaliseDate(input?: string | null): string {
  if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  return watToday();
}

export function buildBoard(dateInput?: string): Board {
  const date = normaliseDate(dateInput);
  const cached = cache.get(date);
  if (cached) return cached;

  const fixtures = buildFixtures(date);
  const { fixtures: withPicks, picks, pool } = buildPickBoard(fixtures);
  const slips = buildSlipLadder(pool, "balanced");

  const leagueMap = new Map<
    string,
    { leagueId: string; name: string; code: string; country: string; fixtures: number; picks: number; edgeSum: number }
  >();
  for (const f of withPicks) {
    const entry = leagueMap.get(f.leagueId) ?? {
      leagueId: f.leagueId,
      name: f.leagueName,
      code: f.leagueCode,
      country: f.country,
      fixtures: 0,
      picks: 0,
      edgeSum: 0,
    };
    entry.fixtures += 1;
    if (f.pick) {
      entry.picks += 1;
      entry.edgeSum += f.pick.edge;
    }
    leagueMap.set(f.leagueId, entry);
  }

  const leagueSummary = [...leagueMap.values()]
    .map(({ edgeSum, ...rest }) => ({
      ...rest,
      avgEdge: rest.picks ? round((edgeSum / rest.picks) * 100, 1) : 0,
    }))
    .sort((a, b) => b.picks - a.picks);

  const board: Board = {
    meta: {
      date,
      generatedAt: new Date().toISOString(),
      fixtures: withPicks.length,
      leagues: leagueMap.size,
      picks: picks.length,
      source: "DEMO_FEED",
      model: "Dixon-Coles bivariate Poisson · edge filter v2.4",
      bankroll: 1000,
    },
    fixtures: withPicks,
    picks,
    pool,
    slips,
    leagueSummary,
  };
  cache.set(date, board);
  return board;
}

export function boardForApi(date?: string) {
  const board = buildBoard(date);
  return {
    ...board,
    fixtures: board.fixtures.map((f) => ({
      ...f,
      matrix: f.matrix, // kept for the scoreline heatmap; small (10x10)
    })),
  };
}

export type { Fixture, Pick, Slip };
