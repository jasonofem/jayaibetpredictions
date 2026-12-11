import type { Fixture, League, ResultChar, ScoreLine, Team, TeamForm } from "@/lib/types";
import { LEAGUES, leagueTeams } from "@/lib/data/leagues";
import { buildMatrix, correctScores, outcomeProbs } from "@/lib/model/poisson";
import { buildMarkets } from "@/lib/model/markets";
import { clamp, gaussian, rngFor, round, shuffle } from "@/lib/model/rng";

const REFEREES = [
  "M. Oliver",
  "A. Taylor",
  "S. Hooper",
  "C. Pawson",
  "J. Brooks",
  "D. Coote",
  "R. Jones",
  "P. Tierney",
  "S. Barrott",
  "T. Robinson",
];

const WEATHER = [
  "Clear · 24°C",
  "Cloudy · 19°C",
  "Light rain · 16°C",
  "Warm · 29°C",
  "Windy · 14°C",
  "Humid · 31°C",
  "Cool · 11°C",
];

const KICKOFF_POOL: Record<string, string[]> = {
  epl: ["12:30", "15:00", "17:30", "20:00"],
  championship: ["13:30", "15:00", "15:00", "17:45"],
  laliga: ["14:00", "16:15", "18:30", "21:00"],
  seriea: ["12:30", "15:00", "18:00", "20:45"],
  bundesliga: ["14:30", "14:30", "17:30", "19:30"],
  ligue1: ["16:00", "18:00", "20:45"],
  eredivisie: ["12:15", "14:30", "16:45", "20:00"],
  ligaportugal: ["16:30", "18:30", "20:30", "21:15"],
  saudi: ["15:00", "17:00", "19:00"],
  npfl: ["13:00", "15:00", "17:00"],
};

export function buildForm(team: Team, date: string): TeamForm {
  const rng = rngFor("form", date, team.id);
  const strength = clamp((team.rating - 62) / 36, 0, 1); // 0..1
  const results: ResultChar[] = [];
  let pts = 0;
  let gf = 0;
  let ga = 0;
  for (let i = 0; i < 5; i += 1) {
    const winP = 0.24 + strength * 0.42;
    const drawP = 0.2 + (1 - Math.abs(0.5 - strength) * 2) * 0.1;
    const roll = rng();
    if (roll < winP) {
      results.push("W");
      pts += 3;
      gf += 1 + Math.floor(rng() * 3);
      ga += Math.floor(rng() * 2);
    } else if (roll < winP + drawP) {
      results.push("D");
      pts += 1;
      gf += Math.floor(rng() * 2);
      ga += Math.floor(rng() * 2);
    } else {
      results.push("L");
      gf += Math.floor(rng() * 2);
      ga += 1 + Math.floor(rng() * 3);
    }
  }
  const ppg = pts / 5;
  return {
    teamId: team.id,
    results,
    pointsPerGame: round(ppg, 2),
    goalsFor: gf,
    goalsAgainst: ga,
    xgFor: round(1.05 * team.attack + gaussian(rngFor("xg", date, team.id), 0, 0.12), 2),
    xgAgainst: round(1.05 * team.defence + gaussian(rngFor("xga", date, team.id), 0, 0.12), 2),
    attackMod: round(0.88 + (ppg / 3) * 0.2, 3),
    defenceMod: round(1.06 - (ppg / 3) * 0.16, 3),
  };
}

function buildH2h(home: Team, away: Team, date: string) {
  const rng = rngFor("h2h", date, home.id, away.id);
  const total = 6 + Math.floor(rng() * 7);
  const homeStrength = home.attack / home.defence;
  const awayStrength = away.attack / away.defence;
  const homeShare = homeStrength / (homeStrength + awayStrength);
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  for (let i = 0; i < total; i += 1) {
    const roll = rng();
    if (roll < 0.26) draws += 1;
    else if (roll < 0.26 + (1 - 0.26) * homeShare) homeWins += 1;
    else awayWins += 1;
  }
  const note = `Last ${total} meetings: ${homeWins} ${home.short} wins · ${draws} draws · ${awayWins} ${away.short} wins`;
  return { homeWins, draws, awayWins, note };
}

function tagsFor(f: Omit<Fixture, "pick" | "secondaryPick">): string[] {
  const tags: string[] = [];
  const totalLambda = f.lambdaHome + f.lambdaAway;
  const dominance = Math.abs(f.probHome - f.probAway);
  if (totalLambda >= 3.25) tags.push("GOAL FEST");
  if (totalLambda <= 2.1) tags.push("LOW GOALS");
  if (dominance >= 0.32) tags.push("MISMATCH");
  if (f.probDraw >= 0.29) tags.push("DRAW BIND");
  if (f.probHome >= 0.6) tags.push("HOME EDGE");
  const h = f.homeForm.results.join("");
  const a = f.awayForm.results.join("");
  if (/WWW/.test(h)) tags.push("HOME HOT");
  if (/LLL/.test(a)) tags.push("AWAY COLD");
  return tags.slice(0, 3);
}

function buildRationale(f: Omit<Fixture, "pick" | "secondaryPick">): string[] {
  const lines: string[] = [];
  const totalLambda = f.lambdaHome + f.lambdaAway;
  const top = f.topScores[0];
  const bestMarket = [...f.markets]
    .filter((m) => m.group !== "Score" && m.probability >= 0.55 && m.probability <= 0.92)
    .sort((a, b) => b.edge * b.reliability - a.edge * a.reliability)[0];

  lines.push(
    `Dixon-Coles projection: ${f.lambdaHome.toFixed(2)} – ${f.lambdaAway.toFixed(2)} expected goals. Home win ${(f.probHome * 100).toFixed(1)}%, draw ${(f.probDraw * 100).toFixed(1)}%, away ${(f.probAway * 100).toFixed(1)}%. Most likely scoreline ${top.home}-${top.away} (${(top.probability * 100).toFixed(1)}%).`,
  );
  lines.push(
    `Form check — ${f.home.name}: ${f.homeForm.results.join("")} (${f.homeForm.goalsFor}GF / ${f.homeForm.goalsAgainst}GA, ${f.homeForm.pointsPerGame} ppg). ${f.away.name}: ${f.awayForm.results.join("")} (${f.awayForm.goalsFor}GF / ${f.awayForm.goalsAgainst}GA, ${f.awayForm.pointsPerGame} ppg).`,
  );
  if (bestMarket) {
    lines.push(
      `Market angle — ${bestMarket.selection} models at ${(bestMarket.probability * 100).toFixed(1)}% versus ${(bestMarket.implied * 100).toFixed(1)}% implied by ${bestMarket.odds.toFixed(2)}. Model edge ${(bestMarket.edge * 100).toFixed(1)} points with ${Math.round(bestMarket.reliability * 100)}% structural reliability.`,
    );
  }
  lines.push(
    `Environment — combined ${totalLambda.toFixed(2)} goals, BTTS ${((f.markets.find((m) => m.key === "btts:Y")?.probability ?? 0) * 100).toFixed(0)}%. ${f.h2h.note}.`,
  );
  return lines;
}

export interface FixtureBuildInput {
  league: League;
  home: Team;
  away: Team;
  date: string;
  kickoff: string; // HH:MM in WAT
  kickoffISO?: string;
  index: number;
  homeForm?: TeamForm;
  awayForm?: TeamForm;
  oddsOverrides?: Record<string, number>;
  oddsBook?: "sportybet" | "external";
  venue?: string;
  weather?: string;
  referee?: string;
}

export function buildFixture(input: FixtureBuildInput): Fixture {
  const { league, home, away, date, kickoff, index } = input;
  const homeForm = input.homeForm ?? buildForm(home, date);
  const awayForm = input.awayForm ?? buildForm(away, date);
  let lambdaHome =
    league.avgHome * home.attack * away.defence * league.homeEdge * homeForm.attackMod * awayForm.defenceMod;
  let lambdaAway = league.avgAway * away.attack * home.defence * awayForm.attackMod * homeForm.defenceMod;
  lambdaHome = clamp(lambdaHome, 0.18, 4.6);
  lambdaAway = clamp(lambdaAway, 0.12, 4.2);

  const matrix = buildMatrix(lambdaHome, lambdaAway);
  const { home: probHome, draw: probDraw, away: probAway } = outcomeProbs(matrix);
  const dominance = Math.abs(probHome - probAway);
  const confidence = Math.round(
    clamp(54 + 30 * (1 - league.volatility) + 16 * dominance - Math.abs(lambdaHome - lambdaAway) * 1.5, 42, 96),
  );

  const rng = rngFor("market", date, home.id, away.id);
  const markets = buildMarkets(lambdaHome, lambdaAway, matrix, {
    rng,
    confidence,
    volatility: league.volatility,
    oddsOverrides: input.oddsOverrides,
    liveBook: input.oddsBook,
  });

  const seen = new Set<string>();
  const topScores: ScoreLine[] = correctScores(matrix, 4).filter((s) => {
    const k = `${s.home}-${s.away}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const base: Fixture = {
    id: `${date}-${league.id}-${home.id}-${away.id}-${index}`,
    date,
    kickoff: input.kickoffISO ?? `${date}T${kickoff}:00+01:00`,
    kickoffLabel: kickoff,
    leagueId: league.id,
    leagueName: league.name,
    leagueCode: league.code,
    country: league.country,
    home,
    away,
    homeForm,
    awayForm,
    lambdaHome: round(lambdaHome, 2),
    lambdaAway: round(lambdaAway, 2),
    matrix,
    markets,
    topScores,
    probHome,
    probDraw,
    probAway,
    confidence,
    h2h: buildH2h(home, away, date),
    rationale: [],
    tags: [],
    weather: input.weather ?? WEATHER[index % WEATHER.length],
    referee: input.referee ?? REFEREES[(index + league.id.length) % REFEREES.length],
    venue: input.venue,
    pick: null,
    secondaryPick: null,
  };
  base.tags = tagsFor(base);
  base.rationale = buildRationale(base);
  return base;
}

function buildOne(
  league: League,
  home: Team,
  away: Team,
  date: string,
  kickoff: string,
  index: number,
): Fixture {
  return buildFixture({ league, home, away, date, kickoff, index });
}

export function buildFixtures(date: string): Fixture[] {
  const fixtures: Fixture[] = [];
  for (const league of LEAGUES) {
    const teams = leagueTeams(league.id);
    const rng = rngFor("fixtures", date, league.id);
    const shuffled = shuffle(teams, rng);
    const count = Math.min(3, Math.floor(teams.length / 4));
    const pool = KICKOFF_POOL[league.id] ?? ["15:00", "17:30", "20:00"];
    for (let i = 0; i < count; i += 1) {
      const home = shuffled[i * 2];
      const away = shuffled[i * 2 + 1];
      if (!home || !away) break;
      // Bias kickoff assignment so stronger ties land in later slots.
      const strength = home.rating + away.rating;
      const slot = strength > 165 ? 2 + (i % 2) : i % pool.length;
      const kickoff = pool[Math.min(slot, pool.length - 1)];
      fixtures.push(buildOne(league, home, away, date, kickoff, i));
    }
  }
  return fixtures.sort((a, b) => a.kickoffLabel.localeCompare(b.kickoffLabel) || a.leagueName.localeCompare(b.leagueName));
}
