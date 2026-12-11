import type { OddsFeed, OddsProvider, OddsQuote, ProviderContext, SportsFeed } from "@/lib/providers/types";
import { FeedError, fetchJson } from "@/lib/providers/http";
import { normaliseName, PROVIDER_LEAGUES } from "@/lib/providers/leagues";

const DEFAULT_BASE = "https://api.the-odds-api.com/v4";
const cache = new Map<string, { at: number; quotes: OddsQuote[]; notes: string[] }>();
const TTL = 10 * 60 * 1000;

interface OddsOutcome {
  name: string;
  price: number;
  point?: number;
}

interface OddsMarket {
  key: string;
  outcomes: OddsOutcome[];
}

interface OddsEvent {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: { key: string; title: string; markets: OddsMarket[] }[];
}

function baseUrl(): string {
  return (process.env.ODDS_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

function mapEvent(event: OddsEvent): OddsQuote[] {
  const quotes: OddsQuote[] = [];
  const homeKey = normaliseName(event.home_team);
  const awayKey = normaliseName(event.away_team);
  const home = event.bookmakers?.[0];
  if (!home) return quotes;
  for (const market of home.markets ?? []) {
    if (market.key === "h2h") {
      for (const outcome of market.outcomes) {
        const name = normaliseName(outcome.name);
        const key =
          name === "draw" ? "1x2:D" : name === homeKey ? "1x2:H" : name === awayKey ? "1x2:A" : null;
        if (key) quotes.push({ homeKey, awayKey, marketKey: key, price: outcome.price, bookmaker: home.title });
      }
    }
    if (market.key === "totals") {
      for (const outcome of market.outcomes) {
        if (outcome.point !== 2.5) continue;
        const key = outcome.name.toLowerCase() === "over" ? "ou:2.5:O" : "ou:2.5:U";
        quotes.push({ homeKey, awayKey, marketKey: key, price: outcome.price, bookmaker: home.title });
      }
    }
    if (market.key === "btts") {
      for (const outcome of market.outcomes) {
        const key = outcome.name.toLowerCase() === "yes" ? "btts:Y" : "btts:N";
        quotes.push({ homeKey, awayKey, marketKey: key, price: outcome.price, bookmaker: home.title });
      }
    }
  }
  return quotes;
}

export const theOddsApiProvider: OddsProvider = {
  id: "the-odds-api",
  label: "The Odds API",
  requiresKey: true,
  async fetch(ctx: ProviderContext, feed: SportsFeed): Promise<OddsFeed> {
    const key = ctx.keys.oddsApiKey?.trim();
    if (!key) throw new FeedError("Add a The Odds API key to price against live bookmaker odds");

    const activeLeagues = new Set(feed.fixtures.map((f) => f.leagueKey));
    const sports = PROVIDER_LEAGUES.filter((l) => activeLeagues.has(l.leagueId)).flatMap(
      (l) => l.oddsApi ?? [],
    );

    const cached = cache.get(ctx.date);
    if (cached && Date.now() - cached.at < TTL) {
      return {
        providerId: "the-odds-api",
        providerLabel: "The Odds API",
        quotes: cached.quotes,
        fetchedAt: new Date().toISOString(),
        notes: cached.notes,
      };
    }

    const quotes: OddsQuote[] = [];
    const notes: string[] = [];
    await Promise.all(
      sports.map(async (sport) => {
        const url = `${baseUrl()}/sports/${sport}/odds/?apiKey=${encodeURIComponent(key)}&regions=eu,uk&markets=h2h,totals,btts&oddsFormat=decimal&dateFormat=iso`;
        try {
          const events = await fetchJson<OddsEvent[]>(url);
          for (const event of events) quotes.push(...mapEvent(event));
        } catch (error) {
          notes.push(`${sport}: ${error instanceof Error ? error.message : "odds fetch failed"}`);
        }
      }),
    );

    if (quotes.length === 0 && notes.length > 0) {
      throw new FeedError(`Odds API unavailable — ${notes[0]}`);
    }

    cache.set(ctx.date, { at: Date.now(), quotes, notes });
    return {
      providerId: "the-odds-api",
      providerLabel: "The Odds API",
      quotes,
      fetchedAt: new Date().toISOString(),
      notes: notes.length ? notes : [`${quotes.length} live prices parsed across ${sports.length} competitions.`],
    };
  },
};
