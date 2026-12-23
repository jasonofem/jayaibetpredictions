import type {
  FeedFixture,
  FeedLeagueTable,
  FeedTeamRecord,
  ProviderContext,
  SportsFeed,
  SportsProvider,
} from "@/lib/providers/types";
import { emptyDay, FeedError, fetchJson, seasonFor } from "@/lib/providers/http";
import { PROVIDER_LEAGUES, resolveLeague } from "@/lib/providers/leagues";

const DEFAULT_BASE = "https://v3.football.api-sports.io";
const MAX_FIXTURES = 44;

interface ApiFixture {
  fixture: { id: number; date: string; venue?: { name?: string } };
  league: { id: number; name: string; country: string };
  teams: { home: { name: string; logo?: string }; away: { name: string; logo?: string } };
}

interface ApiStandingRow {
  rank?: number;
  team: { name: string };
  all: {
    played?: number;
    win?: number;
    draw?: number;
    lose?: number;
    goals?: { for?: number; against?: number };
  };
  form?: string;
}

interface ApiStandingsResponse {
  response: {
    league: {
      id: number;
      name: string;
      country: string;
      standings: ApiStandingRow[][];
    };
  }[];
}

interface ApiFixturesResponse {
  errors?: unknown;
  response: ApiFixture[];
}

function baseUrl(): string {
  return (process.env.SPORTS_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

function headers(key: string, hostOverride?: string): Record<string, string> {
  const host = hostOverride || process.env.SPORTS_API_HOST;
  if (host && host.length > 0) {
    return { "x-rapidapi-key": key, "x-rapidapi-host": host };
  }
  return { "x-apisports-key": key };
}

function formToResults(form?: string): FeedTeamRecord["form"] {
  if (!form) return [];
  return form
    .toUpperCase()
    .replace(/[^WDL]/g, "")
    .split("")
    .slice(-5)
    .reverse()
    .map((c) => c as "W" | "D" | "L");
}

function parseTables(leagueId: string, payload: ApiStandingsResponse): FeedLeagueTable | null {
  const league = payload.response?.[0]?.league;
  const rows = league?.standings?.[0] ?? [];
  if (!league || rows.length === 0) return null;
  const teams: FeedTeamRecord[] = rows
    .map((row) => {
      const played = row.all?.played ?? 0;
      return {
        teamName: row.team?.name ?? "",
        played,
        wins: row.all?.win ?? 0,
        draws: row.all?.draw ?? 0,
        losses: row.all?.lose ?? 0,
        goalsFor: row.all?.goals?.for ?? 0,
        goalsAgainst: row.all?.goals?.against ?? 0,
        form: formToResults(row.form),
      };
    })
    .filter((t) => t.teamName && t.played > 0);
  if (teams.length < 4) return null;
  return { leagueKey: leagueId, leagueName: league.name, teams };
}

export const apiFootballSportsProvider: SportsProvider = {
  id: "api-football",
  label: "API-Football",
  live: true,
  requiresKey: true,
  async fetch(ctx: ProviderContext): Promise<SportsFeed> {
    const key = ctx.keys.sportsApiKey?.trim();
    if (!key) throw new FeedError("Add an API-Football key to unlock the live sports feed");

    const url = `${baseUrl()}/fixtures?date=${encodeURIComponent(ctx.date)}&timezone=Africa%2FLagos`;
    const payload = await fetchJson<ApiFixturesResponse>(url, { headers: headers(key) });

    const fixtures: FeedFixture[] = [];
    for (const item of payload.response ?? []) {
      const leagueKey = resolveLeague(item.league?.name ?? "", item.league?.country ?? "", item.league?.id);
      if (!leagueKey) continue;
      if (!item.teams?.home?.name || !item.teams?.away?.name) continue;
      fixtures.push({
        externalId: String(item.fixture?.id ?? `${leagueKey}-${item.teams.home.name}-${item.teams.away.name}`),
        kickoffISO: item.fixture?.date ?? `${ctx.date}T15:00:00+01:00`,
        leagueKey,
        leagueName: item.league.name,
        country: item.league.country,
        home: { name: item.teams.home.name, logo: item.teams.home.logo },
        away: { name: item.teams.away.name, logo: item.teams.away.logo },
        venue: item.fixture?.venue?.name,
      });
    }

    if (fixtures.length === 0) {
      throw emptyDay(
        `No fixtures in the covered leagues for ${ctx.date}. The live feed answered, but the date is empty or the leagues are out of season`,
      );
    }

    // One standings call per league present keeps us inside free-tier quotas.
    const leagueIds = [...new Set(fixtures.map((f) => f.leagueKey))];
    const season = seasonFor(ctx.date);
    const tables: FeedLeagueTable[] = [];
    const notes: string[] = [];
    await Promise.all(
      leagueIds.map(async (leagueId) => {
        const providerLeague = PROVIDER_LEAGUES.find((l) => l.leagueId === leagueId);
        const ids = providerLeague?.apiFootball ?? [];
        for (const id of ids) {
          try {
            const standings = await fetchJson<ApiStandingsResponse>(
              `${baseUrl()}/standings?league=${id}&season=${season}`,
              { headers: headers(key, ctx.keys.sportsHost) },
            );
            const table = parseTables(leagueId, standings);
            if (table) {
              tables.push(table);
              break;
            }
          } catch (error) {
            notes.push(
              `${leagueId} standings unavailable: ${error instanceof Error ? error.message : "unknown error"}`,
            );
          }
        }
      }),
    );

    const trimmed = fixtures
      .sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO))
      .slice(0, MAX_FIXTURES);
    if (fixtures.length > MAX_FIXTURES) {
      notes.push(`Showing the first ${MAX_FIXTURES} of ${fixtures.length} fixtures in covered leagues.`);
    }

    return {
      providerId: "api-football",
      providerLabel: "API-Football",
      live: true,
      fixtures: trimmed,
      tables,
      fetchedAt: new Date().toISOString(),
      notes,
    };
  },
};
