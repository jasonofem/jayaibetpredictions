import type {
  FeedFixture,
  OddsFeed,
  OddsProvider,
  OddsQuote,
  ProviderContext,
  SportsFeed,
  SportsProvider,
} from "@/lib/providers/types";
import { FeedError, fetchJson } from "@/lib/providers/http";
import { normaliseName, resolveLeague } from "@/lib/providers/leagues";

const DEFAULT_BASE = "https://www.sportybet.com/api/ng/factsCenter";
const MARKET_IDS = "1,10,18,29,11";

interface ParsedEvent {
  kickoffISO: string;
  leagueName: string;
  home: string;
  away: string;
  externalId: string;
  odds: OddsQuote[];
}

const cache = new Map<string, { at: number; data: ParsedEvent[] }>();
const TTL = 5 * 60 * 1000;

function baseUrl(): string {
  return (process.env.SPORTYBET_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

function lagosDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number(value);
    if (Number.isFinite(n) && n > 1) return n;
  }
  return null;
}

function marketKey(marketDesc: string, outcomeDesc: string): string | null {
  const m = marketDesc.toLowerCase();
  const o = outcomeDesc.toLowerCase().replace(/\s+/g, " ").trim();
  const num = (re: RegExp) => {
    const hit = o.match(re);
    return hit ? Number(hit[1]) : null;
  };

  if (m.includes("double chance") || m === "dc") {
    if (o.includes("home or draw") || o === "1x" || o === "1/x") return "dc:1X";
    if (o.includes("draw or away") || o === "x2" || o === "x/2") return "dc:X2";
    if (o.includes("home or away") || o === "12" || o === "1/2") return "dc:12";
  }

  if (m.includes("both teams") || m === "btts" || m.includes("gg/ng")) {
    if (o.startsWith("yes") || o === "gg") return "btts:Y";
    if (o.startsWith("no") || o === "ng") return "btts:N";
  }

  if (m.includes("over/under") || m.includes("total goals") || m.includes("goals over")) {
    if (o.includes("over")) {
      const line = num(/over\s*(\d+(?:\.\d+)?)/);
      return line && [1.5, 2.5, 3.5].includes(line) ? `ou:${line}:O` : null;
    }
    if (o.includes("under")) {
      const line = num(/under\s*(\d+(?:\.\d+)?)/);
      return line && [1.5, 2.5, 3.5].includes(line) ? `ou:${line}:U` : null;
    }
  }

  if (m.includes("1x2") || m.includes("match result") || m.includes("12") || m.includes("winner")) {
    if (o === "home" || o === "1" || o === "home win") return "1x2:H";
    if (o === "draw" || o === "x") return "1x2:D";
    if (o === "away" || o === "2" || o === "away win") return "1x2:A";
  }

  return null;
}

interface RawOutcome {
  desc?: string;
  description?: string;
  odds?: unknown;
  probability?: unknown;
}

interface RawMarket {
  desc?: string;
  description?: string;
  outcomes?: RawOutcome[];
}

interface RawEvent {
  eventId?: string;
  startTime?: number | string;
  estimateStartTime?: number | string;
  homeTeamName?: string;
  awayTeamName?: string;
  home?: string;
  away?: string;
  homeTeam?: string;
  awayTeam?: string;
  markets?: RawMarket[];
  market?: RawMarket;
  tournamentName?: string;
  tournament?: { tournamentName?: string; name?: string };
}

function isEvent(obj: Record<string, unknown>): boolean {
  const home = obj.homeTeamName ?? obj.homeTeam ?? obj.home;
  const away = obj.awayTeamName ?? obj.awayTeam ?? obj.away;
  const start = obj.estimateStartTime ?? obj.startTime;
  return Boolean(home && away && start);
}

function collectEvents(
  node: unknown,
  tournament = "",
  depth = 0,
  out: RawEvent[] = [],
): RawEvent[] {
  if (!node || depth > 8) return out;
  if (Array.isArray(node)) {
    for (const child of node) collectEvents(child, tournament, depth + 1, out);
    return out;
  }
  if (typeof node !== "object") return out;
  const obj = node as Record<string, unknown>;

  if (isEvent(obj)) {
    const ev = obj as RawEvent;
    if (!ev.tournamentName && !ev.tournament && tournament) ev.tournamentName = tournament;
    out.push(ev);
    return out;
  }

  const label =
    typeof obj.name === "string" && (Array.isArray(obj.events) || Array.isArray(obj.matches))
      ? obj.name
      : tournament;
  for (const value of Object.values(obj)) collectEvents(value, label, depth + 1, out);
  return out;
}

function parseEvents(payload: unknown, date: string): ParsedEvent[] {
  const events = collectEvents(payload);
  const parsed: ParsedEvent[] = [];
  for (const ev of events) {
    const startRaw = ev.estimateStartTime ?? ev.startTime;
    const ms = typeof startRaw === "string" ? Number(startRaw) : startRaw;
    if (!ms || !Number.isFinite(Number(ms))) continue;
    if (lagosDate(Number(ms)) !== date) continue;
    const home = String(ev.homeTeamName ?? ev.homeTeam ?? ev.home);
    const away = String(ev.awayTeamName ?? ev.awayTeam ?? ev.away);
    const leagueName = String(
      ev.tournamentName ?? ev.tournament?.tournamentName ?? ev.tournament?.name ?? "",
    );
    const markets = ev.markets ?? (ev.market ? [ev.market] : []);
    const odds: OddsQuote[] = [];
    for (const market of markets) {
      const desc = String(market.desc ?? market.description ?? "");
      for (const outcome of market.outcomes ?? []) {
        const key = marketKey(desc, String(outcome.desc ?? outcome.description ?? ""));
        const price = toNumber(outcome.odds) ?? (outcome.probability ? 100 / Number(outcome.probability) : null);
        if (!key || !price) continue;
        odds.push({
          homeKey: normaliseName(home),
          awayKey: normaliseName(away),
          marketKey: key,
          price,
          bookmaker: "SportyBet",
        });
      }
    }
    parsed.push({
      kickoffISO: new Date(Number(ms)).toISOString(),
      leagueName,
      home,
      away,
      externalId: String(ev.eventId ?? `${home}-${away}-${ms}`),
      odds,
    });
  }
  return parsed;
}

async function load(ctx: ProviderContext): Promise<ParsedEvent[]> {
  const cached = cache.get(ctx.date);
  if (cached && Date.now() - cached.at < TTL) return cached.data;
  const url = `${baseUrl()}/pcUpcomingEvents?sportId=sr%3Asport%3A1&marketId=${encodeURIComponent(MARKET_IDS)}&pageSize=100&pageNum=1&option=1&order=1&timeline=all`;
  const payload = await fetchJson<unknown>(url, {
    headers: {
      Referer: "https://www.sportybet.com/ng/",
      Origin: "https://www.sportybet.com",
      "Accept-Language": "en-NG,en;q=0.9",
    },
  });
  const data = parseEvents(payload, ctx.date);
  if (data.length === 0) {
    throw new FeedError("SportyBet returned no upcoming events for this date");
  }
  cache.set(ctx.date, { at: Date.now(), data });
  return data;
}

export const sportybetSportsProvider: SportsProvider = {
  id: "sportybet",
  label: "SportyBet (direct)",
  live: true,
  requiresKey: false,
  async fetch(ctx: ProviderContext): Promise<SportsFeed> {
    const events = await load(ctx);
    const fixtures: FeedFixture[] = [];
    const seen = new Set<string>();
    for (const ev of events) {
      const key = `${ev.home}|${ev.away}`;
      if (seen.has(key)) continue;
      const leagueKey = resolveLeague(ev.leagueName);
      if (!leagueKey) continue;
      seen.add(key);
      fixtures.push({
        externalId: ev.externalId,
        kickoffISO: ev.kickoffISO,
        leagueKey,
        leagueName: ev.leagueName,
        country: "",
        home: { name: ev.home },
        away: { name: ev.away },
      });
    }
    if (fixtures.length === 0) {
      throw new FeedError(
        "SportyBet events arrived but none matched the covered leagues. Tournament naming may have changed",
      );
    }
    return {
      providerId: "sportybet",
      providerLabel: "SportyBet (direct)",
      live: true,
      fixtures,
      tables: [],
      fetchedAt: new Date().toISOString(),
      notes: ["League tables are unavailable from this feed — ratings fall back to league baselines."],
    };
  },
};

export const sportybetOddsProvider: OddsProvider = {
  id: "sportybet",
  label: "SportyBet prices",
  requiresKey: false,
  async fetch(ctx: ProviderContext): Promise<OddsFeed> {
    const events = await load(ctx);
    const quotes = events.flatMap((e) => e.odds);
    return {
      providerId: "sportybet",
      providerLabel: "SportyBet prices",
      quotes,
      fetchedAt: new Date().toISOString(),
      notes: [`${quotes.length} prices parsed from ${events.length} SportyBet events.`],
    };
  },
};
