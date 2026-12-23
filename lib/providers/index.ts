import type {
  FeedKeys,
  OddsFeed,
  OddsProviderId,
  ProviderId,
  SportsFeed,
} from "@/lib/providers/types";
import { apiFootballSportsProvider } from "@/lib/providers/apiFootball";
import { espnOddsProvider, espnSportsProvider } from "@/lib/providers/espn";
import { sportybetOddsProvider, sportybetSportsProvider } from "@/lib/providers/sportybet";
import { theOddsApiProvider } from "@/lib/providers/oddsApi";
import { FeedError } from "@/lib/providers/http";
import { sampleSportsProvider } from "@/lib/providers/sample";
import type { SportsProvider, OddsProvider } from "@/lib/providers/types";
import { hashString } from "@/lib/model/rng";

export const SPORTS_PROVIDERS: Record<Exclude<ProviderId, "demo">, SportsProvider> = {
  espn: espnSportsProvider,
  "api-football": apiFootballSportsProvider,
  sportybet: sportybetSportsProvider,
  sample: sampleSportsProvider,
};

export const ODDS_PROVIDERS: Record<Exclude<OddsProviderId, "model">, OddsProvider> = {
  espn: espnOddsProvider,
  "the-odds-api": theOddsApiProvider,
  sportybet: sportybetOddsProvider,
};

export interface FeedRequest {
  date: string;
  probe?: boolean;
  sportsProvider?: string | null;
  sportsHost?: string | null;
  oddsProvider?: string | null;
  sportsApiKey?: string | null;
  oddsApiKey?: string | null;
}

export interface FeedBundle {
  feed: SportsFeed | null;
  odds: OddsFeed | null;
  sportsProviderId: ProviderId;
  sportsProviderLabel: string;
  oddsProviderId: OddsProviderId;
  oddsProviderLabel: string;
  live: boolean;
  fallback: boolean;
  error: string | null;
  oddsError: string | null;
  notes: string[];
  /** The sports provider answered but had no fixtures for the date. */
  emptyDay?: boolean;
}

const CACHE_TTL = 5 * 60 * 1000;
const cache = new Map<string, { at: number; bundle: FeedBundle }>();

function env(key: string): string | undefined {
  const value = process.env[key];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

export function resolveSportsProviderId(req: Partial<FeedRequest>): ProviderId {
  const requested = req.sportsProvider?.trim() || env("SPORTS_PROVIDER");
  if (requested && (requested === "demo" || requested in SPORTS_PROVIDERS)) {
    return requested as ProviderId;
  }
  const key = req.sportsApiKey?.trim() || env("SPORTS_API_KEY") || env("API_FOOTBALL_KEY");
  if (key) return "api-football";
  // ESPN is keyless and always reachable on a normal host, so it is the
  // automatic football feed: no paste, no account, no quota.
  if (env("SPORTS_DISABLE_ESPN") !== "1") return "espn";
  return "demo";
}

export function resolveOddsProviderId(req: Partial<FeedRequest>, sportsId: ProviderId): OddsProviderId {
  const requested = req.oddsProvider?.trim() || env("ODDS_PROVIDER");
  if (requested && (requested === "model" || requested in ODDS_PROVIDERS)) {
    return requested as OddsProviderId;
  }
  const key = req.oddsApiKey?.trim() || env("ODDS_API_KEY");
  if (key) return "the-odds-api";
  if (sportsId === "sportybet") return "sportybet";
  // ESPN ships its own DraftKings/Bet365 prices with the same keyless call.
  if (sportsId === "espn") return "espn";
  return "model";
}

export function resolveKeys(req: Partial<FeedRequest>): FeedKeys {
  return {
    sportsApiKey: req.sportsApiKey?.trim() || env("SPORTS_API_KEY") || env("API_FOOTBALL_KEY"),
    sportsHost: req.sportsHost?.trim() || env("SPORTS_API_HOST"),
    oddsApiKey: req.oddsApiKey?.trim() || env("ODDS_API_KEY"),
  };
}

function fingerprint(keys: FeedKeys): string {
  const raw = `${keys.sportsApiKey ?? ""}|${keys.oddsApiKey ?? ""}`;
  return raw === "|" ? "anon" : hashString(raw).toString(36);
}

export async function loadFeed(req: FeedRequest): Promise<FeedBundle> {
  const sportsId = resolveSportsProviderId(req);
  const oddsId = resolveOddsProviderId(req, sportsId);
  const keys = resolveKeys(req);

  if (sportsId === "demo") {
    return {
      feed: null,
      odds: null,
      sportsProviderId: "demo",
      sportsProviderLabel: "Demo feed",
      oddsProviderId:
        oddsId === "sportybet" || oddsId === "the-odds-api" ? oddsId : "model",
      oddsProviderLabel:
        oddsId === "sportybet"
          ? "SportyBet prices"
          : oddsId === "the-odds-api"
            ? "The Odds API"
            : oddsId === "espn"
              ? "ESPN / DraftKings"
              : "Model pricing",
      live: false,
      fallback: false,
      error: null,
      oddsError: null,
      notes: ["Deterministic demo matchday — no external calls."],
    };
  }

  const cacheKey = `${sportsId}|${oddsId}|${req.date}|${req.probe ? "probe" : "full"}|${fingerprint(keys)}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.bundle;

  const provider = SPORTS_PROVIDERS[sportsId];
  let feed: SportsFeed | null = null;
  let error: string | null = null;
  let emptyDay = false;
  try {
    feed = await provider.fetch({ date: req.date, keys, probe: req.probe });
  } catch (err) {
    error = err instanceof Error ? err.message : "Sports feed failed";
    emptyDay = err instanceof FeedError && err.empty;
  }

  let odds: OddsFeed | null = null;
  let oddsError: string | null = null;
  if (feed && oddsId !== "model") {
    const oddsProvider = ODDS_PROVIDERS[oddsId];
    try {
      odds = await oddsProvider.fetch({ date: req.date, keys }, feed);
    } catch (err) {
      oddsError = err instanceof Error ? err.message : "Odds feed failed";
    }
  }

  const bundle: FeedBundle = {
    feed,
    odds,
    sportsProviderId: sportsId,
    sportsProviderLabel: provider.label,
    oddsProviderId: oddsId,
    oddsProviderLabel:
      oddsId === "model" ? "Model pricing" : ODDS_PROVIDERS[oddsId].label,
    live: Boolean(feed?.live),
    fallback: !feed,
    error,
    oddsError,
    emptyDay,
    notes: [
      ...(feed?.notes ?? []),
      ...(odds?.notes ?? []),
      ...(error ? [`Sports feed error: ${error}`] : []),
      ...(oddsError ? [`Odds feed error: ${oddsError}`] : []),
    ],
  };

  cache.set(cacheKey, { at: Date.now(), bundle });
  return bundle;
}

export function feedStatus() {
  const sportsDefault =
    env("SPORTS_PROVIDER") ??
    (env("SPORTS_API_KEY") || env("API_FOOTBALL_KEY")
      ? "api-football"
      : env("SPORTS_DISABLE_ESPN") === "1"
        ? "demo"
        : "espn");
  return {
    sportsProvider: sportsDefault,
    autoFeed: "espn",
    espnKeyless: env("SPORTS_DISABLE_ESPN") !== "1",
    sportsKeyConfigured: Boolean(env("SPORTS_API_KEY") || env("API_FOOTBALL_KEY")),
    oddsProvider:
      env("ODDS_PROVIDER") ??
      (env("ODDS_API_KEY")
        ? "the-odds-api"
        : sportsDefault === "espn"
          ? "espn"
          : sportsDefault === "sportybet"
            ? "sportybet"
            : "model"),
    oddsKeyConfigured: Boolean(env("ODDS_API_KEY")),
    providers: Object.values(SPORTS_PROVIDERS).map((p) => ({
      id: p.id,
      label: p.label,
      live: p.live,
      requiresKey: p.requiresKey,
    })),
    oddsProviders: [
      { id: "model", label: "Model pricing", requiresKey: false },
      ...Object.values(ODDS_PROVIDERS)
        .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
        .map((p) => ({ id: p.id, label: p.label, requiresKey: p.requiresKey })),
    ],
  };
}
