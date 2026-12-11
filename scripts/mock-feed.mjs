// Local stand-in for API-Football, The Odds API and SportyBet endpoints.
// Used to exercise the live pipeline without outbound network access.
import http from "node:http";

const DATE = process.env.MOCK_DATE || "2026-12-11";

const fixtures = [
  { id: 9001, league: 39, leagueName: "Premier League", country: "England", home: "Arsenal", away: "Chelsea", time: "15:00", venue: "Emirates Stadium" },
  { id: 9002, league: 39, leagueName: "Premier League", country: "England", home: "Liverpool", away: "Everton", time: "17:30", venue: "Anfield" },
  { id: 9003, league: 140, leagueName: "LaLiga", country: "Spain", home: "Real Madrid", away: "Girona", time: "18:30", venue: "Santiago Bernabeu" },
  { id: 9004, league: 140, leagueName: "LaLiga", country: "Spain", home: "Athletic Club", away: "Real Betis", time: "21:00", venue: "San Mames" },
  { id: 9005, league: 135, leagueName: "Serie A", country: "Italy", home: "Inter", away: "Napoli", time: "20:45", venue: "San Siro" },
  { id: 9006, league: 78, leagueName: "Bundesliga", country: "Germany", home: "Bayern Munich", away: "Mainz 05", time: "17:30", venue: "Allianz Arena" },
  { id: 9007, league: 61, leagueName: "Ligue 1", country: "France", home: "Paris Saint-Germain", away: "Lyon", time: "20:45", venue: "Parc des Princes" },
  { id: 9008, league: 88, leagueName: "Eredivisie", country: "Netherlands", home: "PSV", away: "Ajax", time: "14:30", venue: "Philips Stadion" },
  { id: 9009, league: 94, leagueName: "Liga Portugal", country: "Portugal", home: "Benfica", away: "Sporting CP", time: "21:15", venue: "Da Luz" },
  { id: 9010, league: 307, leagueName: "Saudi Pro League", country: "Saudi Arabia", home: "Al Hilal", away: "Al Nassr", time: "19:00", venue: "Kingdom Arena" },
  { id: 9011, league: 40, leagueName: "Championship", country: "England", home: "Leeds United", away: "Burnley", time: "15:00", venue: "Elland Road" },
  { id: 9012, league: 399, leagueName: "NPFL", country: "Nigeria", home: "Enyimba", away: "Remo Stars", time: "16:00", venue: "Enyimba Stadium" },
];

const tables = [
  { league: 39, name: "Premier League", teams: [["Arsenal", 15, 11, 3, 1, 34, 12], ["Liverpool", 15, 12, 2, 1, 36, 14], ["Chelsea", 15, 8, 4, 3, 28, 19], ["Everton", 15, 5, 4, 6, 15, 18]] },
  { league: 140, name: "LaLiga", teams: [["Real Madrid", 15, 12, 2, 1, 33, 11], ["Girona", 15, 6, 4, 5, 22, 21], ["Athletic Club", 15, 8, 5, 2, 24, 14], ["Real Betis", 15, 6, 5, 4, 21, 19]] },
  { league: 135, name: "Serie A", teams: [["Inter", 15, 11, 3, 1, 31, 12], ["Napoli", 15, 10, 4, 1, 26, 11]] },
  { league: 78, name: "Bundesliga", teams: [["Bayern Munich", 14, 12, 1, 1, 44, 12], ["Mainz 05", 14, 6, 4, 4, 20, 18]] },
  { league: 61, name: "Ligue 1", teams: [["Paris Saint-Germain", 15, 12, 3, 0, 38, 10], ["Lyon", 15, 7, 4, 4, 24, 20]] },
  { league: 88, name: "Eredivisie", teams: [["PSV", 15, 13, 2, 0, 46, 12], ["Ajax", 15, 8, 3, 4, 30, 22]] },
  { league: 94, name: "Liga Portugal", teams: [["Benfica", 14, 10, 3, 1, 30, 10], ["Sporting CP", 14, 11, 2, 1, 32, 9]] },
  { league: 307, name: "Saudi Pro League", teams: [["Al Hilal", 14, 11, 2, 1, 34, 12], ["Al Nassr", 14, 10, 3, 1, 33, 15]] },
  { league: 40, name: "Championship", teams: [["Leeds United", 20, 13, 4, 3, 34, 18], ["Burnley", 20, 12, 5, 3, 28, 15]] },
  { league: 399, name: "NPFL", teams: [["Enyimba", 18, 11, 5, 2, 22, 10], ["Remo Stars", 18, 10, 5, 3, 21, 12]] },
];

function fixtureItem(f) {
  return {
    fixture: {
      id: f.id,
      date: `${DATE}T${f.time}:00+01:00`,
      venue: { name: f.venue },
    },
    league: { id: f.league, name: f.leagueName, country: f.country, season: 2026 },
    teams: { home: { name: f.home }, away: { name: f.away } },
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:4001");
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (url.pathname.endsWith("/fixtures")) {
    res.end(JSON.stringify({ get: "fixtures", results: fixtures.length, response: fixtures.map(fixtureItem) }));
    return;
  }
  if (url.pathname.endsWith("/standings")) {
    const leagueId = Number(url.searchParams.get("league"));
    const table = tables.find((t) => t.league === leagueId);
    if (!table) {
      res.end(JSON.stringify({ response: [] }));
      return;
    }
    const rows = table.teams.map(([name, played, w, d, l, gf, ga]) => ({
      team: { name },
      all: { played, win: w, draw: d, lose: l, goals: { for: gf, against: ga } },
      form: "WWDLW",
    }));
    res.end(
      JSON.stringify({
        response: [{ league: { id: leagueId, name: table.name, country: "", standings: [rows] } }],
      }),
    );
    return;
  }
  if (url.pathname.includes("/sports/") && url.pathname.replace(/\/$/, "").endsWith("/odds")) {
    const events = fixtures.map((f) => ({
      id: String(f.id),
      commence_time: `${DATE}T${f.time}:00Z`,
      home_team: f.home,
      away_team: f.away,
      bookmakers: [
        {
          key: "mockbook",
          title: "MockBook",
          markets: [
            {
              key: "h2h",
              outcomes: [
                { name: f.home, price: 1.9 },
                { name: "Draw", price: 3.6 },
                { name: f.away, price: 3.2 },
              ],
            },
            {
              key: "totals",
              outcomes: [
                { name: "Over", point: 2.5, price: 1.75 },
                { name: "Under", point: 2.5, price: 2.05 },
              ],
            },
            {
              key: "btts",
              outcomes: [
                { name: "Yes", price: 1.8 },
                { name: "No", price: 1.95 },
              ],
            },
          ],
        },
      ],
    }));
    res.end(JSON.stringify(events));
    return;
  }
  if (url.pathname.includes("pcUpcomingEvents")) {
    const start = new Date(`${DATE}T16:00:00+01:00`).getTime();
    const tournaments = [
      {
        name: "Premier League",
        events: [
          {
            eventId: "sr:match:1",
            estimateStartTime: start,
            homeTeamName: "Manchester City",
            awayTeamName: "Tottenham",
            markets: [
              { desc: "1X2", outcomes: [{ desc: "Home", odds: "1.62" }, { desc: "Draw", odds: "4.10" }, { desc: "Away", odds: "4.60" }] },
              { desc: "Both Teams to Score", outcomes: [{ desc: "Yes", odds: "1.64" }, { desc: "No", odds: "2.20" }] },
              { desc: "Over/Under", outcomes: [{ desc: "Over 2.5", odds: "1.70" }, { desc: "Under 2.5", odds: "2.10" }] },
              { desc: "Double Chance", outcomes: [{ desc: "Home or Draw", odds: "1.22" }, { desc: "Draw or Away", odds: "1.95" }] },
            ],
          },
          {
            eventId: "sr:match:2",
            estimateStartTime: start + 3600_000,
            homeTeamName: "Newcastle",
            awayTeamName: "Aston Villa",
            markets: [
              { desc: "1X2", outcomes: [{ desc: "Home", odds: "2.05" }, { desc: "Draw", odds: "3.50" }, { desc: "Away", odds: "3.40" }] },
              { desc: "Both Teams to Score", outcomes: [{ desc: "Yes", odds: "1.58" }, { desc: "No", odds: "2.30" }] },
            ],
          },
        ],
      },
    ];
    res.end(JSON.stringify({ bizCode: 10000, data: { totalNum: 2, tournamentList: tournaments } }));
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: "not found", path: url.pathname }));
});

server.listen(4001, "127.0.0.1", () => console.log("mock feed on http://127.0.0.1:4001"));
