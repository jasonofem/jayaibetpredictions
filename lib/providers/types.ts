import type { ResultChar } from "@/lib/types";

export type ProviderId = "demo" | "espn" | "api-football" | "sportybet" | "sample";
export type OddsProviderId = "model" | "espn" | "the-odds-api" | "sportybet";

export interface FeedTeam {
  name: string;
  short?: string;
  logo?: string;
}

export interface FeedFixture {
  externalId: string;
  kickoffISO: string;
  leagueKey: string; // our league id when recognised
  leagueName: string;
  country: string;
  home: FeedTeam;
  away: FeedTeam;
  venue?: string;
}

export interface FeedTeamRecord {
  teamName: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  form: ResultChar[]; // most recent first
}

export interface FeedLeagueTable {
  leagueKey: string;
  leagueName: string;
  teams: FeedTeamRecord[];
}

export interface SportsFeed {
  providerId: ProviderId;
  providerLabel: string;
  live: boolean;
  fixtures: FeedFixture[];
  tables: FeedLeagueTable[];
  fetchedAt: string;
  notes: string[];
}

export interface OddsQuote {
  homeKey: string;
  awayKey: string;
  marketKey: string; // our internal outcome key
  price: number;
  bookmaker?: string;
}

export interface OddsFeed {
  providerId: OddsProviderId;
  providerLabel: string;
  quotes: OddsQuote[];
  fetchedAt: string;
  notes: string[];
}

export interface FeedKeys {
  sportsApiKey?: string;
  sportsHost?: string;
  oddsApiKey?: string;
  oddsProvider?: OddsProviderId;
  sportsProvider?: ProviderId;
}

export interface ProviderContext {
  date: string;
  keys: FeedKeys;
  /**
   * Date is being probed while rolling forward. Providers should answer the
   * cheapest question — "are there fixtures?" — and skip tables/odds lookups.
   */
  probe?: boolean;
}

export interface SportsProvider {
  id: ProviderId;
  label: string;
  live: boolean;
  requiresKey: boolean;
  fetch(ctx: ProviderContext): Promise<SportsFeed>;
}

export interface OddsProvider {
  id: OddsProviderId;
  label: string;
  requiresKey: boolean;
  fetch(ctx: ProviderContext, feed: SportsFeed): Promise<OddsFeed>;
}
