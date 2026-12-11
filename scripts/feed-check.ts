process.env.SPORTS_API_BASE_URL = "http://127.0.0.1:4001";
process.env.ODDS_API_BASE_URL = "http://127.0.0.1:4001/v4";
process.env.SPORTYBET_API_BASE_URL = "http://127.0.0.1:4001/api/ng/factsCenter";

import { getBoard } from "@/lib/engine/board";

async function run(label: string, req: Parameters<typeof getBoard>[0]) {
  const board = await getBoard(req);
  const liveOdds = board.fixtures.flatMap((f) => f.markets).filter((m) => m.oddsSource === "live").length;
  console.log(
    `\n[${label}]`,
    board.meta.source,
    `| ${board.meta.providerLabel}`,
    `| odds ${board.meta.oddsProviderLabel}`,
    `| fixtures ${board.meta.fixtures} | picks ${board.meta.picks} | livePrices ${liveOdds}`,
  );
  console.log("  fallback", board.meta.fallback, "error", board.meta.error);
  console.log("  leagues", board.leagueSummary.map((l) => `${l.code}:${l.fixtures}`).join(" "));
  console.log("  sample", board.fixtures.slice(0, 3).map((f) => `${f.kickoffLabel} ${f.home.name} v ${f.away.name} (${f.lambdaHome}-${f.lambdaAway})`).join(" | "));
  if (board.fixtures[0]) {
    const m = board.fixtures[0].markets.find((x) => x.key === "1x2:H");
    console.log("  1X2 H:", m?.odds, m?.probability.toFixed(3), m?.oddsSource, "venue", board.fixtures[0].venue);
  }
  console.log("  notes", board.meta.notes.slice(0, 3));
}

async function main() {
  await run("api-football + model odds", { date: "2026-12-11", sportsProvider: "api-football", sportsApiKey: "test-key" });
  await run("api-football + odds api", { date: "2026-12-11", sportsProvider: "api-football", sportsApiKey: "test-key", oddsProvider: "the-odds-api", oddsApiKey: "test-odds" });
  await run("sportybet direct", { date: "2026-12-11", sportsProvider: "sportybet", oddsProvider: "sportybet" });
  await run("sample payload", { date: "2026-12-11", sportsProvider: "sample" });
  await run("demo", { date: "2026-12-11" });
}

main();
