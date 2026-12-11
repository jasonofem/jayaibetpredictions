// Offline contract test for the ESPN adapter. Network egress is blocked in this
// sandbox, so the payload shapes below are trimmed copies of live ESPN responses
// (eng.1 standings + Fulham v Brentford scoreboard + DraftKings odds).
import {
  americanToDecimal,
  applyEspnForm,
  espnSlugForLeague,
  parseEspnOdds,
  parseEspnScoreboard,
  parseEspnStandings,
} from "@/lib/providers/espn";
import type {
  EspnOddsPayload,
  EspnScoreboardPayload,
  EspnStandingsPayload,
} from "@/lib/providers/espn";
import type { OddsQuote } from "@/lib/providers/types";

const standings: EspnStandingsPayload = {
  children: [
    {
      standings: {
        entries: [
          {
            team: { displayName: "Arsenal" },
            stats: [
              { name: "gamesPlayed", value: 14 },
              { name: "wins", value: 9 },
              { name: "ties", value: 4 },
              { name: "losses", value: 1 },
              { name: "pointsFor", value: 21 },
              { name: "pointsAgainst", value: 11 },
              { name: "overall", displayValue: "9-4-1" },
            ],
          },
          {
            team: { displayName: "Manchester City" },
            stats: [
              { name: "gamesPlayed", value: 14 },
              { name: "wins", value: 8 },
              { name: "ties", value: 3 },
              { name: "losses", value: 3 },
              { name: "pointsFor", value: 27 },
              { name: "pointsAgainst", value: 17 },
              { name: "overall", displayValue: "8-3-3" },
            ],
          },
          {
            team: { displayName: "Liverpool" },
            stats: [
              { name: "gamesPlayed", value: 14 },
              { name: "wins", value: 7 },
              { name: "ties", value: 4 },
              { name: "losses", value: 3 },
              { name: "pointsFor", value: 22 },
              { name: "pointsAgainst", value: 16 },
            ],
          },
          {
            team: { displayName: "Fulham" },
            stats: [
              { name: "gamesPlayed", value: 14 },
              { name: "wins", value: 2 },
              { name: "ties", value: 7 },
              { name: "losses", value: 5 },
              { name: "pointsFor", value: 15 },
              { name: "pointsAgainst", value: 20 },
            ],
          },
          {
            team: { displayName: "Chelsea" },
            stats: [
              { name: "gamesPlayed", value: 14 },
              { name: "wins", value: 6 },
              { name: "ties", value: 5 },
              { name: "losses", value: 3 },
              { name: "pointsFor", value: 24 },
              { name: "pointsAgainst", value: 18 },
            ],
          },
        ],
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
      id: "401879999",
      date: "2026-12-11T20:00Z",
      competitions: [
        {
          status: { type: { state: "post", completed: true } },
          competitors: [],
        },
      ],
    },
  ],
};

const odds: EspnOddsPayload = {
  items: [
    {
      provider: { name: "Bet 365" },
      awayTeamOdds: { odds: { value: 2.25 } },
      homeTeamOdds: { odds: { value: 3.1 } },
      drawOdds: { value: 3.5 },
    },
    {
      provider: { name: "DraftKings" },
      overUnder: 2.5,
      overOdds: -135,
      underOdds: 105,
      homeTeamOdds: {
        moneyLine: 200,
        current: { moneyLine: { decimal: 3.0, american: "+200", value: 3.0 } },
      },
      awayTeamOdds: {
        moneyLine: 130,
        current: { moneyLine: { decimal: 2.3, american: "+130", value: 2.3 } },
      },
      drawOdds: { moneyLine: 255 },
      current: {
        over: { decimal: 1.74, value: 1.74 },
        under: { decimal: 2.05, value: 2.05 },
        draw: { value: 3.55, decimal: 3.55 },
        total: { alternateDisplayValue: "2.5" },
      },
    },
  ],
};

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL  ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`ok    ${message}`);
  }
}

function main() {
  const table = parseEspnStandings(standings, "epl", "Premier League");
  assert(Boolean(table), "standings parse returns a table");
  const arsenal = table?.teams.find((t) => t.teamName === "Arsenal");
  assert(arsenal?.played === 14, "Arsenal played 14");
  assert(arsenal?.goalsFor === 21 && arsenal?.goalsAgainst === 11, "Arsenal GF/GA = 21/11");
  assert(arsenal?.wins === 9 && arsenal?.draws === 4 && arsenal?.losses === 1, "Arsenal W/D/L = 9/4/1");
  assert((arsenal?.form ?? []).length === 0, "standings alone carry no form sequence");

  const parsed = parseEspnScoreboard(scoreboard, { slug: "eng.1", leagueId: "epl" });
  assert(parsed.fixtures.length === 1, "completed fixtures are filtered out");
  const fixture = parsed.fixtures[0];
  assert(fixture.home.name === "Fulham" && fixture.away.name === "Brentford", "home/away orientation kept");
  assert(fixture.venue === "Craven Cottage", "venue carried through");
  assert(fixture.kickoffISO === "2026-12-12T15:00Z", "UTC kickoff preserved for Lagos conversion");
  assert(parsed.form["fulham"]?.join("") === "LWWDD", "Fulham form stored newest-first");
  if (table) applyEspnForm(table, parsed.form);
  assert(
    table?.teams.find((t) => t.teamName === "Fulham")?.form.join("") === "LWWDD",
    "scoreboard form merges into the league table",
  );

  const quotes: OddsQuote[] = parseEspnOdds(odds, "Fulham", "Brentford");
  const price = (key: string) => quotes.find((q) => q.marketKey === key)?.price;
  assert(quotes.length === 5, "DraftKings item yields 1X2 + O/U 2.5");
  assert(price("1x2:H") === 3.0, "home 3.00");
  assert(price("1x2:D") === 3.55, "draw 3.55 (from decimal, not +255)");
  assert(price("1x2:A") === 2.3, "away 2.30");
  assert(price("ou:2.5:O") === 1.74 && price("ou:2.5:U") === 2.05, "over/under 2.5 priced");
  assert(quotes.every((q) => q.homeKey === "fulham" && q.awayKey === "brentford"), "quote keys normalised");
  assert(quotes.every((q) => q.bookmaker === "DraftKings"), "DraftKings preferred over Bet365");

  assert(americanToDecimal(130) === 2.3, "+130 -> 2.30");
  assert(americanToDecimal(-165) === 1.61, "-165 -> 1.61");
  assert(espnSlugForLeague("epl") === "eng.1", "league slug lookup");
  assert(espnSlugForLeague("npfl") === undefined, "unmapped league returns undefined");

  console.log(process.exitCode ? "\nESPN contract test FAILED" : "\nESPN contract test passed");
}

main();
