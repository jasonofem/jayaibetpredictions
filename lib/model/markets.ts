import type { MarketGroup, MarketOutcome } from "@/lib/types";
import type { Rng } from "@/lib/model/rng";
import { clamp, gaussian, round } from "@/lib/model/rng";
import {
  btts,
  buildMatrix,
  handicap,
  outcomeProbs,
  overProb,
  teamOver,
} from "@/lib/model/poisson";

const MARGIN: Record<MarketGroup, number> = {
  "1X2": 0.055,
  "Double Chance": 0.045,
  Goals: 0.058,
  BTTS: 0.058,
  "Team Goals": 0.07,
  Handicap: 0.07,
  Combos: 0.09,
  Halves: 0.085,
  Score: 0.18,
};

const RELIABILITY: Record<MarketGroup, number> = {
  "1X2": 0.95,
  "Double Chance": 0.96,
  Goals: 0.94,
  BTTS: 0.93,
  "Team Goals": 0.9,
  Handicap: 0.86,
  Combos: 0.88,
  Halves: 0.7,
  Score: 0.45,
};

// SportyBet lists shorter prices than a fair model line, and it cuts hardest on the
// niche markets (team totals, handicaps, bet builder). Every price on the board is
// calibrated to what the ticket actually pays, so a "100x" slip is 100x at SportyBet
// instead of 100x on paper and ~72x in the app.
export const SPORTYBET_HAIRCUT: Record<MarketGroup, number> = {
  "1X2": 0.025,
  "Double Chance": 0.03,
  Goals: 0.035,
  BTTS: 0.04,
  "Team Goals": 0.05,
  Handicap: 0.05,
  Combos: 0.06,
  Halves: 0.05,
  Score: 0.08,
};

export const SPORTYBET_HAIRCUT_LABEL = "−2.5% (1X2) to −6% (bet builder)";

// Markets SportyBet actually posts for a normal league match. Team totals below
// 1.5 are frequently missing (e.g. no "home over 0.5" on Al Qadsiah), so the
// catalogue only carries lines the counter reliably lists.
export const SPORTYBET_LISTED_TEAM_GOAL_LINES = [1.5, 2.5] as const;

export interface MarketContext {
  rng: Rng;
  confidence: number; // 0-100
  volatility: number; // 0-1
  oddsOverrides?: Record<string, number>; // live prices keyed by outcome key
  // Where live prices came from: SportyBet's own book needs no recalibration.
  liveBook?: "sportybet" | "external";
}

export function priceOutcome(
  group: MarketGroup,
  key: string,
  selection: string,
  probability: number,
  ctx: MarketContext,
): MarketOutcome {
  const p = clamp(probability, 0.004, 0.995);
  // Synthetic closing line: model probability plus bookmaker noise, then margin.
  const noise = gaussian(ctx.rng, 0, 0.042 + ctx.volatility * 0.02);
  const marketProb = clamp(p * (1 + noise), 0.01, 0.975);
  const raw = (1 / marketProb) * (1 - MARGIN[group]);
  const live = ctx.oddsOverrides?.[key];
  const isLive = Boolean(live && live > 1.01);
  const base = isLive ? (live as number) : raw;
  const haircut = isLive && ctx.liveBook === "sportybet" ? 0 : SPORTYBET_HAIRCUT[group];
  const odds = Math.max(1.03, round(base * (1 - haircut), 2));
  const implied = 1 / odds;
  const edge = p - implied;
  const ev = p * odds - 1;
  const reliability = clamp(RELIABILITY[group] * (0.72 + (ctx.confidence / 100) * 0.32), 0.15, 0.99);
  return {
    key,
    group,
    selection,
    probability: p,
    fairOdds: round(1 / p, 2),
    odds,
    oddsSource: isLive ? "live" : "model",
    implied,
    edge,
    ev,
    reliability,
  };
}

export function buildMarkets(
  lambdaHome: number,
  lambdaAway: number,
  matrix: number[][],
  ctx: MarketContext,
): MarketOutcome[] {
  const out: MarketOutcome[] = [];
  const add = (
    group: MarketGroup,
    key: string,
    selection: string,
    probability: number,
  ) => out.push(priceOutcome(group, key, selection, probability, ctx));

  const { home, draw, away } = outcomeProbs(matrix);
  const o15 = overProb(matrix, 1.5);
  const o25 = overProb(matrix, 2.5);
  const o35 = overProb(matrix, 3.5);
  const yes = btts(matrix);

  add("1X2", "1x2:H", "Home win", home);
  add("1X2", "1x2:D", "Draw", draw);
  add("1X2", "1x2:A", "Away win", away);

  add("Double Chance", "dc:1X", "Home or Draw", 1 - away);
  add("Double Chance", "dc:X2", "Draw or Away", 1 - home);
  add("Double Chance", "dc:12", "Home or Away", 1 - draw);

  add("Goals", "ou:1.5:O", "Over 1.5", o15);
  add("Goals", "ou:1.5:U", "Under 1.5", 1 - o15);
  add("Goals", "ou:2.5:O", "Over 2.5", o25);
  add("Goals", "ou:2.5:U", "Under 2.5", 1 - o25);
  add("Goals", "ou:3.5:O", "Over 3.5", o35);
  add("Goals", "ou:3.5:U", "Under 3.5", 1 - o35);

  add("BTTS", "btts:Y", "Yes", yes);
  add("BTTS", "btts:N", "No", 1 - yes);

  for (const side of ["H", "A"] as const) {
    const s = side === "H" ? "home" : "away";
    const label = side === "H" ? "Home" : "Away";
    for (const line of SPORTYBET_LISTED_TEAM_GOAL_LINES) {
      add("Team Goals", `tg:${side}:${line}`, `${label} Over ${line}`, teamOver(matrix, s, line));
    }
  }

  const hcp = [
    { side: "home" as const, line: -1, label: "Home -1" },
    { side: "away" as const, line: 1, label: "Away +1" },
    { side: "home" as const, line: -1.5, label: "Home -1.5" },
    { side: "away" as const, line: 1.5, label: "Away +1.5" },
  ];
  for (const h of hcp) {
    const res = handicap(matrix, h.side, h.line);
    add(
      "Handicap",
      `ah:${h.side === "home" ? "H" : "A"}:${h.line}`,
      h.label,
      res.win,
    );
  }

  add("Combos", "combo:btts_o25", "BTTS & Over 2.5", Math.max(0, yes + o25 - 1));
  add("Combos", "combo:H_o15", "Home win & Over 1.5", combosHomeOver(matrix, 1.5));
  add("Combos", "combo:A_o15", "Away win & Over 1.5", combosAwayOver(matrix, 1.5));
  add("Combos", "combo:H_btts", "Home win & BTTS", combosHomeBtts(matrix));
  add("Combos", "combo:dc1X_o15", "Home or Draw & Over 1.5", Math.max(0, 1 - away + o15 - 1));

  const h1 = buildMatrix(lambdaHome * 0.44, lambdaAway * 0.44);
  const h2 = buildMatrix(lambdaHome * 0.56, lambdaAway * 0.56);
  const half1 = outcomeProbs(h1);
  const half2 = outcomeProbs(h2);
  add("Halves", "weoh:H", "Home wins either half", 1 - (1 - half1.home) * (1 - half2.home));
  add("Halves", "weoh:A", "Away wins either half", 1 - (1 - half1.away) * (1 - half2.away));

  const scores = topScores(matrix, 4);
  for (const s of scores) {
    add("Score", `cs:${s.home}-${s.away}`, `Correct score ${s.home}-${s.away}`, s.probability);
  }

  return out;
}

function combosHomeOver(matrix: number[][], line: number): number {
  let acc = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      if (h > a && h + a > line) acc += matrix[h][a];
    }
  }
  return acc;
}

function combosAwayOver(matrix: number[][], line: number): number {
  let acc = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      if (a > h && h + a > line) acc += matrix[h][a];
    }
  }
  return acc;
}

function combosHomeBtts(matrix: number[][]): number {
  let acc = 0;
  for (let h = 1; h < matrix.length; h += 1) {
    for (let a = 1; a < matrix[h].length; a += 1) {
      if (h > a) acc += matrix[h][a];
    }
  }
  return acc;
}

function topScores(matrix: number[][], count: number) {
  const rows: { home: number; away: number; probability: number }[] = [];
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const p = matrix[h][a];
      if (p > 0.004) rows.push({ home: h, away: a, probability: p });
    }
  }
  return rows.sort((x, y) => y.probability - x.probability).slice(0, count);
}
