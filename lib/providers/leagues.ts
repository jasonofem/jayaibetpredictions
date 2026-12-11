import { LEAGUES, TEAMS } from "@/lib/data/leagues";
import type { Team } from "@/lib/types";

export interface ProviderLeagueMap {
  leagueId: string;
  apiFootball?: number[];
  oddsApi?: string[];
  sportybet?: string[];
  espn?: string[];
  aliases: string[];
}

export const PROVIDER_LEAGUES: ProviderLeagueMap[] = [
  { leagueId: "epl", espn: ["eng.1"], apiFootball: [39], oddsApi: ["soccer_epl"], aliases: ["premier league", "epl", "english premier league"] },
  { leagueId: "laliga", espn: ["esp.1"], apiFootball: [140], oddsApi: ["soccer_spain_la_liga"], aliases: ["laliga", "la liga", "primera division", "spanish la liga"] },
  { leagueId: "seriea", espn: ["ita.1"], apiFootball: [135], oddsApi: ["soccer_italy_serie_a"], aliases: ["serie a", "italian serie a"] },
  { leagueId: "bundesliga", espn: ["ger.1"], apiFootball: [78], oddsApi: ["soccer_germany_bundesliga"], aliases: ["bundesliga", "german bundesliga"] },
  { leagueId: "ligue1", espn: ["fra.1"], apiFootball: [61], oddsApi: ["soccer_france_ligue_one"], aliases: ["ligue 1", "french ligue 1", "ligue 1 uber eats"] },
  { leagueId: "eredivisie", espn: ["ned.1"], apiFootball: [88], oddsApi: ["soccer_netherlands_eredivisie"], aliases: ["eredivisie", "dutch eredivisie"] },
  { leagueId: "ligaportugal", espn: ["por.1"], apiFootball: [94], oddsApi: ["soccer_portugal_primeira_liga"], aliases: ["primeira liga", "liga portugal", "portuguese primeira liga"] },
  { leagueId: "saudi", espn: ["ksa.1"], apiFootball: [307], oddsApi: ["soccer_saudi_arabia_pro_league"], aliases: ["saudi pro league", "saudi professional league"] },
  { leagueId: "championship", espn: ["eng.2"], apiFootball: [40], oddsApi: ["soccer_england_championship"], aliases: ["championship", "efl championship"] },
  { leagueId: "npfl", apiFootball: [399], oddsApi: ["soccer_nigeria_npfl"], aliases: ["npfl", "nigeria premier league", "nigerian premier football league"] },
];

export const KNOWN_LEAGUE_IDS = new Set(LEAGUES.map((l) => l.id));

export function normaliseName(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(fc|cf|sc|afc|ac|as|ss|ssc|club|calcio|the|de|cd|ud|sv|vfl|vfb|tsg|fsv)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TEAM_ALIASES: Record<string, string> = {

  "tottenham hotspur": "tottenham",
  "wolverhampton wanderers": "wolverhampton",
  "afc bournemouth": "bournemouth",
  "brighton hove albion": "brighton",
  "olympique marseille": "marseille",
  "olympique lyonnais": "lyon",
  "stade rennais": "rennes",
  "stade brestois": "brest",
  "lille osc": "lille",
  "ogc nice": "nice",
  "rc lens": "lens",
  "hellas verona": "verona",
  "paris fc": "paris fc",
  "man utd": "manchester united",
  "man united": "manchester united",
  "man city": "manchester city",
  "spurs": "tottenham",
  "wolves": "wolverhampton",
  "brighton and hove albion": "brighton",
  "newcastle": "newcastle united",
  "west ham united": "west ham",
  "nottingham forest": "nottingham forest",
  "leicester": "leicester city",
  "ipswich": "ipswich town",
  "southampton": "southampton",
  "paris sg": "paris saint germain",
  "paris st germain": "paris saint germain",
  "psg": "paris saint germain",
  "monaco": "as monaco",
  "marseille": "marseille",
  "lyon": "lyon",
  "lille": "lille",
  "borussia monchengladbach": "borussia m gladbach",
  "monchengladbach": "borussia m gladbach",
  "gladbach": "borussia m gladbach",
  "borussia dortmund": "borussia dortmund",
  "dortmund": "borussia dortmund",
  "bayern": "bayern munich",
  "bayern munchen": "bayern munich",
  "leverkusen": "bayer leverkusen",
  "leipzig": "rb leipzig",
  "stuttgart": "vfb stuttgart",
  "frankfurt": "eintracht frankfurt",
  "wolfsburg": "wolfsburg",
  "mainz": "mainz 05",
  "union berlin": "union berlin",
  "werder": "werder bremen",
  "st pauli": "st pauli",
  "internazionale": "inter",
  "inter milan": "inter",
  "ac milan": "milan",
  "milan": "milan",
  "juve": "juventus",
  "atalanta bc": "atalanta",
  "as roma": "roma",
  "ss lazio": "lazio",
  "napoli": "napoli",
  "fiorentina": "fiorentina",
  "bologna": "bologna",
  "torino": "torino",
  "udinese": "udinese",
  "genoa": "genoa",
  "como": "como",
  "parma": "parma",
  "empoli": "empoli",
  "cagliari": "cagliari",
  "verona": "verona",
  "lecce": "lecce",
  "venezia": "venezia",
  "monza": "monza",
  "real madrid": "real madrid",
  "atletico": "atletico madrid",
  "atletico de madrid": "atletico madrid",
  "athletic bilbao": "athletic club",
  "athletic": "athletic club",
  "real sociedad": "real sociedad",
  "real betis": "real betis",
  "betis": "real betis",
  "barcelona": "barcelona",
  "barca": "barcelona",
  "girona": "girona",
  "sevilla": "sevilla",
  "osasuna": "osasuna",
  "valencia": "valencia",
  "rayo": "rayo vallecano",
  "celta": "celta vigo",
  "mallorca": "mallorca",
  "getafe": "getafe",
  "alaves": "deportivo alaves",
  "espanyol": "espanyol",
  "las palmas": "las palmas",
  "leganes": "leganes",
  "valladolid": "real valladolid",
  "psv": "psv",
  "psv eindhoven": "psv",
  "ajax": "ajax",
  "feyenoord": "feyenoord",
  "twente": "fc twente",
  "az": "az alkmaar",
  "az alkmaar": "az alkmaar",
  "utrecht": "fc utrecht",
  "go ahead eagles": "go ahead eagles",
  "nec": "nec nijmegen",
  "nijmegen": "nec nijmegen",
  "heerenveen": "heerenveen",
  "sparta rotterdam": "sparta rotterdam",
  "fortuna sittard": "fortuna sittard",
  "groningen": "fc groningen",
  "heracles": "heracles",
  "pec zwolle": "pec zwolle",
  "zwolle": "pec zwolle",
  "rkc": "rkc waalwijk",
  "willem ii": "willem ii",
  "almere city": "almere city",
  "sporting": "sporting cp",
  "sporting lisbon": "sporting cp",
  "benfica": "benfica",
  "porto": "fc porto",
  "braga": "braga",
  "vitoria": "vitoria guimaraes",
  "vitoria sc": "vitoria guimaraes",
  "moreirense": "moreirense",
  "famalicao": "famalicao",
  "santa clara": "santa clara",
  "gil vicente": "gil vicente",
  "estoril": "estoril",
  "arouca": "arouca",
  "boavista": "boavista",
  "rio ave": "rio ave",
  "nacional": "nacional",
  "casa pia": "casa pia",
  "estrela": "estrela amadora",
  "estrela amadora": "estrela amadora",
  "farense": "farense",
  "avs": "avs",
  "al hilal": "al hilal",
  "al nassr": "al nassr",
  "al ittihad": "al ittihad",
  "al ahli": "al ahli",
  "al qadsiah": "al qadsiah",
  "al shabab": "al shabab",
  "al ettifaq": "al ettifaq",
  "al taawoun": "al taawoun",
  "al fateh": "al fateh",
  "al khaleej": "al khaleej",
  "al fayha": "al fayha",
  "damac": "damac",
  "al riyadh": "al riyadh",
  "al wehda": "al wehda",
  "al raed": "al raed",
  "al okhdood": "al okhdood",
  "al orobah": "al orobah",
  "al kholood": "al kholood",
  "leeds": "leeds united",
  "burnley": "burnley",
  "sheffield utd": "sheffield united",
  "sunderland": "sunderland",
  "middlesbrough": "middlesbrough",
  "coventry": "coventry city",
  "west brom": "west brom",
  "west bromwich albion": "west brom",
  "watford": "watford",
  "norwich": "norwich city",
  "bristol city": "bristol city",
  "millwall": "millwall",
  "blackburn": "blackburn",
  "swansea": "swansea city",
  "qpr": "qpr",
  "preston": "preston",
  "hull": "hull city",
  "stoke": "stoke city",
  "cardiff": "cardiff city",
  "derby": "derby county",
  "portsmouth": "portsmouth",
  "plymouth": "plymouth argyle",
  "luton": "luton town",
  "enyimba": "enyimba",
  "remo stars": "remo stars",
  "rangers": "rangers intl",
  "kano pillars": "kano pillars",
  "rivers united": "rivers united",
  "plateau united": "plateau united",
  "lobi stars": "lobi stars",
  "shooting stars": "shooting stars",
  "bendel insurance": "bendel insurance",
  "kwara united": "kwara united",
  "akwa united": "akwa united",
  "sunshine stars": "sunshine stars",
};

const teamIndex = new Map<string, Team>();
for (const team of TEAMS) {
  teamIndex.set(normaliseName(team.name), team);
  teamIndex.set(normaliseName(team.short), team);
}
for (const [alias, target] of Object.entries(TEAM_ALIASES)) {
  const team = teamIndex.get(normaliseName(target));
  if (team) teamIndex.set(normaliseName(alias), team);
}

export function resolveTeam(name: string): Team | null {
  const key = normaliseName(name);
  const direct = teamIndex.get(key);
  if (direct) return direct;
  const aliased = TEAM_ALIASES[key];
  if (aliased) {
    const team = teamIndex.get(normaliseName(aliased));
    if (team) return team;
  }
  // Token-overlap fallback: "Athletic Club Bilbao" -> "Athletic Club".
  const tokens = new Set(key.split(" "));
  let best: { team: Team; score: number } | null = null;
  for (const [candidate, team] of teamIndex) {
    const cand = candidate.split(" ");
    const overlap = cand.filter((t) => tokens.has(t)).length;
    if (overlap < 2) continue;
    const score = overlap / Math.max(cand.length, tokens.size);
    if (!best || score > best.score) best = { team, score };
  }
  return best && best.score >= 0.5 ? best.team : null;
}

export function resolveLeague(name: string, country?: string, providerId?: number | string): string {
  if (providerId !== undefined) {
    for (const map of PROVIDER_LEAGUES) {
      if (map.apiFootball?.includes(Number(providerId))) return map.leagueId;
      if (map.oddsApi?.includes(String(providerId))) return map.leagueId;
    }
  }
  const n = normaliseName(`${name} ${country ?? ""}`);
  for (const map of PROVIDER_LEAGUES) {
    if (map.aliases.some((alias) => n.includes(normaliseName(alias)))) return map.leagueId;
  }
  return "";
}
