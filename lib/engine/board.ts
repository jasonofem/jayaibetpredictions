import type { Board, BoardMeta, Fixture, Pick, Slip } from "@/lib/types";
import { buildFixtures } from "@/lib/data/fixtures";
import { buildLiveFixtures } from "@/lib/data/liveFixtures";
import { buildPickBoard } from "@/lib/engine/picks";
import { buildSlipLadder } from "@/lib/engine/slips";
import { loadFeed, resolveOddsProviderId, resolveSportsProviderId, SPORTS_PROVIDERS } from "@/lib/providers";
import type { FeedBundle, FeedRequest } from "@/lib/providers";
import { hashString, round } from "@/lib/model/rng";

const demoCache = new Map<string, Board>();
const liveCache = new Map<string, { at: number; board: Board }>();
const LIVE_TTL = 4 * 60 * 1000;

export function watToday(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function normaliseDate(input?: string | null): string {
  if (input && /^\d{4}-\d{2}-\d{2}$/.test(input)) return input;
  return watToday();
}

function leagueSummary(fixtures: Fixture[]) {
  const leagueMap = new Map<
    string,
    { leagueId: string; name: string; code: string; country: string; fixtures: number; picks: number; edgeSum: number }
  >();
  for (const f of fixtures) {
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
  return [...leagueMap.values()]
    .map(({ edgeSum, ...rest }) => ({
      ...rest,
      avgEdge: rest.picks ? round((edgeSum / rest.picks) * 100, 1) : 0,
    }))
    .sort((a, b) => b.picks - a.picks);
}

function assemble(
  fixtures: Fixture[],
  meta: Omit<BoardMeta, "fixtures" | "leagues" | "picks">,
): Board {
  const { fixtures: withPicks, picks, pool } = buildPickBoard(fixtures);
  const slips = buildSlipLadder(pool, "balanced");
  return {
    meta: {
      ...meta,
      fixtures: withPicks.length,
      leagues: new Set(withPicks.map((f) => f.leagueId)).size,
      picks: picks.length,
    },
    fixtures: withPicks,
    picks,
    pool,
    slips,
    leagueSummary: leagueSummary(withPicks),
  };
}

function demoMeta(date: string, bundle?: FeedBundle): Omit<BoardMeta, "fixtures" | "leagues" | "picks"> {
  const fallback = Boolean(bundle?.fallback);
  const providerLabel = fallback
    ? `${bundle?.sportsProviderLabel ?? "Live feed"} → demo fallback`
    : "Demo feed";
  return {
    date,
    generatedAt: new Date().toISOString(),
    syncedAt: new Date().toISOString(),
    source: "DEMO_FEED",
    model: "Dixon-Coles bivariate Poisson · edge filter v2.4",
    bankroll: 1000,
    providerId: bundle?.sportsProviderId ?? "demo",
    providerLabel,
    oddsProviderId: "model",
    oddsProviderLabel: "Model pricing",
    notes: [
      ...(bundle?.notes ?? []),
      ...(bundle?.error ? [`Live feed failed: ${bundle.error}`] : []),
      ...(fallback ? ["Showing the deterministic demo matchday instead."] : []),
    ],
    fallback,
    error: bundle?.error ?? null,
  };
}

export function buildDemoBoard(dateInput?: string): Board {
  const date = normaliseDate(dateInput);
  const cached = demoCache.get(date);
  if (cached) return cached;
  const board = assemble(buildFixtures(date), demoMeta(date));
  demoCache.set(date, board);
  return board;
}

export interface BoardRequest extends Omit<FeedRequest, "date"> {
  date?: string;
}

export async function getBoard(req: BoardRequest = {}): Promise<Board> {
  const date = normaliseDate(req.date);
  const sportsId = resolveSportsProviderId(req);
  const oddsId = resolveOddsProviderId(req, sportsId);

  if (sportsId === "demo") return buildDemoBoard(date);

  const cacheKey = [
    date,
    sportsId,
    oddsId,
    req.sportsProvider ?? "",
    req.oddsProvider ?? "",
    hashString(`${req.sportsApiKey ?? ""}|${req.oddsApiKey ?? ""}`).toString(36),
  ].join("|");
  const cached = liveCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIVE_TTL) return cached.board;

  const bundle = await loadFeed({ ...req, date });
  if (!bundle.feed) {
    const board = assemble(buildFixtures(date), demoMeta(date, { ...bundle, fallback: true }));
    liveCache.set(cacheKey, { at: Date.now(), board });
    return board;
  }

  const built = buildLiveFixtures(bundle.feed, bundle.odds, date);
  if (built.fixtures.length === 0) {
    const empty: FeedBundle = {
      ...bundle,
      fallback: true,
      error: bundle.error ?? "Live feed returned no fixtures in the covered leagues",
    };
    const board = assemble(buildFixtures(date), demoMeta(date, empty));
    liveCache.set(cacheKey, { at: Date.now(), board });
    return board;
  }

  const notes = [...bundle.notes];
  if (bundle.oddsError) notes.push(`Odds unavailable, model prices used where missing: ${bundle.oddsError}`);
  if (built.liveOddsLegs > 0) notes.push(`${built.liveOddsLegs} live prices merged into the market book.`);
  if (built.skipped > 0) notes.push(`${built.skipped} fixtures skipped (unmapped league or duplicate side).`);

  const board = assemble(built.fixtures, {
    date,
    generatedAt: new Date().toISOString(),
    syncedAt: bundle.feed.fetchedAt,
    source: bundle.sportsProviderId === "sample" ? "SAMPLE_FEED" : "LIVE_FEED",
    model: "Dixon-Coles bivariate Poisson · edge filter v2.4",
    bankroll: 1000,
    providerId: bundle.sportsProviderId,
    providerLabel: bundle.sportsProviderLabel,
    oddsProviderId: bundle.odds ? bundle.oddsProviderId : "model",
    oddsProviderLabel: bundle.odds ? bundle.oddsProviderLabel : "Model pricing",
    notes,
    fallback: false,
    error: null,
  });

  liveCache.set(cacheKey, { at: Date.now(), board });
  return board;
}

export function providerCatalogue() {
  return Object.values(SPORTS_PROVIDERS).map((p) => ({
    id: p.id,
    label: p.label,
    live: p.live,
    requiresKey: p.requiresKey,
  }));
}

export type { Fixture, Pick, Slip };
