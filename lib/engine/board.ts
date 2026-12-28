import type { Board, BoardMeta, Fixture, Pick, Slip } from "@/lib/types";
import { buildFixtures } from "@/lib/data/fixtures";
import { buildLiveFixtures } from "@/lib/data/liveFixtures";
import { buildPickBoard } from "@/lib/engine/picks";
import { buildSlipLadder } from "@/lib/engine/slips";
import { loadFeed, resolveOddsProviderId, resolveSportsProviderId, SPORTS_PROVIDERS } from "@/lib/providers";
import type { FeedBundle, FeedRequest } from "@/lib/providers";
import type { OddsProviderId, ProviderId } from "@/lib/providers/types";
import { hashString, round } from "@/lib/model/rng";
import { SPORTYBET_HAIRCUT_LABEL } from "@/lib/model/markets";

const demoCache = new Map<string, Board>();
const liveCache = new Map<string, { at: number; board: Board }>();
const LIVE_TTL = 4 * 60 * 1000;
const FAILED_TTL = 45 * 1000;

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
    model: "Dixon-Coles bivariate Poisson · edge filter v2.5",
    bankroll: 1000,
    providerId: bundle?.sportsProviderId ?? "demo",
    providerLabel,
    oddsProviderId: "model",
    oddsProviderLabel: "Model pricing",
    notes: [
      ...(bundle?.notes ?? []),
      ...(bundle?.error ? [`Live feed failed: ${bundle.error}`] : []),
      ...(fallback ? ["Showing the deterministic demo matchday instead."] : []),
      `Prices calibrated to SportyBet (${SPORTYBET_HAIRCUT_LABEL}) so slip odds match the counter.`,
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
  /**
   * When the requested date has no fixtures, hand the desk to the next matchday
   * that does (default). Pass `false` to pin the exact date, e.g. for grading.
   */
  roll?: boolean;
}

const ROLL_WINDOW_DAYS = 6;

/**
 * Dates to probe in order. Rolling only ever moves forward, only from today or
 * a future date, and never past the end of the window — a historical view of an
 * empty Tuesday should not silently show next week's card.
 */
export function candidateDates(date: string, today: string, roll = true): string[] {
  if (!roll || date < today) return [date];
  return Array.from({ length: ROLL_WINDOW_DAYS + 1 }, (_, offset) => shiftDate(date, offset));
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function getBoard(req: BoardRequest = {}): Promise<Board> {
  const date = normaliseDate(req.date);
  const sportsId = resolveSportsProviderId(req);
  const oddsId = resolveOddsProviderId(req, sportsId);

  if (sportsId === "demo") return buildDemoBoard(date);

  // An empty day (Monday, cup week, international break) hands the desk to the
  // next matchday that has fixtures, whether or not the caller pinned a date —
  // the browser re-requests an explicit date on every reconnect.
  const candidates = candidateDates(date, watToday(), req.roll !== false);

  for (const candidate of candidates) {
    // Only the first date is asked for in full; later dates are cheap probes
    // ("does this day have fixtures?") until one answers.
    const { board, reachable } = await loadLiveBoard(req, candidate, sportsId, oddsId, candidate !== date);
    if (!reachable) break; // provider unreachable: stop probing dates, fall back once
    if (board.meta.fallback) continue;
    if (candidate !== date) {
      // Copy, never mutate: the board may come straight from the cache, and the
      // note is specific to the date the caller asked for.
      return {
        ...board,
        meta: {
          ...board.meta,
          notes: [
            `No fixtures on ${date} — showing the next matchday, ${candidate}. It is never a mixed slate.`,
            ...board.meta.notes,
          ],
        },
      };
    }
    return board;
  }

  const bundle = await loadFeed({ ...req, date });
  return assemble(buildFixtures(date), demoMeta(date, { ...bundle, fallback: true }));
}

async function loadLiveBoard(
  req: BoardRequest,
  date: string,
  sportsId: ProviderId,
  oddsId: OddsProviderId,
  probe = false,
): Promise<{ board: Board; reachable: boolean }> {
  const cacheKey = [
    date,
    probe ? "probe" : "full",
    sportsId,
    oddsId,
    req.sportsProvider ?? "",
    req.oddsProvider ?? "",
    hashString(`${req.sportsApiKey ?? ""}|${req.oddsApiKey ?? ""}`).toString(36),
  ].join("|");
  const cached = liveCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIVE_TTL) return { board: cached.board, reachable: true };

  const bundle = await loadFeed({ ...req, date, probe });
  if (!bundle.feed) {
    const board = assemble(buildFixtures(date), demoMeta(date, { ...bundle, fallback: true }));
    // Cache a failed feed briefly: a transient ESPN blip must not pin the demo
    // board for the full live TTL. An empty day is cheap to re-probe, too.
    liveCache.set(cacheKey, { at: Date.now() - (LIVE_TTL - FAILED_TTL), board });
    // Empty day ≠ outage: keep probing forward. Only a real failure stops the walk.
    return { board, reachable: bundle.emptyDay === true };
  }

  const built = buildLiveFixtures(bundle.feed, bundle.odds, date);
  if (built.fixtures.length === 0) {
    const empty: FeedBundle = {
      ...bundle,
      fallback: true,
      error: bundle.error ?? "Live feed returned no fixtures in the covered leagues",
    };
    const board = assemble(buildFixtures(date), demoMeta(date, empty));
    liveCache.set(cacheKey, { at: Date.now() - (LIVE_TTL - FAILED_TTL), board });
    return { board, reachable: true };
  }

  const notes = [...bundle.notes];
  notes.push(
    `Prices calibrated to SportyBet (${SPORTYBET_HAIRCUT_LABEL}) so slip odds match the counter.${
      bundle.oddsProviderId === "sportybet" ? "" : " Live prices are converted at the same haircut."
    }`,
  );
  if (bundle.oddsError) notes.push(`Odds unavailable, model prices used where missing: ${bundle.oddsError}`);
  if (built.liveOddsLegs > 0) notes.push(`${built.liveOddsLegs} live prices merged into the market book.`);
  if (built.skipped > 0) notes.push(`${built.skipped} fixtures skipped (unmapped league or duplicate side).`);

  const board = assemble(built.fixtures, {
    date,
    generatedAt: new Date().toISOString(),
    syncedAt: bundle.feed.fetchedAt,
    source: bundle.sportsProviderId === "sample" ? "SAMPLE_FEED" : "LIVE_FEED",
    model: "Dixon-Coles bivariate Poisson · edge filter v2.5",
    bankroll: 1000,
    providerId: bundle.sportsProviderId,
    providerLabel: bundle.sportsProviderLabel,
    oddsProviderId: bundle.odds ? bundle.oddsProviderId : "model",
    oddsProviderLabel: bundle.odds ? bundle.oddsProviderLabel : "Model pricing",
    notes,
    fallback: false,
    error: null,
  });

  const starters = board.slips.filter((s) => s.tier === "starter");
  const ladderRungs = board.slips.filter((s) => s.tier === "ladder");
  if (board.slips.length === 0) {
    board.meta.notes.push(
      `Thin slate: ${board.meta.picks} picks across ${built.fixtures.length} fixtures cannot even build a 2x banker double, so no slips are offered today. The single-match prices above still stand.`,
    );
  } else if (starters.length) {
    board.meta.notes.push(
      `Card: ${starters.length} banker rung${starters.length === 1 ? "" : "s"} (2x–10x) plus ${ladderRungs.length} long shot${ladderRungs.length === 1 ? "" : "s"}. The bankers are the ones that land — the ladder is the lottery ticket.`,
    );
  }

  liveCache.set(cacheKey, { at: Date.now(), board });
  return { board, reachable: true };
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
