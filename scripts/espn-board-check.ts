// End-to-end board test with a stubbed ESPN network: proves the keyless feed is
// auto-selected, fixtures are mapped into the 2026-12-12 football slate, and the
// DraftKings prices reach the market book without any key.
import type { EspnOddsPayload, EspnScoreboardPayload, EspnStandingsPayload } from "@/lib/providers/espn";

const standings: EspnStandingsPayload = {
  children: [
    {
      standings: {
        entries: [
          ["Fulham", 14, 2, 7, 5, 15, 20],
          ["Brentford", 14, 5, 7, 2, 21, 17],
          ["Arsenal", 14, 9, 4, 1, 21, 11],
          ["Manchester City", 14, 8, 3, 3, 27, 17],
        ].map(([displayName, played, wins, ties, losses, gf, ga]) => ({
          team: { displayName: String(displayName) },
          stats: [
            { name: "gamesPlayed", value: Number(played) },
            { name: "wins", value: Number(wins) },
            { name: "ties", value: Number(ties) },
            { name: "losses", value: Number(losses) },
            { name: "pointsFor", value: Number(gf) },
            { name: "pointsAgainst", value: Number(ga) },
          ],
        })),
      },
    },
  ],
};

const scoreboard: EspnScoreboardPayload = {
  events: [
    {
      id: "401879206",
      date: "2026-12-12T15:00Z",
      competitions: [
        {
          venue: { fullName: "Craven Cottage" },
          status: { type: { state: "pre", completed: false } },
          competitors: [
            {
              homeAway: "home",
              form: "DDWWL",
              team: { displayName: "Fulham", abbreviation: "FUL" },
              records: [{ type: "total", summary: "2-7-5" }],
            },
            {
              homeAway: "away",
              form: "WDLDW",
              team: { displayName: "Brentford", abbreviation: "BRE" },
              records: [{ type: "total", summary: "5-7-2" }],
            },
          ],
        },
      ],
    },
    {
      // Tomorrow's game: must never leak into the 12 Dec board.
      id: "401879208",
      date: "2026-12-13T19:00Z",
      competitions: [
        {
          status: { type: { state: "pre", completed: false } },
          competitors: [
            {
              homeAway: "home",
              form: "WWWWW",
              team: { displayName: "Arsenal", abbreviation: "ARS" },
              records: [{ type: "total", summary: "9-4-1" }],
            },
            {
              homeAway: "away",
              form: "WWWWW",
              team: { displayName: "Chelsea", abbreviation: "CHE" },
              records: [{ type: "total", summary: "6-5-3" }],
            },
          ],
        },
      ],
    },
    {
      id: "401879207",
      date: "2026-12-12T17:30Z",
      competitions: [
        {
          venue: { fullName: "Emirates Stadium" },
          status: { type: { state: "pre", completed: false } },
          competitors: [
            {
              homeAway: "home",
              form: "WWWDW",
              team: { displayName: "Arsenal", abbreviation: "ARS" },
              records: [{ type: "total", summary: "9-4-1" }],
            },
            {
              homeAway: "away",
              form: "WWDLW",
              team: { displayName: "Manchester City", abbreviation: "MNC" },
              records: [{ type: "total", summary: "8-3-3" }],
            },
          ],
        },
      ],
    },
  ],
};

const odds: EspnOddsPayload = {
  items: [
    {
      provider: { name: "DraftKings" },
      overUnder: 2.5,
      overOdds: -135,
      underOdds: 105,
      homeTeamOdds: { current: { moneyLine: { decimal: 3.0 } } },
      awayTeamOdds: { current: { moneyLine: { decimal: 2.3 } } },
      drawOdds: { moneyLine: 255 },
      current: {
        over: { decimal: 1.74 },
        under: { decimal: 2.05 },
        draw: { decimal: 3.55 },
        total: { alternateDisplayValue: "2.5" },
      },
    },
  ],
};

function json(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
}

const calls: string[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  calls.push(url);
  if (url.includes("/standings")) {
    return json(url.includes("eng.1") ? standings : { children: [] });
  }
  if (url.includes("/scoreboard")) {
    return json(url.includes("eng.1") && url.includes("20261212") ? scoreboard : { events: [] });
  }
  if (url.includes("/odds")) {
    return json(url.includes("401879206") ? odds : { items: [] });
  }
  return json({});
}) as typeof fetch;

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL  ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`ok    ${message}`);
  }
}

async function main() {
  const { getBoard } = await import("@/lib/engine/board");
  const board = await getBoard({ date: "2026-12-12" });

  assert(board.meta.source === "LIVE_FEED", `auto mode resolves to a live feed (${board.meta.source})`);
  assert(board.meta.providerId === "espn", `provider is ESPN keyless (${board.meta.providerId})`);
  assert(board.meta.oddsProviderId === "espn", `odds follow the keyless ESPN book (${board.meta.oddsProviderId})`);
  assert(board.meta.error === null, "no feed error on the keyless path");
  assert(board.fixtures.length === 2, `two fixtures on the stubbed slate (${board.fixtures.length})`);
  assert(
    board.fixtures.some((f) => f.home.name === "Fulham" && f.away.name === "Brentford"),
    "Fulham v Brentford mapped from ESPN",
  );
  assert(
    board.fixtures.every((f) => new Date(f.kickoff).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" }) === "2026-12-12"),
    "no next-day fixture leaks into the matchday",
  );
  assert(
    board.fixtures.every((f) => f.leagueId === "epl"),
    "leagues resolved to our EPL id, not a cross-division bucket",
  );

  const fulham = board.fixtures.find((f) => f.home.name === "Fulham");
  assert(Boolean(fulham?.venue?.includes("Craven Cottage")), "venue carried from ESPN");
  assert(
    (fulham?.homeForm?.results ?? []).join("") === "LWWDD",
    `Fulham's ESPN form reaches the fixture (${(fulham?.homeForm?.results ?? []).join("")})`,
  );

  const liveNote = board.meta.notes.find((n) => n.includes("live prices"));
  assert(Boolean(liveNote), `live price note present (${liveNote ?? "none"})`);
  assert(
    board.meta.notes.some((n) => n.includes("Football only")),
    "football-only note present",
  );
  assert(
    calls.some((u) => u.includes("site.api.espn.com")) && calls.some((u) => u.includes("sports.core.api.espn.com")),
    "both ESPN hosts were called",
  );
  assert(
    !calls.some((u) => /tennis|basketball|nfl|atp|wta/i.test(u)),
    "no non-football ESPN feeds touched",
  );
  assert(
    board.meta.notes.some((n) => n.includes("Thin slate")),
    "thin slate is called out instead of faking a ladder",
  );

  // And the ladder still works whenever the slate is big enough.
  const demo = await getBoard({ date: "2026-12-12", sportsProvider: "demo" });
  assert(demo.slips.length >= 3, `demo ladder compiles (${demo.slips.length} slips)`);
  assert(Math.max(...demo.slips.map((s) => s.target)) >= 200, "demo ladder reaches 200x");

  console.log(`\n${board.meta.source} · ${board.meta.fixtures} fixtures · ${board.meta.picks} picks · odds: ${board.meta.oddsProviderLabel}`);
  console.log(process.exitCode ? "ESPN board test FAILED" : "ESPN board test passed");
  globalThis.fetch = realFetch;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
