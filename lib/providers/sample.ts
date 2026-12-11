import type { ProviderContext, SportsFeed, SportsProvider } from "@/lib/providers/types";
import { buildFixtures } from "@/lib/data/fixtures";
import { LEAGUE_BY_ID, TEAMS } from "@/lib/data/leagues";
import { round } from "@/lib/model/rng";

// An offline payload that mirrors the API-Football response shape. It lets the
// live pipeline (mapping, ratings, odds merge, status) run without a key or
// outbound network, and doubles as a fixture for adapter tests.
export const sampleSportsProvider: SportsProvider = {
  id: "sample",
  label: "Sample payload",
  live: false,
  requiresKey: false,
  async fetch(ctx: ProviderContext): Promise<SportsFeed> {
    const fixtures = buildFixtures(ctx.date).slice(0, 24);
    const leagueIds = [...new Set(fixtures.map((f) => f.leagueId))];
    const tables = leagueIds.map((leagueId) => {
      const league = LEAGUE_BY_ID.get(leagueId);
      const rows = TEAMS.filter((t) => t.leagueId === leagueId).map((t) => {
        const played = 14;
        const gf = Math.round(t.attack * (league?.avgHome ?? 1.45) * 1.55 * played * 0.5);
        const ga = Math.round(t.defence * (league?.avgAway ?? 1.2) * 1.55 * played * 0.5);
        return {
          teamName: t.name,
          played,
          wins: Math.round(played * 0.45),
          draws: Math.round(played * 0.25),
          losses: 0,
          goalsFor: gf,
          goalsAgainst: ga,
          form: ["W", "D", "L", "W", "W"].slice(0, 5) as ("W" | "D" | "L")[],
        };
      });
      for (const row of rows) row.losses = row.played - row.wins - row.draws;
      return { leagueKey: leagueId, leagueName: league?.name ?? leagueId, teams: rows };
    });

    return {
      providerId: "sample",
      providerLabel: "Sample payload",
      live: false,
      fixtures: fixtures.map((f) => ({
        externalId: `sample-${f.id}`,
        kickoffISO: f.kickoff,
        leagueKey: f.leagueId,
        leagueName: f.leagueName,
        country: f.country,
        home: { name: f.home.name },
        away: { name: f.away.name },
        venue: `Sample Stadium ${round(f.lambdaHome + f.lambdaAway, 1)}`,
      })),
      tables,
      fetchedAt: new Date().toISOString(),
      notes: [
        "Sample payload in the API-Football schema — no network call was made.",
        "Real boards use the keyless ESPN feed by default; this payload only exercises the mapping layer.",
      ],
    };
  },
};
