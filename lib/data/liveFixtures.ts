import type { Fixture, League, ResultChar, Team, TeamForm } from "@/lib/types";
import type { FeedLeagueTable, FeedTeamRecord, OddsFeed, SportsFeed } from "@/lib/providers/types";
import { LEAGUE_BY_ID, TEAMS } from "@/lib/data/leagues";
import { buildFixture, buildForm } from "@/lib/data/fixtures";
import { normaliseName, resolveTeam } from "@/lib/providers/leagues";
import { clamp, round } from "@/lib/model/rng";

const MAX_LIVE_FIXTURES = 40;

const FALLBACK_LEAGUE: League = {
  id: "international",
  name: "International",
  country: "World",
  code: "INT",
  avgHome: 1.45,
  avgAway: 1.2,
  homeEdge: 1.05,
  volatility: 0.42,
  teamIds: [],
};

function mean(values: number[]): number {
  if (values.length === 0) return 1;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function shortCode(name: string): string {
  const words = name
    .replace(/[^A-Za-z ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "??";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function buildTableIndex(feed: SportsFeed): Map<string, FeedLeagueTable> {
  const map = new Map<string, FeedLeagueTable>();
  for (const table of feed.tables) map.set(table.leagueKey, table);
  return map;
}

function recordFor(table: FeedLeagueTable | undefined, teamName: string): FeedTeamRecord | undefined {
  if (!table) return undefined;
  const key = normaliseName(teamName);
  return table.teams.find((t) => normaliseName(t.teamName) === key);
}

function formFromRecord(record: FeedTeamRecord, team: Team, date: string): TeamForm {
  const played = Math.max(1, record.played);
  const results: ResultChar[] =
    record.form.length >= 3
      ? record.form.slice(0, 5)
      : Array.from({ length: 5 }, (_, i) =>
          i < 2 ? "W" : i < 3 ? "D" : "L",
        );
  const points = results.reduce((acc, r) => acc + (r === "W" ? 3 : r === "D" ? 1 : 0), 0);
  const ppg = points / Math.max(1, results.length);
  const gfPerGame = record.goalsFor / played;
  const gaPerGame = record.goalsAgainst / played;
  return {
    teamId: team.id,
    results,
    pointsPerGame: round(ppg, 2),
    goalsFor: Math.round(gfPerGame * 5),
    goalsAgainst: Math.round(gaPerGame * 5),
    xgFor: round(gfPerGame, 2),
    xgAgainst: round(gaPerGame, 2),
    attackMod: round(0.94 + (ppg / 3) * 0.12, 3),
    defenceMod: round(1.05 - (ppg / 3) * 0.1, 3),
  };
}

function ratingFromTable(
  team: Team,
  record: FeedTeamRecord | undefined,
  table: FeedLeagueTable | undefined,
): Team {
  if (!record || !table || record.played < 3) {
    return {
      ...team,
      attack: team.attack * 0.92 + 0.08,
      defence: team.defence * 0.92 + 0.08,
    };
  }
  const perGameFor = record.goalsFor / record.played;
  const perGameAgainst = record.goalsAgainst / record.played;
  const leagueAvgFor = mean(table.teams.map((t) => t.goalsFor / Math.max(1, t.played)));
  const leagueAvgAgainst = mean(table.teams.map((t) => t.goalsAgainst / Math.max(1, t.played)));
  const attack = clamp(perGameFor / Math.max(0.35, leagueAvgFor), 0.45, 2.1);
  const defence = clamp(perGameAgainst / Math.max(0.35, leagueAvgAgainst), 0.45, 2.1);
  const blendedAttack = clamp(team.attack * 0.55 + attack * 0.45, 0.55, 1.9);
  const blendedDefence = clamp(team.defence * 0.55 + defence * 0.45, 0.55, 1.9);
  return {
    ...team,
    attack: round(blendedAttack, 3),
    defence: round(blendedDefence, 3),
    rating: Math.round(clamp(50 + 34 * (blendedAttack - blendedDefence) + 12, 40, 96)),
  };
}

function resolveLiveTeam(
  name: string,
  leagueId: string,
  table: FeedLeagueTable | undefined,
): Team {
  const known = resolveTeam(name);
  const base: Team =
    known ?? {
      id: `live-${leagueId}-${normaliseName(name).replace(/\s+/g, "-")}`,
      name,
      short: shortCode(name),
      leagueId,
      attack: 1,
      defence: 1,
      rating: 70,
    };
  return ratingFromTable(base, recordFor(table, name), table);
}

function kickoffLabel(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Lagos",
    });
  } catch {
    return "15:00";
  }
}

function watDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  } catch {
    return iso.slice(0, 10);
  }
}

function bookFor(odds: OddsFeed | null): "sportybet" | "external" {
  return odds?.providerId === "sportybet" ? "sportybet" : "external";
}

export interface LiveBuildResult {
  fixtures: Fixture[];
  skipped: number;
  usedTeams: number;
  liveOddsLegs: number;
}

export function buildLiveFixtures(
  feed: SportsFeed,
  odds: OddsFeed | null,
  date: string,
): LiveBuildResult {
  const tables = buildTableIndex(feed);
  const oddsIndex = new Map<string, Record<string, number>>();
  if (odds) {
    for (const quote of odds.quotes) {
      const homeTeam = resolveTeam(quote.homeKey) ?? TEAMS.find((t) => normaliseName(t.name) === quote.homeKey);
      const awayTeam = resolveTeam(quote.awayKey) ?? TEAMS.find((t) => normaliseName(t.name) === quote.awayKey);
      if (!homeTeam || !awayTeam) continue;
      const key = `${homeTeam.id}|${awayTeam.id}`;
      const entry = oddsIndex.get(key) ?? {};
      entry[quote.marketKey] = quote.price;
      oddsIndex.set(key, entry);
    }
  }

  const fixtures: Fixture[] = [];
  let skipped = 0;
  let liveOddsLegs = 0;

  const candidates = feed.fixtures
    // Only the fixtures that actually fall on this WAT matchday.
    .filter((f) => watDate(f.kickoffISO) === date)
    .sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO));

  for (const raw of candidates) {
    const league = LEAGUE_BY_ID.get(raw.leagueKey) ?? (raw.leagueKey ? null : FALLBACK_LEAGUE);
    if (!league) {
      skipped += 1;
      continue;
    }
    const table = tables.get(league.id);
    const home = resolveLiveTeam(raw.home.name, league.id, table);
    const away = resolveLiveTeam(raw.away.name, league.id, table);
    if (home.id === away.id) {
      skipped += 1;
      continue;
    }
    const homeRecord = recordFor(table, raw.home.name);
    const awayRecord = recordFor(table, raw.away.name);
    const homeForm = homeRecord ? formFromRecord(homeRecord, home, date) : buildForm(home, date);
    const awayForm = awayRecord ? formFromRecord(awayRecord, away, date) : buildForm(away, date);

    const overrides = oddsIndex.get(`${home.id}|${away.id}`);
    if (overrides) liveOddsLegs += Object.keys(overrides).length;

    fixtures.push(
      buildFixture({
        league,
        home,
        away,
        date,
        kickoff: kickoffLabel(raw.kickoffISO),
        kickoffISO: raw.kickoffISO,
        index: fixtures.length,
        homeForm,
        awayForm,
        oddsOverrides: overrides,
        oddsBook: bookFor(odds),
        venue: raw.venue,
      }),
    );
    if (fixtures.length >= MAX_LIVE_FIXTURES) break;
  }

  return {
    fixtures,
    skipped,
    usedTeams: new Set(fixtures.flatMap((f) => [f.home.id, f.away.id])).size,
    liveOddsLegs,
  };
}
