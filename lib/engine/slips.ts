import type { Pick, Slip } from "@/lib/types";
import { clamp, round } from "@/lib/model/rng";

export type SlipStyleKey = "balanced" | "maxprob" | "fewest";

export interface SlipStyleConfig {
  key: SlipStyleKey;
  label: string;
  tagline: string;
  minProb: number;
  minEdge: number;
  maxPerLeague: number;
  maxLegs: number;
}

export const SLIP_STYLES: Record<SlipStyleKey, SlipStyleConfig> = {
  balanced: {
    key: "balanced",
    label: "Balanced",
    tagline: "Highest joint win chance at the target payout",
    minProb: 0.45,
    // Prices are SportyBet-calibrated, so +EV is scarce; refuse only legs the
    // model thinks are badly overpriced, then rank by value.
    minEdge: -0.02,
    maxPerLeague: 3,
    maxLegs: 12,
  },
  maxprob: {
    key: "maxprob",
    label: "Max Strike Rate",
    tagline: "Shortest prices, most legs, highest hit rate",
    minProb: 0.62,
    minEdge: -0.025,
    maxPerLeague: 3,
    maxLegs: 18,
  },
  fewest: {
    key: "fewest",
    label: "Compact",
    tagline: "Fewest legs that still reach the target",
    minProb: 0.3,
    minEdge: -0.02,
    maxPerLeague: 2,
    maxLegs: 9,
  },
};

export const LADDER = [30, 50, 75, 100, 150, 200];

interface State {
  legs: Pick[];
  logOdds: number;
  logProb: number;
  leagueCount: Map<string, number>;
  fixtureIds: Set<string>;
}

function cloneState(s: State): State {
  return {
    legs: s.legs.slice(),
    logOdds: s.logOdds,
    logProb: s.logProb,
    leagueCount: new Map(s.leagueCount),
    fixtureIds: new Set(s.fixtureIds),
  };
}

function poolFor(picks: Pick[], style: SlipStyleConfig): Pick[] {
  const byFixture = new Map<string, Pick[]>();
  for (const pick of picks) {
    if (pick.probability < style.minProb) continue;
    if (pick.edge < style.minEdge) continue;
    if (pick.odds < 1.08 || pick.odds > 9) continue;
    if (pick.group === "Score") continue;
    const list = byFixture.get(pick.fixtureId);
    if (list) list.push(pick);
    else byFixture.set(pick.fixtureId, [pick]);
  }

  // Keep the strongest selection in each price band so the optimiser can build
  // both compact (fewer, longer legs) and deep (shorter legs) slips.
  const bands: [number, number][] = [
    [1.08, 1.5],
    [1.5, 2.2],
    [2.2, 10],
  ];
  const pool: Pick[] = [];
  for (const list of byFixture.values()) {
    for (const [lo, hi] of bands) {
      const best = list
        .filter((p) => p.odds >= lo && p.odds < hi)
        .sort((a, b) => b.score - a.score)[0];
      if (best) pool.push(best);
    }
  }
  return pool.sort((a, b) => b.score - a.score).slice(0, 90);
}

interface CompileOptions {
  beamPerBucket?: number;
  tolerance?: number;
}

export function compileSlip(
  picks: Pick[],
  target: number,
  styleKey: SlipStyleKey = "balanced",
  options: CompileOptions = {},
): Slip | null {
  const style = SLIP_STYLES[styleKey];
  const pool = poolFor(picks, style);
  if (pool.length < 3) return null;

  const beamPerBucket = options.beamPerBucket ?? 14;
  const tolerance = options.tolerance ?? 0.08;
  const logTarget = Math.log(target);
  const legCap = style.maxLegs;

  let states: State[] = [
    { legs: [], logOdds: 0, logProb: 0, leagueCount: new Map(), fixtureIds: new Set() },
  ];

  for (const candidate of pool) {
    const next = new Map<number, State[]>();
    const consider = (state: State) => {
      const bucket = Math.round(state.logOdds * 12);
      const list = next.get(bucket);
      if (!list) next.set(bucket, [state]);
      else {
        list.push(state);
        if (list.length > beamPerBucket) {
          list.sort((a, b) => b.logProb - a.logProb);
          list.length = beamPerBucket;
        }
      }
    };

    for (const state of states) {
      consider(state);
      if (state.legs.length >= legCap) continue;
      if (state.fixtureIds.has(candidate.fixtureId)) continue;
      const leagueUsed = state.leagueCount.get(candidate.leagueId) ?? 0;
      if (leagueUsed >= style.maxPerLeague) continue;
      const nextLogOdds = state.logOdds + Math.log(candidate.odds);
      if (nextLogOdds > logTarget + 0.5) continue;

      const added = cloneState(state);
      added.legs.push(candidate);
      added.logOdds = nextLogOdds;
      added.logProb += Math.log(candidate.probability);
      added.leagueCount.set(candidate.leagueId, leagueUsed + 1);
      added.fixtureIds.add(candidate.fixtureId);
      consider(added);
    }

    states = [];
    for (const list of next.values()) states.push(...list);
    if (states.length > 4000) {
      states.sort((a, b) => b.logProb - a.logProb);
      states = states.slice(0, 4000);
    }
  }

  const viable = states.filter((s) => s.legs.length >= 3);
  if (viable.length === 0) return null;

  // Land on the rung, not under it: a target of 100x should pay ~100x at the
  // counter, so undershooting is allowed only a hair while overshoot is cheap.
  const scored = viable
    .map((s) => ({
      state: s,
      delta: s.logOdds - logTarget,
      // Slight preference for tighter slips: at equal target odds a 9-leg
      // build is more practical than a 15-leg one with the same joint chance.
      penalty: 0.03 * Math.max(0, s.legs.length - 6),
    }))
    .filter((s) => s.delta >= -0.015 && s.delta <= tolerance)
    .sort(
      (a, b) =>
        b.state.logProb - b.penalty - (a.state.logProb - a.penalty) ||
        a.state.legs.length - b.state.legs.length,
    );

  let chosen = scored[0]?.state ?? null;
  let reachNote: string | null = null;

  if (!chosen) {
    // Prefer a build that still clears the rung over one that lands short.
    const nearest = viable
      .map((s) => ({
        s,
        delta: Math.abs(s.logOdds - logTarget),
        short: s.logOdds < logTarget ? 0.25 : 0,
      }))
      .sort((a, b) => a.delta + a.short - (b.delta + b.short) || b.s.logProb - a.s.logProb)[0];
    // A build that misses the rung by a quarter of its value is not "the nearest
    // slip", it is a different (much shorter) bet. Refuse it so the caller can
    // say the rung is unreachable instead of printing five copies of one slip.
    if (Math.exp(nearest.s.logOdds) < target * 0.75) return null;
    chosen = nearest.s;
    const landed = round(Math.exp(chosen.logOdds), 2);
    reachNote =
      landed > target
        ? `Nearest constructible build lands at ${landed}x — above the ${target}x target; the pool could not be tuned tighter without dropping a leg.`
        : `Nearest constructible build lands at ${landed}x — the day's pick pool cannot safely reach ${target}x without forcing long-priced legs.`;
  }

  const legs = chosen.legs.slice().sort((a, b) => a.odds - b.odds);
  const achieved = round(
    legs.reduce((acc, l) => acc * l.odds, 1),
    2,
  );
  const jointProbability = legs.reduce((acc, l) => acc * l.probability, 1);
  // Edge haircut: bookmaker lines are sharper than any model, so the headline
  // EV keeps only 55% of the modelled edge. This is the number we show users.
  const hairCutJoint = legs.reduce(
    (acc, l) => acc * Math.max(0.01, l.probability - 0.45 * (l.probability - 1 / l.odds)),
    1,
  );
  const expectedReturn = hairCutJoint * achieved;
  const leagues = new Set(legs.map((l) => l.leagueId)).size;
  const tightest = legs.reduce((best, l) => (l.odds < best.odds ? l : best), legs[0]);
  const anchor = legs.reduce((best, l) => (l.probability > best.probability ? l : best), legs[0]);

  const riskGrade =
    jointProbability >= 0.12
      ? "A"
      : jointProbability >= 0.075
        ? "B"
        : jointProbability >= 0.045
          ? "C"
          : jointProbability >= 0.02
            ? "D"
            : "E";
  const riskLabel =
    riskGrade === "A"
      ? "Low variance"
      : riskGrade === "B"
        ? "Controlled"
        : riskGrade === "C"
          ? "Elevated"
          : riskGrade === "D"
            ? "High"
            : "Extreme";

  const warnings: string[] = [];
  if (reachNote) warnings.push(reachNote);
  if (legs.length > 10) warnings.push(`${legs.length} legs compounds variance — every additional leg is another failure point.`);
  const leagueCounts = new Map<string, number>();
  for (const l of legs) leagueCounts.set(l.leagueName, (leagueCounts.get(l.leagueName) ?? 0) + 1);
  const shared = [...leagueCounts.entries()].filter(([, n]) => n > 1);
  if (shared.length) {
    warnings.push(`Correlated exposure: ${shared.map(([n, c]) => `${n} ×${c}`).join(", ")}. Same-day league legs move together.`);
  }
  const longPrice = legs.filter((l) => l.odds >= 4);
  if (longPrice.length >= 3) {
    warnings.push(`${longPrice.length} legs priced 4.00+ — model error on one long price is magnified across the slip.`);
  }

  const notes: string[] = [];
  notes.push(
    `${legs.length} legs · ${leagues} leagues · shortest ${tightest.odds.toFixed(2)} · longest ${legs[legs.length - 1].odds.toFixed(2)}.`,
  );
  const drift = achieved / target - 1;
  if (Math.abs(drift) > 0.015) {
    const phrase =
      Math.abs(drift) <= 0.08
        ? "inside the compiler's build tolerance"
        : drift > 0
          ? "above target — the pool had no shorter combination"
          : "short of target — the pool has no combination that pays more without forcing long prices";
    notes.push(
      `Achieved ${achieved.toFixed(2)}x against a ${target}x target (${drift > 0 ? "+" : ""}${(drift * 100).toFixed(1)}%) — ${phrase}.`,
    );
  }
  notes.push(
    `Anchor: ${anchor.selection} (${anchor.home} vs ${anchor.away}) at ${(anchor.probability * 100).toFixed(1)}% — the safest rung of the ladder.`,
  );
  notes.push(
    `Model joint win ${(jointProbability * 100).toFixed(2)}% against a ${achieved.toFixed(2)}x payout; risk-adjusted EV ${expectedReturn >= 1 ? "+" : ""}${((expectedReturn - 1) * 100).toFixed(0)}% per unit (45% edge haircut applied).`,
  );
  notes.push(`Build profile: ${style.label} — ${style.tagline.toLowerCase()}.`);
  if (reachNote) notes.push(reachNote);

  return {
    target,
    achieved,
    style: style.key === "balanced" ? "balanced" : styleKey === "maxprob" ? "maxprob" : "fewest",
    legs,
    jointProbability,
    expectedReturn,
    riskGrade,
    riskLabel,
    warnings,
    notes,
    leagues,
    banker: anchor,
  };
}

export function buildSlipLadder(picks: Pick[], styleKey: SlipStyleKey = "balanced"): Slip[] {
  const slips: Slip[] = [];
  for (const target of LADDER) {
    const slip = compileSlip(picks, target, styleKey);
    if (slip) slips.push(slip);
  }
  return slips;
}

export function slipQuality(slip: Slip): number {
  const ratio = slip.achieved / slip.target;
  return slip.jointProbability * clamp(1 - Math.abs(1 - ratio) * 1.5, 0, 1);
}
