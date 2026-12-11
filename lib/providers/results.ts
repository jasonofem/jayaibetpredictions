import { ESPN_LEAGUES } from "@/lib/providers/espn";
import { fetchJson } from "@/lib/providers/http";

// Final scores for grading the published ladder. The board is built from ESPN's
// keyless football feed, so results come from the same source: no second vendor,
// no key, and the team names line up with the ones already stored on each leg.

export interface FinalScore {
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  completed: boolean;
}

interface EspnResultCompetitor {
  homeAway?: "home" | "away";
  score?: string;
  shootoutScore?: string;
  team?: { displayName?: string; shortDisplayName?: string };
}

interface EspnResultEvent {
  date?: string;
  competitions?: {
    status?: { type?: { state?: string; completed?: boolean } };
    competitors?: EspnResultCompetitor[];
  }[];
}

interface EspnResultPayload {
  events?: EspnResultEvent[];
}

const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map<string, { at: number; scores: FinalScore[] }>();

function shift(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function espnDate(date: string): string {
  return date.replace(/-/g, "");
}

function toScore(value: string | undefined): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseEspnResults(payload: EspnResultPayload): FinalScore[] {
  const out: FinalScore[] = [];
  for (const event of payload.events ?? []) {
    const competition = event.competitions?.[0];
    if (!competition) continue;
    const status = competition.status?.type;
    if (status?.state !== "post" && !status?.completed) continue;
    const competitors = competition.competitors ?? [];
    const home = competitors.find((c) => c.homeAway === "home");
    const away = competitors.find((c) => c.homeAway === "away");
    if (!home || !away) continue;
    const homeName = home.team?.displayName ?? home.team?.shortDisplayName;
    const awayName = away.team?.displayName ?? away.team?.shortDisplayName;
    if (!homeName || !awayName) continue;
    const homeGoals = toScore(home.score);
    const awayGoals = toScore(away.score);
    if (homeGoals === null || awayGoals === null) continue;
    out.push({ home: homeName, away: awayName, homeGoals, awayGoals, completed: true });
  }
  return out;
}

function seasonFor(date: string): number {
  // ESPN's season labels follow the European calendar: Jul 2026 → season 2027.
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return month >= 7 ? year + 1 : year;
}

/**
 * Final scores for every football league the desk tracks on a Lagos matchday.
 * Both the UTC day before and the day itself are queried because a 23:30 Lagos
 * kickoff sits on the previous UTC date.
 */
export async function fetchFinalScores(date: string): Promise<{ scores: FinalScore[]; errors: string[] }> {
  const hit = cache.get(date);
  if (hit && Date.now() - hit.at < CACHE_TTL) return { scores: hit.scores, errors: [] };

  const days = [shift(date, -1), date];
  const errors: string[] = [];
  const scores: FinalScore[] = [];

  const requests = ESPN_LEAGUES.flatMap((league) =>
    days.map(async (day) => {
      const payload = await fetchJson<EspnResultPayload>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${league.slug}/scoreboard?dates=${espnDate(day)}&limit=100`,
        {},
        7_000,
      );
      return parseEspnResults(payload);
    }),
  );

  const settled = await Promise.allSettled(requests);
  for (const result of settled) {
    if (result.status === "fulfilled") scores.push(...result.value);
    else errors.push(result.reason instanceof Error ? result.reason.message : "scoreboard failed");
  }

  // Dedupe by fixture; ESPN occasionally repeats an event across date queries.
  const seen = new Set<string>();
  const unique = scores.filter((s) => {
    const key = `${s.home}|${s.away}|${s.homeGoals}-${s.awayGoals}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  cache.set(date, { at: Date.now(), scores: unique });
  return { scores: unique, errors };
}

/** Season helper kept for callers that need it; kept out of the hot path. */
export function espnSeasonFor(date: string): number {
  return seasonFor(date);
}
