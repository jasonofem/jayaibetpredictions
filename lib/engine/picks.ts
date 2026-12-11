import type { Fixture, MarketGroup, MarketOutcome, Pick, PickTier } from "@/lib/types";
import { round } from "@/lib/model/rng";

const GROUP_QUALITY: Record<MarketGroup, number> = {
  "1X2": 1,
  "Double Chance": 0.98,
  Goals: 0.96,
  BTTS: 0.94,
  "Team Goals": 0.9,
  Handicap: 0.86,
  Combos: 0.88,
  Halves: 0.66,
  Score: 0.2,
};

const SPORTY_MARKET: Record<MarketGroup, string> = {
  "1X2": "1X2",
  "Double Chance": "Double Chance",
  Goals: "Total Goals Over/Under",
  BTTS: "Both Teams to Score",
  "Team Goals": "Team Total Goals",
  Handicap: "Asian Handicap",
  Combos: "Bet Builder",
  Halves: "Win Either Half",
  Score: "Correct Score",
};

export function tierFor(probability: number, odds: number): PickTier {
  if (odds >= 6) return "LOTTERY";
  if (probability >= 0.8) return "BANKER";
  if (probability >= 0.7) return "CORE";
  if (probability >= 0.62) return "VALUE";
  return "STRETCH";
}

function candidateScore(m: MarketOutcome, confidence: number): number {
  const prob = 100 * Math.pow(m.probability, 1.3);
  const edge = 52 * Math.min(m.edge, 0.12) * 3;
  const reliability = 14 * m.reliability;
  const oddsPenalty = 3.5 * Math.max(0, m.odds - 3.6);
  const confidenceBonus = 6 * (confidence / 100);
  return prob + edge + reliability - oddsPenalty + confidenceBonus;
}

// Featured singles want the model ahead of a real SportyBet price. Once prices
// are calibrated to the counter, genuine +EV is rare, so the desk ranks by edge
// and only refuses legs priced more than two points above fair.
export const EDGE_FLOOR = -0.02;
export const EDGE_FEATURED = 0.004;

export function isEligible(m: MarketOutcome, edgeFloor = EDGE_FLOOR): boolean {
  if (m.group === "Score") return false;
  if (m.probability < 0.25 || m.probability > 0.94) return false;
  if (m.odds < 1.08 || m.odds > 12) return false;
  if (m.edge <= edgeFloor) return false;
  if (m.reliability < 0.55) return false;
  return true;
}

export function pickFromOutcome(fixture: Fixture, m: MarketOutcome): Pick {
  const tier = tierFor(m.probability, m.odds);
  const rationale = `${m.selection} lands in ${(m.probability * 100).toFixed(1)}% of the modelled scoreline distribution; the ${m.odds.toFixed(2)} price implies ${(m.implied * 100).toFixed(1)}%. Edge ${m.edge >= 0 ? "+" : ""}${(m.edge * 100).toFixed(1)} pts at ${Math.round(m.reliability * 100)}% structural reliability.`;
  return {
    fixtureId: fixture.id,
    leagueId: fixture.leagueId,
    leagueName: fixture.leagueName,
    leagueCode: fixture.leagueCode,
    country: fixture.country,
    kickoffLabel: fixture.kickoffLabel,
    teams: `${fixture.home.name} vs ${fixture.away.name}`,
    home: fixture.home.name,
    away: fixture.away.name,
    outcomeKey: m.key,
    group: m.group,
    selection: m.selection,
    odds: m.odds,
    probability: m.probability,
    edge: m.edge,
    ev: m.ev,
    reliability: m.reliability,
    tier,
    oddsSource: m.oddsSource,
    score: round(candidateScore(m, fixture.confidence) * (0.6 + GROUP_QUALITY[m.group] * 0.4), 2),
    rationale,
    sportyCode: `${SPORTY_MARKET[m.group]} — ${m.selection}`,
  };
}

export function scanFixture(fixture: Fixture): Pick[] {
  return fixture.markets
    .filter((m) => isEligible(m))
    .map((m) => pickFromOutcome(fixture, m))
    .sort((a, b) => b.score - a.score);
}

export interface PickBoard {
  fixtures: Fixture[];
  picks: Pick[];
  pool: Pick[];
}

export function buildPickBoard(fixtures: Fixture[]): PickBoard {
  const picks: Pick[] = [];
  const pool: Pick[] = [];
  const updated = fixtures.map((fixture) => {
    const candidates = scanFixture(fixture);
    // The headline pick prefers a genuine edge; if the whole card is shaded we
    // still surface the closest-to-fair leg rather than leaving the row empty.
    const featured =
      candidates.find((c) => c.edge > EDGE_FEATURED) ?? candidates[0] ?? null;
    const pick = featured;
    const secondary =
      candidates.find((c) => c.group !== pick?.group) ?? candidates[1] ?? null;
    if (pick) picks.push(pick);
    // Keep a deeper bench per fixture: the slip compiler needs options across
    // price bands, not just the single highest-ranked market.
    pool.push(...benchFor(candidates));
    return { ...fixture, pick, secondaryPick: secondary };
  });
  return {
    fixtures: updated,
    picks: picks.sort((a, b) => b.score - a.score),
    pool: pool.sort((a, b) => b.score - a.score),
  };
}


function benchFor(candidates: Pick[]): Pick[] {
  const chosen = candidates.slice(0, 4);
  const bands: [number, number][] = [
    [1.8, 2.5],
    [2.5, 4],
    [4, 11],
  ];
  for (const [lo, hi] of bands) {
    const best = candidates
      .filter((c) => c.odds >= lo && c.odds < hi)
      .sort((a, b) => b.score - a.score)[0];
    if (best && !chosen.some((c) => c.outcomeKey === best.outcomeKey)) chosen.push(best);
  }
  return chosen;
}
