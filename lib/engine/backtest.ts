import type { BacktestBucket, BacktestResult, Pick } from "@/lib/types";
import { buildFixtures } from "@/lib/data/fixtures";
import { buildPickBoard } from "@/lib/engine/picks";
import { buildSlipLadder, LADDER } from "@/lib/engine/slips";
import { settleKey } from "@/lib/engine/settle";
import { buildMatrix, sampleScore } from "@/lib/model/poisson";
import { rngFor, round } from "@/lib/model/rng";

const REPORT_DAYS = 14;
let cache: { key: string; value: BacktestResult } | null = null;

function shiftDate(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function bucketFor(probability: number): string {
  if (probability >= 0.9) return "90%+";
  if (probability >= 0.8) return "80–90%";
  if (probability >= 0.7) return "70–80%";
  if (probability >= 0.6) return "60–70%";
  return "50–60%";
}

const BUCKET_ORDER = ["90%+", "80–90%", "70–80%", "60–70%", "50–60%"];

export function runBacktest(today: string, days = REPORT_DAYS): BacktestResult {
  const key = `${today}:${days}`;
  if (cache && cache.key === key) return cache.value;

  interface LegRow {
    pick: Pick;
    win: boolean | null;
    odds: number;
  }

  const allLegs: LegRow[] = [];
  const daily: BacktestResult["daily"] = [];
  const slipStats = new Map<number, { built: number; won: number; odds: number[] }>();
  for (const target of LADDER) slipStats.set(target, { built: 0, won: 0, odds: [] });

  let bank = 100;
  for (let i = days; i >= 1; i -= 1) {
    const date = shiftDate(today, -i);
    const fixtures = buildFixtures(date);
    const { picks, pool } = buildPickBoard(fixtures);
    const scoreByFixture = new Map<string, { home: number; away: number }>();

    for (const fixture of fixtures) {
      // Simulate the real-world result from a slightly mis-specified model,
      // so the report reflects model error rather than perfect self-agreement.
      const rng = rngFor("result", date, fixture.id);
      const drift = (r: number) => 1 + (r - 0.5) * 0.09;
      const matrix = buildMatrix(
        fixture.lambdaHome * drift(rng()),
        fixture.lambdaAway * drift(rng()),
      );
      scoreByFixture.set(fixture.id, sampleScore(matrix, rng()));
    }

    const dayLegs: LegRow[] = [];
    for (const pick of picks) {
      const score = scoreByFixture.get(pick.fixtureId);
      if (!score) continue;
      const settled = settleKey(pick.outcomeKey, score.home, score.away);
      if (settled === null) continue;
      dayLegs.push({ pick, win: settled, odds: pick.odds });
    }
    allLegs.push(...dayLegs);

    const staked = dayLegs.length;
    const returned = dayLegs.reduce((acc, l) => acc + (l.win ? l.odds : 0), 0);
    bank += returned - staked;
    const wins = dayLegs.filter((l) => l.win).length;

    daily.push({
      date,
      legs: staked,
      wins,
      hitRate: staked ? wins / staked : 0,
      roi: staked ? (returned - staked) / staked : 0,
      bankAfter: round(bank, 2),
    });

    const settleable = pool.filter((p) => p.group !== "Halves" && p.group !== "Score");
    const slips = buildSlipLadder(settleable, "balanced");
    for (const slip of slips) {
      const stats = slipStats.get(slip.target);
      if (!stats) continue;
      const graded = slip.legs
        .map((leg) => {
          const score = scoreByFixture.get(leg.fixtureId);
          if (!score) return null;
          return settleKey(leg.outcomeKey, score.home, score.away);
        })
        .filter((v): v is boolean => v !== null);
      if (graded.length !== slip.legs.length) continue;
      stats.built += 1;
      stats.odds.push(slip.achieved);
      if (graded.every(Boolean)) stats.won += 1;
    }
  }

  const settled = allLegs.filter((l) => l.win !== null);
  const wins = settled.filter((l) => l.win).length;
  const staked = settled.length;
  const returned = settled.reduce((acc, l) => acc + (l.win ? l.odds : 0), 0);

  const calibrationMap = new Map<string, { legs: number; wins: number; predicted: number }>();
  for (const leg of settled) {
    const label = bucketFor(leg.pick.probability);
    const entry = calibrationMap.get(label) ?? { legs: 0, wins: 0, predicted: 0 };
    entry.legs += 1;
    entry.wins += leg.win ? 1 : 0;
    entry.predicted += leg.pick.probability;
    calibrationMap.set(label, entry);
  }
  const calibration: BacktestBucket[] = BUCKET_ORDER.filter((b) => calibrationMap.has(b)).map((label) => {
    const e = calibrationMap.get(label)!;
    const group = settled.filter((l) => bucketFor(l.pick.probability) === label);
    const groupReturn = group.reduce((acc, l) => acc + (l.win ? l.odds : 0), 0);
    return {
      label,
      legs: e.legs,
      wins: e.wins,
      hitRate: e.wins / e.legs,
      predictedRate: e.predicted / e.legs,
      roi: (groupReturn - e.legs) / e.legs,
    };
  });

  const marketMap = new Map<string, BacktestBucket>();
  for (const leg of settled) {
    const label = leg.pick.group;
    const entry = marketMap.get(label) ?? {
      label,
      legs: 0,
      wins: 0,
      hitRate: 0,
      predictedRate: 0,
      roi: 0,
    };
    entry.legs += 1;
    entry.wins += leg.win ? 1 : 0;
    marketMap.set(label, entry);
  }
  const byMarket = [...marketMap.values()]
    .map((b) => {
      const group = settled.filter((l) => l.pick.group === b.label);
      const groupReturn = group.reduce((acc, l) => acc + (l.win ? l.odds : 0), 0);
      return {
        ...b,
        hitRate: b.wins / b.legs,
        predictedRate: group.reduce((acc, l) => acc + l.pick.probability, 0) / b.legs,
        roi: (groupReturn - b.legs) / b.legs,
      };
    })
    .sort((a, b) => b.legs - a.legs);

  const slips = LADDER.map((target) => {
    const s = slipStats.get(target)!;
    return {
      target,
      built: s.built,
      won: s.won,
      hitRate: s.built ? s.won / s.built : 0,
      avgOdds: s.odds.length ? round(s.odds.reduce((a, b) => a + b, 0) / s.odds.length, 2) : 0,
    };
  }).filter((s) => s.built > 0);

  const result: BacktestResult = {
    days,
    settledLegs: staked,
    wins,
    hitRate: wins / staked,
    predictedHitRate: settled.reduce((acc, l) => acc + l.pick.probability, 0) / staked,
    roi: (returned - staked) / staked,
    staked,
    returned: round(returned, 2),
    calibration,
    byMarket,
    daily,
    slips,
    bankroll: round(bank, 2),
    disclaimer:
      "Simulated backtest. Results are drawn from the same goal model with a deliberate 4.5% mis-specification applied to each side, so this report measures calibration and edge capture under model error — it is not a record of live settled bets and says nothing about future returns.",
  };

  cache = { key, value: result };
  return result;
}
