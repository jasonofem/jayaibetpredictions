import type {
  FeedFixture,
  FeedLeagueTable,
  FeedTeamRecord,
  OddsFeed,
  OddsProvider,
  OddsQuote,
  ProviderContext,
  SportsFeed,
  SportsProvider,
} from "@/lib/providers/types";
import { emptyDay, FeedError, fetchJson, seasonFor } from "@/lib/providers/http";
import { normaliseName } from "@/lib/providers/leagues";
import { LEAGUE_BY_ID } from "@/lib/data/leagues";

// ESPN runs the public scoreboard + standings + odds endpoints that power most
// of the "free" football widgets on the web (including DraftKings' own ESPN
// odds). They need no key, no account and no quota, so this adapter is the
// default automatic feed: football only, keyless, on by default.
const SITE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const STANDINGS = "https://site.api.espn.com/apis/v2/sports/soccer";
const CORE = "https://sports.core.api.espn.com/v2/sports/soccer/leagues";

export interface EspnLeague {
  slug: string;
  leagueId: string;
}

// Football only. Tennis / basketball / NFL slugs are deliberately absent.
export const ESPN_LEAGUES: EspnLeague[] = [
  { slug: "eng.1", leagueId: "epl" },
  { slug: "esp.1", leagueId: "laliga" },
  { slug: "ger.1", leagueId: "bundesliga" },
  { slug: "ita.1", leagueId: "seriea" },
  { slug: "fra.1", leagueId: "ligue1" },
  { slug: "ned.1", leagueId: "eredivisie" },
  { slug: "por.1", leagueId: "ligaportugal" },
  { slug: "ksa.1", leagueId: "saudi" },
  { slug: "eng.2", leagueId: "championship" },
];

const MAX_FIXTURES = 60;
const MAX_ODDS_EVENTS = 24;
const ODDS_CONCURRENCY = 6;

export function espnSlugForLeague(leagueId: string): string | undefined {
  return ESPN_LEAGUES.find((l) => l.leagueId === leagueId)?.slug;
}

function espnDate(date: string): string {
  return date.replace(/-/g, "");
}

function lagosDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  } catch {
    return iso.slice(0, 10);
  }
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** American moneyline (e.g. +130 / -165) to decimal odds. */
export function americanToDecimal(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value === 0) return null;
  const decimal = value > 0 ? 1 + value / 100 : 1 + 100 / Math.abs(value);
  return decimal > 1 ? Math.round(decimal * 100) / 100 : null;
}

interface EspnStat {
  name?: string;
  value?: number;
  displayValue?: string;
}

interface EspnEntry {
  team?: {
    displayName?: string;
    name?: string;
    shortDisplayName?: string;
    abbreviation?: string;
    logos?: { href?: string }[];
  };
  stats?: EspnStat[];
}

export interface EspnStandingsPayload {
  children?: { standings?: { entries?: EspnEntry[] } }[];
  standings?: { entries?: EspnEntry[] };
}

function statValue(entry: EspnEntry, name: string): number {
  const hit = entry.stats?.find((s) => s.name === name);
  const value = hit?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function parseEspnStandings(
  payload: EspnStandingsPayload,
  leagueId: string,
  leagueName: string,
): FeedLeagueTable | null {
  const entries =
    payload.children?.[0]?.standings?.entries ?? payload.standings?.entries ?? [];
  if (entries.length === 0) return null;

  const teams: FeedTeamRecord[] = entries
    .map((entry) => {
      const name =
        entry.team?.displayName ?? entry.team?.name ?? entry.team?.shortDisplayName ?? "";
      const played = statValue(entry, "gamesPlayed");
      const wins = statValue(entry, "wins");
      const draws = statValue(entry, "ties");
      const losses = statValue(entry, "losses") || Math.max(0, played - wins - draws);
      return {
        teamName: name,
        played,
        wins,
        draws,
        losses,
        goalsFor: statValue(entry, "pointsFor"),
        goalsAgainst: statValue(entry, "pointsAgainst"),
        // Standings carry aggregates only ("9-4-1"), so form comes from the
        // scoreboard competitors below and is merged in by applyEspnForm.
        form: [],
      };
    })
    .filter((t) => t.teamName.length > 0 && t.played > 0);

  if (teams.length < 4) return null;
  return { leagueKey: leagueId, leagueName, teams };
}

interface EspnCompetitor {
  homeAway?: "home" | "away";
  form?: string;
  team?: {
    displayName?: string;
    shortDisplayName?: string;
    abbreviation?: string;
    logo?: string;
    logos?: { href?: string }[];
  };
  records?: { summary?: string; type?: string }[];
}

interface EspnEvent {
  id?: string;
  date?: string;
  competitions?: {
    competitors?: EspnCompetitor[];
    venue?: { fullName?: string };
    status?: { type?: { state?: string; completed?: boolean } };
  }[];
}

export interface EspnScoreboardPayload {
  events?: EspnEvent[];
}

export interface EspnParsedScoreboard {
  fixtures: FeedFixture[];
  // team form observed on the scoreboard payload, keyed by normalised name
  form: Record<string, FeedTeamRecord["form"]>;
}

function recordString(competitor: EspnCompetitor): string {
  const records = competitor.records ?? [];
  const total = records.find((r) => (r.type ?? "").toLowerCase() === "total") ?? records[0];
  return total?.summary ?? "";
}

export function parseEspnScoreboard(
  payload: EspnScoreboardPayload,
  league: EspnLeague,
): EspnParsedScoreboard {
  const fixtures: FeedFixture[] = [];
  const form: EspnParsedScoreboard["form"] = {};
  const known = LEAGUE_BY_ID.get(league.leagueId);
  const leagueName = known?.name ?? league.slug;
  const country = known?.country ?? "";

  for (const event of payload.events ?? []) {
    const competition = event.competitions?.[0];
    if (!competition || !event.date || !event.id) continue;
    const state = competition.status?.type?.state;
    if (state === "post" || competition.status?.type?.completed) continue;

    const competitors = competition.competitors ?? [];
    const home = competitors.find((c) => c.homeAway === "home");
    const away = competitors.find((c) => c.homeAway === "away");
    const homeName = home?.team?.displayName ?? home?.team?.shortDisplayName;
    const awayName = away?.team?.displayName ?? away?.team?.shortDisplayName;
    if (!home || !away || !homeName || !awayName) continue;

    for (const [competitor, name] of [
      [home, homeName],
      [away, awayName],
    ] as const) {
      const raw = (competitor.form ?? "").replace(/[^WDL]/gi, "").toUpperCase();
      if (raw.length >= 3) {
        form[normaliseName(name)] = raw
          .split("")
          .slice(-5)
          .reverse()
          .map((c) => c as "W" | "D" | "L");
      }
    }

    // ESPN labels the fixture "Away at Home" — keep our home/away orientation.
    void recordString(home);
    fixtures.push({
      externalId: String(event.id),
      kickoffISO: event.date,
      leagueKey: league.leagueId,
      leagueName,
      country,
      home: {
        name: homeName,
        short: home.team?.abbreviation,
        logo: home.team?.logo ?? home.team?.logos?.[0]?.href,
      },
      away: {
        name: awayName,
        short: away.team?.abbreviation,
        logo: away.team?.logo ?? away.team?.logos?.[0]?.href,
      },
      venue: competition.venue?.fullName,
    });
  }

  return { fixtures, form };
}

const standingsCache = new Map<string, { at: number; table: FeedLeagueTable | null }>();
const STANDINGS_TTL = 10 * 60 * 1000;

async function fetchStandings(
  league: EspnLeague,
  season: number,
  leagueName: string,
): Promise<FeedLeagueTable | null> {
  const key = `${league.slug}|${season}`;
  const hit = standingsCache.get(key);
  if (hit && Date.now() - hit.at < STANDINGS_TTL) return hit.table;
  const table = await fetchJson<EspnStandingsPayload>(
    `${STANDINGS}/${league.slug}/standings?season=${season}`,
    {},
    6_000,
  )
    .then((payload) => parseEspnStandings(payload, league.leagueId, leagueName))
    .catch(() => null);
  standingsCache.set(key, { at: Date.now(), table });
  return table;
}

async function fetchLeague(
  league: EspnLeague,
  date: string,
  season: number,
  withTable = true,
): Promise<{
  table: FeedLeagueTable | null;
  fixtures: FeedFixture[];
  form: EspnParsedScoreboard["form"];
  error: string | null;
}> {
  const leagueName = LEAGUE_BY_ID.get(league.leagueId)?.name ?? league.slug;

  // A roll-forward probe only needs to know whether the day has fixtures.
  const standingsPromise = withTable
    ? fetchStandings(league, season, leagueName)
    : Promise.resolve(null);

  const scoreboardsPromise = (async () => {
    const days = [date];
    const results = await Promise.allSettled(
      days.map((day) =>
        fetchJson<EspnScoreboardPayload>(
          `${SITE}/${league.slug}/scoreboard?dates=${espnDate(day)}&limit=100`,
          {},
          7_000,
        ),
      ),
    );
    const ok = results.filter(
      (r): r is PromiseFulfilledResult<EspnScoreboardPayload> => r.status === "fulfilled",
    );
    if (ok.length === 0) {
      const first = results[0] as PromiseRejectedResult | undefined;
      throw new FeedError(
        first?.reason instanceof Error ? first.reason.message : `${league.slug} scoreboard failed`,
      );
    }
    return ok.map((r) => r.value);
  })();

  let fixtures: FeedFixture[] = [];
  let form: EspnParsedScoreboard["form"] = {};
  let error: string | null = null;
  try {
    const payloads = await scoreboardsPromise;
    for (const payload of payloads) {
      const parsed = parseEspnScoreboard(payload, league);
      // The desk runs on WAT matchdays: a 21:00Z kickoff is tomorrow in Lagos.
      fixtures = fixtures.concat(
        parsed.fixtures.filter((fixture) => lagosDate(fixture.kickoffISO) === date),
      );
      form = { ...form, ...parsed.form };
    }
  } catch (err) {
    error = err instanceof Error ? err.message : "scoreboard failed";
  }

  const table = await standingsPromise;
  if (table) applyEspnForm(table, form);
  return { table, fixtures, form, error };
}

/** Merges the last-5 form from the scoreboard into the standings table. */
export function applyEspnForm(
  table: FeedLeagueTable,
  form: Record<string, FeedTeamRecord["form"]>,
) {
  const map = form;
  for (const row of table.teams) {
    const observed = map[normaliseName(row.teamName)];
    if (observed && observed.length >= 3) row.form = observed;
  }
  return table;
}

export const espnSportsProvider: SportsProvider = {
  id: "espn",
  label: "ESPN (keyless)",
  live: true,
  requiresKey: false,
  async fetch(ctx: ProviderContext): Promise<SportsFeed> {
    const season = seasonFor(ctx.date);
    const results = await Promise.all(
      ESPN_LEAGUES.map((league) => fetchLeague(league, ctx.date, season, !ctx.probe)),
    );

    const notes: string[] = [];
    const tables: FeedLeagueTable[] = [];
    let fixtures: FeedFixture[] = [];
    let failures = 0;

    for (const [index, result] of results.entries()) {
      const league = ESPN_LEAGUES[index];
      if (result.table) tables.push(result.table);
      if (result.fixtures.length > 0) fixtures = fixtures.concat(result.fixtures);
      if (result.error) {
        failures += 1;
        if (failures <= 3) notes.push(`${league.slug}: ${result.error}`);
      }
    }

    if (fixtures.length === 0) {
      if (failures === ESPN_LEAGUES.length) {
        throw new FeedError(`ESPN unreachable for ${ctx.date}: ${notes[0] ?? "network blocked"}`);
      }
      // Reachable, just nothing on: lets the desk roll forward to the next card.
      throw emptyDay(
        `ESPN has no fixtures in the covered football leagues for ${ctx.date}. Check the date — cup weeks and international breaks are empty.`,
      );
    }

    const seen = new Set<string>();
    fixtures = fixtures.filter((f) => {
      if (seen.has(f.externalId)) return false;
      seen.add(f.externalId);
      return true;
    });

    fixtures.sort((a, b) => a.kickoffISO.localeCompare(b.kickoffISO));
    if (fixtures.length > MAX_FIXTURES) {
      notes.push(`Showing the first ${MAX_FIXTURES} of ${fixtures.length} ESPN fixtures.`);
      fixtures = fixtures.slice(0, MAX_FIXTURES);
    }

    const leagues = new Set(fixtures.map((f) => f.leagueKey)).size;
    notes.unshift(
      `ESPN public feed, keyless — ${fixtures.length} fixtures across ${leagues} football leagues, ${tables.length} live tables.`,
    );
    notes.push("Football only: ESPN tennis/basketball/NFL feeds are never queried.");

    return {
      providerId: "espn",
      providerLabel: "ESPN (keyless)",
      live: true,
      fixtures,
      tables,
      fetchedAt: new Date().toISOString(),
      notes,
    };
  },
};

interface EspnOddsItem {
  provider?: { name?: string; id?: string; priority?: number };
  details?: string;
  overUnder?: number;
  overOdds?: number;
  underOdds?: number;
  homeTeamOdds?: {
    moneyLine?: number;
    current?: { moneyLine?: { decimal?: number; american?: string; value?: number } };
    odds?: { value?: number };
  };
  awayTeamOdds?: {
    moneyLine?: number;
    current?: { moneyLine?: { decimal?: number; american?: string; value?: number } };
    odds?: { value?: number };
  };
  drawOdds?: { moneyLine?: number; value?: number };
  current?: {
    over?: { decimal?: number; value?: number; american?: string };
    under?: { decimal?: number; value?: number; american?: string };
    draw?: { decimal?: number; value?: number; american?: string };
    total?: { alternateDisplayValue?: string; american?: string };
  };
}

export interface EspnOddsPayload {
  items?: EspnOddsItem[];
}

function decimalFrom(
  ...candidates: (number | string | null | undefined)[]
): number | null {
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue;
    const value = typeof candidate === "string" ? Number(candidate) : candidate;
    if (!Number.isFinite(value)) continue;
    if (value > 1 && value < 60) return Math.round(value * 100) / 100;
  }
  return null;
}

function parseAmerican(value?: string): number | null {
  if (!value) return null;
  const n = Number(value.replace("+", ""));
  return americanToDecimal(n);
}

/** DraftKings first (ESPN's house book), then Bet 365, then anything priced. */
function pickOddsItem(payload: EspnOddsPayload): EspnOddsItem | null {
  const items = payload.items ?? [];
  if (items.length === 0) return null;
  const named = (needle: string) =>
    items.find((i) => (i.provider?.name ?? "").toLowerCase().includes(needle));
  return named("draftkings") ?? named("bet 365") ?? named("bet365") ?? items[0];
}

export function parseEspnOdds(
  payload: EspnOddsPayload,
  homeName: string,
  awayName: string,
): OddsQuote[] {
  const item = pickOddsItem(payload);
  if (!item) return [];

  const homeKey = normaliseName(homeName);
  const awayKey = normaliseName(awayName);
  const book = item.provider?.name ?? "ESPN";
  const quotes: OddsQuote[] = [];

  const home =
    decimalFrom(
      item.homeTeamOdds?.current?.moneyLine?.decimal,
      item.homeTeamOdds?.current?.moneyLine?.value,
      parseAmerican(item.homeTeamOdds?.current?.moneyLine?.american),
      item.homeTeamOdds?.odds?.value,
      americanToDecimal(item.homeTeamOdds?.moneyLine),
    ) ?? null;
  const away =
    decimalFrom(
      item.awayTeamOdds?.current?.moneyLine?.decimal,
      item.awayTeamOdds?.current?.moneyLine?.value,
      parseAmerican(item.awayTeamOdds?.current?.moneyLine?.american),
      item.awayTeamOdds?.odds?.value,
      americanToDecimal(item.awayTeamOdds?.moneyLine),
    ) ?? null;
  const draw =
    decimalFrom(
      item.current?.draw?.decimal,
      item.current?.draw?.value,
      parseAmerican(item.current?.draw?.american),
      americanToDecimal(item.drawOdds?.moneyLine),
      item.drawOdds?.value,
    ) ?? null;

  if (home) quotes.push({ homeKey, awayKey, marketKey: "1x2:H", price: home, bookmaker: book });
  if (draw) quotes.push({ homeKey, awayKey, marketKey: "1x2:D", price: draw, bookmaker: book });
  if (away) quotes.push({ homeKey, awayKey, marketKey: "1x2:A", price: away, bookmaker: book });

  const line = Number(
    item.current?.total?.alternateDisplayValue ?? item.overUnder ?? item.current?.total?.american,
  );
  if (Number.isFinite(line)) {
    const over = decimalFrom(
      item.current?.over?.decimal,
      item.current?.over?.value,
      americanToDecimal(item.overOdds),
      parseAmerican(item.current?.over?.american),
    );
    const under = decimalFrom(
      item.current?.under?.decimal,
      item.current?.under?.value,
      americanToDecimal(item.underOdds),
      parseAmerican(item.current?.under?.american),
    );
    if (line === 2.5) {
      if (over) quotes.push({ homeKey, awayKey, marketKey: "ou:2.5:O", price: over, bookmaker: book });
      if (under)
        quotes.push({ homeKey, awayKey, marketKey: "ou:2.5:U", price: under, bookmaker: book });
    }
  }

  return quotes;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await task(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export const espnOddsProvider: OddsProvider = {
  id: "espn",
  label: "ESPN / DraftKings",
  requiresKey: false,
  async fetch(ctx: ProviderContext, feed: SportsFeed): Promise<OddsFeed> {
    const targets = feed.fixtures
      .filter((f) => Boolean(espnSlugForLeague(f.leagueKey)))
      .slice(0, MAX_ODDS_EVENTS);

    if (targets.length === 0) {
      return {
        providerId: "espn",
        providerLabel: "ESPN / DraftKings",
        quotes: [],
        fetchedAt: new Date().toISOString(),
        notes: ["No ESPN fixtures on this date could be priced."],
      };
    }

    let failures = 0;
    let answered = 0;
    let aborted = false;
    const perEvent: OddsQuote[][] = [];

    // Batched so a blocked/misrouted ESPN odds endpoint cannot hang the board:
    // one dead batch of six is enough to stop asking.
    for (let start = 0; start < targets.length; start += ODDS_CONCURRENCY) {
      if (aborted) break;
      const batch = targets.slice(start, start + ODDS_CONCURRENCY);
      let batchAnswered = 0;
      const results = await mapWithConcurrency(batch, ODDS_CONCURRENCY, async (fixture) => {
        const slug = espnSlugForLeague(fixture.leagueKey);
        if (!slug) return [] as OddsQuote[];
        try {
          const payload = await fetchJson<EspnOddsPayload>(
            `${CORE}/${slug}/events/${fixture.externalId}/competitions/${fixture.externalId}/odds`,
            {},
            5_000,
          );
          answered += 1;
          batchAnswered += 1;
          return parseEspnOdds(payload, fixture.home.name, fixture.away.name);
        } catch {
          failures += 1;
          return [] as OddsQuote[];
        }
      });
      perEvent.push(...results);
      if (batchAnswered === 0 && start + ODDS_CONCURRENCY < targets.length) aborted = true;
    }

    const quotes = perEvent.flat();
    const notes: string[] = [];
    if (quotes.length > 0) {
      notes.push(
        `${quotes.length} live prices from ESPN's DraftKings/Bet365 feed across ${targets.length} fixtures.`,
      );
    } else {
      notes.push("ESPN has no posted prices for these fixtures yet — model pricing carries the book.");
    }
    if (failures > 0) notes.push(`${failures} ESPN event odds calls failed; those fixtures stay model-priced.`);
    if (aborted) notes.push("ESPN odds endpoint stopped answering — remaining fixtures stay model-priced.");

    return {
      providerId: "espn",
      providerLabel: "ESPN / DraftKings",
      quotes,
      fetchedAt: new Date().toISOString(),
      notes,
    };
  },
};
