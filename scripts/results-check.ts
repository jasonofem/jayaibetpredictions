import { PGlite } from "@electric-sql/pglite";
import { makeSql, type Db } from "@/lib/db";
import { recordWithDb, settleWithDb, historyWithDb } from "@/lib/results/store";
import { getBoard } from "@/lib/engine/board";
import type { Board } from "@/lib/types";
import type { FinalScore } from "@/lib/providers/results";

// Exercises the results ledger end-to-end against a real Postgres (PGlite, the
// same engine as Neon) with no network and no credentials.
async function main(): Promise<void> {
  const pg = new PGlite();
  const db: Db = {
    sql: makeSql(async (text, params) => {
      const result = await pg.query(text, params as unknown[]);
      return result.rows as Record<string, unknown>[];
    }),
    raw: async (text, params = []) => {
      const result = await pg.query(text, params as unknown[]);
      return result.rows as Record<string, unknown>[];
    },
  };

  const demo = await getBoard({ date: "2026-12-11", sportsProvider: "demo" });
  const board: Board = { ...demo, meta: { ...demo.meta, source: "LIVE_FEED" } };
  const date = board.meta.date;
  console.log(`board: ${board.slips.length} slips · ${board.meta.fixtures} fixtures`);

  // First write stores every rung.
  const first = await recordWithDb(db, date, board);
  console.log(`record #1: recorded=${first.recorded} stored=${first.alreadyStored}`);

  // Second write must not touch the existing rows.
  const second = await recordWithDb(db, date, board);
  const slipCount = await db.raw("select count(*)::int as n from slips");
  const legCount = await db.raw("select count(*)::int as n from slip_legs");
  console.log(`record #2: recorded=${second.recorded} · rows slips=${slipCount[0].n} legs=${legCount[0].n}`);

  // Feed a known scoreline for every fixture on the card.
  const homes = new Set<string>();
  for (const slip of board.slips) for (const leg of slip.legs) homes.add(`${leg.home}|${leg.away}`);
  const finals: FinalScore[] = [...homes].map((key, index) => {
    const [home, away] = key.split("|");
    // Alternate 2-1 and 0-0 so both winning and losing legs are exercised.
    return index % 2 === 0
      ? { home, away, homeGoals: 2, awayGoals: 1, completed: true }
      : { home, away, homeGoals: 0, awayGoals: 0, completed: true };
  });

  const settled = await settleWithDb(db, date, finals);
  console.log(
    `settle: finals=${settled.finals} legs=${settled.legsSettled} won=${settled.slipsWon} lost=${settled.slipsLost} partial=${settled.slipsPartial}`,
  );

  const history = await historyWithDb(db, date, 21);
  const day = history.days[0];
  console.log(
    `history: days=${history.days.length} rungs=${history.totals.slips} won=${history.totals.won} lost=${history.totals.lost} pending=${history.totals.pending} legs=${history.totals.legs} hitRate=${history.totals.hitRate?.toFixed(3)}`,
  );

  // A second settle pass with the same scores must not change any status.
  const repeat = await settleWithDb(db, date, finals);
  console.log(`settle again: legs=${repeat.legsSettled} (expect 0)`);

  // Assertions: the ledger stores what was published and grades every leg.
  const problems: string[] = [];
  if (first.recorded !== board.slips.length) problems.push("first record missed rungs");
  if (second.recorded !== 0) problems.push("second record rewrote rungs");
  if (Number(slipCount[0].n) !== board.slips.length) problems.push("slip row count mismatch");
  if (settled.legsSettled === 0) problems.push("no legs settled");
  if (history.totals.pending !== 0) problems.push("slips left pending after every fixture finished");
  if (repeat.legsSettled !== 0) problems.push("re-settle touched settled legs");
  if (history.totals.hitRate === null) problems.push("no hit rate computed");
  const sample = day?.slips[0];
  if (sample && sample.legsList.some((l) => l.status === "pending")) problems.push("sample slip has pending legs");
  const graded = day?.slips.flatMap((s) => s.legsList).filter((l) => l.status === "won" || l.status === "lost") ?? [];
  if (graded.length === 0) problems.push("no graded legs");

  if (problems.length > 0) {
    console.error(`\nresults check FAILED:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nresults ledger check passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
