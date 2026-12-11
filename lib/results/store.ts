import type { Board } from "@/lib/types";
import { dbConfigured, ensureSchema, getDb, type Db, type Sql } from "@/lib/db";
import { normaliseName } from "@/lib/providers/leagues";
import { fetchFinalScores, type FinalScore } from "@/lib/providers/results";
import { settleKey } from "@/lib/engine/settle";

// The results ledger: what the desk published, and what actually happened.
// Only the ladder is stored (one row per matchday + target). Writes never
// update an existing row, so a slip cannot be quietly improved after kickoff.

export type SlipStatus = "pending" | "won" | "lost" | "partial";
export type LegStatus = "pending" | "won" | "lost" | "void";

export interface HistoryLeg {
  marketKey: string;
  selection: string;
  league: string;
  home: string;
  away: string;
  odds: number;
  probability: number;
  homeGoals: number | null;
  awayGoals: number | null;
  status: LegStatus;
}

export interface HistorySlip {
  id: number;
  date: string;
  target: number;
  achieved: number;
  legs: number;
  jointProbability: number;
  riskGrade: string | null;
  status: SlipStatus;
  settledAt: string | null;
  legsList: HistoryLeg[];
}

export interface HistoryDay {
  date: string;
  slips: HistorySlip[];
  legs: number;
  legsWon: number;
  legsLost: number;
  legsVoid: number;
  legsPending: number;
  rungsWon: number;
  rungsLost: number;
  rungsPending: number;
}

export interface HistoryPayload {
  configured: boolean;
  today: string;
  days: HistoryDay[];
  totals: {
    matchdays: number;
    slips: number;
    won: number;
    lost: number;
    pending: number;
    partial: number;
    legs: number;
    legsWon: number;
    legsLost: number;
    hitRate: number | null;
  };
}

const num = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));

function shift(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/* ------------------------------ team matching ----------------------------- */

function teamScore(a: string, b: string): number {
  const na = normaliseName(a);
  const nb = normaliseName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = na.split(" ").filter(Boolean);
  const tb = nb.split(" ").filter(Boolean);
  const shared = ta.filter((token) => tb.includes(token)).length;
  const base = shared / Math.max(ta.length, tb.length);
  // "Al Ittihad" vs "Al-Ittihad Jeddah" shares two of three tokens.
  return Math.min(1, base + (na.startsWith(nb) || nb.startsWith(na) ? 0.35 : 0));
}

export function findFinal(
  scores: FinalScore[],
  home: string,
  away: string,
): FinalScore | null {
  let best: { score: FinalScore; weight: number } | null = null;
  for (const score of scores) {
    const direct = teamScore(home, score.home) + teamScore(away, score.away);
    const swapped = teamScore(home, score.away) + teamScore(away, score.home);
    const weight = Math.max(direct, swapped);
    if (weight < 1.4) continue; // both sides must look like the same teams
    if (!best || weight > best.weight) best = { score, weight };
  }
  return best?.score ?? null;
}

/* -------------------------------- recording ------------------------------- */

export interface RecordResult {
  configured: boolean;
  date: string;
  recorded: number;
  alreadyStored: number;
  skippedReason?: string;
}

/**
 * Stores the ladder exactly as published for a matchday. Idempotent: once a
 * rung exists for the day it is never rewritten, so later recompiles with
 * drifted prices cannot change the historical record.
 */
export async function recordWithDb(db: Db, date: string, board: Board): Promise<RecordResult> {
  if (board.meta.source !== "LIVE_FEED") {
    return {
      configured: true,
      date,
      recorded: 0,
      alreadyStored: 0,
      skippedReason: `Board is ${board.meta.source}; only live matchdays are recorded`,
    };
  }
  if (board.slips.length === 0) {
    return { configured: true, date, recorded: 0, alreadyStored: 0, skippedReason: "No slips on this slate" };
  }

  await ensureSchema(db);
  const { sql } = db;

  const existing = await sql`select target from slips where matchday = ${date}`;
  const have = new Set(existing.map((row) => num(row.target)));
  let recorded = 0;

  for (const slip of board.slips) {
    if (have.has(slip.target)) continue;
    const inserted = await sql`
      insert into slips
        (matchday, target, achieved, style, legs, leagues, joint_probability, expected_return, risk_grade, sports_provider, odds_provider)
      values
        (${date}, ${slip.target}, ${slip.achieved}, ${slip.style}, ${slip.legs.length}, ${slip.leagues},
         ${Number(slip.jointProbability.toFixed(6))}, ${Number(slip.expectedReturn.toFixed(4))}, ${slip.riskGrade},
         ${board.meta.providerLabel}, ${board.meta.oddsProviderLabel})
      on conflict (matchday, target) do nothing
      returning id
    `;
    const row = inserted[0];
    if (!row) continue;
    const slipId = num(row.id);
    for (const leg of slip.legs) {
      await sql`
        insert into slip_legs
          (slip_id, matchday, fixture_id, league, home, away, market_key, selection, odds, probability)
        values
          (${slipId}, ${date}, ${leg.fixtureId}, ${leg.leagueName}, ${leg.home}, ${leg.away},
           ${leg.outcomeKey}, ${leg.selection}, ${leg.odds}, ${Number(leg.probability.toFixed(4))})
        on conflict (slip_id, fixture_id) do nothing
      `;
    }
    recorded += 1;
  }

  return { configured: true, date, recorded, alreadyStored: have.size };
}

/* -------------------------------- settlement ------------------------------ */

export interface SettleResult {
  configured: boolean;
  date: string;
  finals: number;
  legsSettled: number;
  slipsWon: number;
  slipsLost: number;
  slipsPartial: number;
  errors: string[];
}

async function refreshSlips(sql: Sql, slipIds: number[]): Promise<{ won: number; lost: number; partial: number }> {
  let won = 0;
  let lost = 0;
  let partial = 0;
  for (const id of slipIds) {
    const rows = await sql`select status, count(*)::int as n from slip_legs where slip_id = ${id} group by status`;
    const counts: Record<string, number> = {};
    for (const row of rows) counts[String(row.status)] = num(row.n);
    const pending = counts.pending ?? 0;
    const lostLegs = counts.lost ?? 0;
    const voidLegs = counts.void ?? 0;
    const allWon = lostLegs === 0 && pending === 0;

    let status: SlipStatus = "pending";
    if (lostLegs > 0) status = "lost";
    else if (allWon && voidLegs > 0) status = "partial";
    else if (allWon) status = "won";

    if (status === "pending") continue;
    await sql`
      update slips
         set status = ${status}, settled_at = coalesce(settled_at, now())
       where id = ${id}
    `;
    if (status === "won") won += 1;
    else if (status === "lost") lost += 1;
    else partial += 1;
  }
  return { won, lost, partial };
}

/** Grades every pending leg on a matchday against ESPN final scores. */
export async function settleWithDb(db: Db, date: string, scores: FinalScore[]): Promise<SettleResult> {
  const base: SettleResult = {
    configured: true,
    date,
    finals: scores.length,
    legsSettled: 0,
    slipsWon: 0,
    slipsLost: 0,
    slipsPartial: 0,
    errors: [],
  };
  await ensureSchema(db);
  const { sql } = db;

  const pending = await sql`
    select id, slip_id, home, away, market_key
      from slip_legs
     where matchday = ${date} and status = 'pending'
  `;
  if (pending.length === 0) {
    // Nothing to grade, but slips may still be open from a late finish.
    const open = await sql`select id from slips where matchday = ${date} and status = 'pending'`;
    const refreshed = await refreshSlips(sql, open.map((r) => num(r.id)));
    return { ...base, slipsWon: refreshed.won, slipsLost: refreshed.lost, slipsPartial: refreshed.partial };
  }

  const touched = new Set<number>();

  for (const row of pending) {
    const id = num(row.id);
    const final = findFinal(scores, String(row.home), String(row.away));
    if (!final) continue;
    const outcome = settleKey(String(row.market_key), final.homeGoals, final.awayGoals);
    const status: LegStatus = outcome === null ? "void" : outcome ? "won" : "lost";
    await sql`
      update slip_legs
         set home_goals = ${final.homeGoals}, away_goals = ${final.awayGoals}, status = ${status}
       where id = ${id}
    `;
    base.legsSettled += 1;
    touched.add(num(row.slip_id));
  }

  const refreshed = await refreshSlips(sql, [...touched]);
  base.slipsWon = refreshed.won;
  base.slipsLost = refreshed.lost;
  base.slipsPartial = refreshed.partial;
  return base;
}

/* ------------------------------ public wrappers ---------------------------- */

/** Records the ladder for a matchday if the live feed produced one. */
export async function recordMatchday(date: string, board: Board): Promise<RecordResult> {
  if (!dbConfigured()) {
    return { configured: false, date, recorded: 0, alreadyStored: 0, skippedReason: "No DATABASE_URL set" };
  }
  const db = getDb();
  if (!db) return { configured: false, date, recorded: 0, alreadyStored: 0, skippedReason: "No DATABASE_URL set" };
  return recordWithDb(db, date, board);
}

/** Grades every pending leg for a date against ESPN final scores. */
export async function settleMatchday(date: string): Promise<SettleResult> {
  const base: SettleResult = {
    configured: dbConfigured(),
    date,
    finals: 0,
    legsSettled: 0,
    slipsWon: 0,
    slipsLost: 0,
    slipsPartial: 0,
    errors: [],
  };
  if (!base.configured) return { ...base, errors: ["No DATABASE_URL set"] };
  const db = getDb();
  if (!db) return { ...base, errors: ["No DATABASE_URL set"] };
  await ensureSchema(db);

  const pending = await db.sql`
    select count(*)::int as n from slip_legs where matchday = ${date} and status = 'pending'
  `;
  if (num(pending[0]?.n) === 0) {
    return { ...base, errors: [] };
  }

  const { scores, errors } = await fetchFinalScores(date);
  const result = await settleWithDb(db, date, scores);
  return { ...result, errors };
}

/* --------------------------------- history -------------------------------- */

function emptyHistory(today: string, configured: boolean): HistoryPayload {
  return {
    configured,
    today,
    days: [],
    totals: {
      matchdays: 0,
      slips: 0,
      won: 0,
      lost: 0,
      pending: 0,
      partial: 0,
      legs: 0,
      legsWon: 0,
      legsLost: 0,
      hitRate: null,
    },
  };
}

export async function loadHistory(today: string, days = 21): Promise<HistoryPayload> {
  if (!dbConfigured()) return emptyHistory(today, false);
  const db: Db | null = getDb();
  if (!db) return emptyHistory(today, false);
  return historyWithDb(db, today, days);
}

export async function historyWithDb(db: Db, today: string, days = 21): Promise<HistoryPayload> {
  await ensureSchema(db);
  const { sql } = db;
  const from = shift(today, -Math.max(1, days));

  const slipRows = await sql`
    select id, matchday::text as matchday, target, achieved, legs, joint_probability, risk_grade, status, settled_at::text as settled_at
      from slips
     where matchday >= ${from}
     order by matchday desc, target asc
  `;
  if (slipRows.length === 0) return emptyHistory(today, true);

  const legRows = await sql`
    select slip_id, market_key, selection, league, home, away, odds, probability, home_goals, away_goals, status
      from slip_legs
     where matchday >= ${from}
     order by odds asc
  `;

  const legsBySlip = new Map<number, HistoryLeg[]>();
  for (const row of legRows) {
    const slipId = num(row.slip_id);
    const list = legsBySlip.get(slipId) ?? [];
    list.push({
      marketKey: String(row.market_key),
      selection: String(row.selection),
      league: String(row.league),
      home: String(row.home),
      away: String(row.away),
      odds: num(row.odds),
      probability: num(row.probability),
      homeGoals: row.home_goals === null ? null : num(row.home_goals),
      awayGoals: row.away_goals === null ? null : num(row.away_goals),
      status: String(row.status) as LegStatus,
    });
    legsBySlip.set(slipId, list);
  }

  const byDay = new Map<string, HistorySlip[]>();
  for (const row of slipRows) {
    const date = String(row.matchday);
    const slip: HistorySlip = {
      id: num(row.id),
      date,
      target: num(row.target),
      achieved: num(row.achieved),
      legs: num(row.legs),
      jointProbability: num(row.joint_probability),
      riskGrade: row.risk_grade ? String(row.risk_grade) : null,
      status: String(row.status) as SlipStatus,
      settledAt: row.settled_at ? String(row.settled_at) : null,
      legsList: legsBySlip.get(num(row.id)) ?? [],
    };
    const list = byDay.get(date) ?? [];
    list.push(slip);
    byDay.set(date, list);
  }

  const totals = {
    matchdays: byDay.size,
    slips: 0,
    won: 0,
    lost: 0,
    pending: 0,
    partial: 0,
    legs: 0,
    legsWon: 0,
    legsLost: 0,
    hitRate: null as number | null,
  };

  const historyDays: HistoryDay[] = [];
  for (const [date, slips] of [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0]))) {
    const day: HistoryDay = {
      date,
      slips,
      legs: 0,
      legsWon: 0,
      legsLost: 0,
      legsVoid: 0,
      legsPending: 0,
      rungsWon: 0,
      rungsLost: 0,
      rungsPending: 0,
    };
    for (const slip of slips) {
      totals.slips += 1;
      if (slip.status === "won") {
        totals.won += 1;
        day.rungsWon += 1;
      } else if (slip.status === "lost") {
        totals.lost += 1;
        day.rungsLost += 1;
      } else if (slip.status === "partial") {
        totals.partial += 1;
        day.rungsWon += 1;
      } else {
        totals.pending += 1;
        day.rungsPending += 1;
      }
      // A leg repeats across rungs, so count unique fixtures for the day.
      const seen = new Set<string>();
      for (const leg of slip.legsList) {
        const key = `${leg.home}|${leg.away}|${leg.marketKey}`;
        if (seen.has(key)) continue;
        seen.add(key);
        day.legs += 1;
        totals.legs += 1;
        if (leg.status === "won") {
          day.legsWon += 1;
          totals.legsWon += 1;
        } else if (leg.status === "lost") {
          day.legsLost += 1;
          totals.legsLost += 1;
        } else if (leg.status === "void") {
          day.legsVoid += 1;
        } else {
          day.legsPending += 1;
        }
      }
    }
    historyDays.push(day);
  }

  const gradedLegs = totals.legsWon + totals.legsLost;
  totals.hitRate = gradedLegs > 0 ? totals.legsWon / gradedLegs : null;

  return { configured: true, today , days: historyDays, totals };
}
