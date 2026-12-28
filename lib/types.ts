export type ResultChar = "W" | "D" | "L";

export interface Team {
  id: string;
  name: string;
  short: string;
  leagueId: string;
  attack: number; // goals scored multiplier vs league average
  defence: number; // goals conceded multiplier vs league average
  rating: number; // 0-100 composite club rating (for display)
}

export interface League {
  id: string;
  name: string;
  country: string;
  code: string; // 2-3 letter code for chips
  avgHome: number;
  avgAway: number;
  homeEdge: number; // extra multiplier applied to home lambda
  volatility: number; // 0-1, informs confidence / data quality
  teamIds: string[];
}

export interface TeamForm {
  teamId: string;
  results: ResultChar[]; // most recent first
  pointsPerGame: number;
  goalsFor: number;
  goalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
  attackMod: number;
  defenceMod: number;
}

export type MarketGroup =
  | "1X2"
  | "Double Chance"
  | "Goals"
  | "BTTS"
  | "Team Goals"
  | "Handicap"
  | "Combos"
  | "Halves"
  | "Score";

export type PickTier = "BANKER" | "CORE" | "VALUE" | "STRETCH" | "LOTTERY";

export interface MarketOutcome {
  key: string; // unique within fixture
  group: MarketGroup;
  selection: string; // human label e.g. "Over 2.5"
  probability: number;
  fairOdds: number;
  odds: number; // bookmaker price (live or synthetic)
  oddsSource: "live" | "model";
  implied: number;
  edge: number; // probability - implied
  ev: number; // expected value per unit staked
  reliability: number; // 0-1 how well the model supports this market
}

export interface ScoreLine {
  home: number;
  away: number;
  probability: number;
}

export interface Fixture {
  id: string;
  date: string; // YYYY-MM-DD
  kickoff: string; // ISO timestamp
  kickoffLabel: string; // HH:MM WAT
  leagueId: string;
  leagueName: string;
  leagueCode: string;
  country: string;
  home: Team;
  away: Team;
  homeForm: TeamForm;
  awayForm: TeamForm;
  lambdaHome: number;
  lambdaAway: number;
  matrix: number[][];
  markets: MarketOutcome[];
  topScores: ScoreLine[];
  probHome: number;
  probDraw: number;
  probAway: number;
  confidence: number; // 0-100 model confidence in its own distribution
  h2h: { homeWins: number; draws: number; awayWins: number; note: string };
  rationale: string[];
  tags: string[];
  weather: string;
  referee: string;
  venue?: string;
  pick: Pick | null;
  secondaryPick: Pick | null;
}

export interface Pick {
  fixtureId: string;
  leagueId: string;
  leagueName: string;
  leagueCode: string;
  country: string;
  kickoffLabel: string;
  teams: string; // "Arsenal vs Chelsea"
  home: string;
  away: string;
  outcomeKey: string;
  group: MarketGroup;
  selection: string;
  odds: number;
  probability: number;
  edge: number;
  ev: number;
  reliability: number;
  tier: PickTier;
  oddsSource: "live" | "model";
  score: number; // internal ranking score
  rationale: string;
  sportyCode: string; // SportyBet-style market code
}

export interface SlipLeg {
  pick: Pick;
  runningOdds: number;
}

export interface SlipStyle {
  label: string;
  description: string;
  legTarget: number;
  minProb: number;
  minEdge: number;
  maxPerLeague: number;
}

export interface Slip {
  target: number;
  achieved: number;
  /**
   * "starter" rungs (2x–10x) are short, high-probability bankers — the ones that
   * actually land often. "ladder" rungs are the 30x–200x long shots.
   */
  tier: "starter" | "ladder";
  style: "balanced" | "maxprob" | "fewest" | "banker";
  legs: Pick[];
  jointProbability: number;
  expectedReturn: number; // jointProbability * achieved
  riskGrade: "A" | "B" | "C" | "D" | "E";
  riskLabel: string;
  warnings: string[];
  notes: string[];
  leagues: number;
  banker: Pick | null;
}

export interface BacktestBucket {
  label: string;
  legs: number;
  wins: number;
  hitRate: number;
  predictedRate: number;
  roi: number;
}

export interface BacktestResult {
  days: number;
  settledLegs: number;
  wins: number;
  hitRate: number;
  predictedHitRate: number;
  roi: number;
  staked: number;
  returned: number;
  calibration: BacktestBucket[];
  byMarket: BacktestBucket[];
  daily: {
    date: string;
    legs: number;
    wins: number;
    hitRate: number;
    roi: number;
    bankAfter: number;
  }[];
  slips: {
    target: number;
    built: number;
    won: number;
    hitRate: number;
    avgOdds: number;
  }[];
  bankroll: number;
  disclaimer: string;
}

export interface BoardMeta {
  date: string;
  generatedAt: string;
  fixtures: number;
  leagues: number;
  picks: number;
  source: "DEMO_FEED" | "LIVE_FEED" | "SAMPLE_FEED";
  model: string;
  bankroll: number;
  providerId: string;
  providerLabel: string;
  oddsProviderId: string;
  oddsProviderLabel: string;
  syncedAt: string;
  notes: string[];
  fallback: boolean;
  error: string | null;
}

export interface Board {
  meta: BoardMeta;
  fixtures: Fixture[];
  picks: Pick[];
  pool: Pick[];
  slips: Slip[];
  leagueSummary: {
    leagueId: string;
    name: string;
    code: string;
    country: string;
    fixtures: number;
    picks: number;
    avgEdge: number;
  }[];
}
