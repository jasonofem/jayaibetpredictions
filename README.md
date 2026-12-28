# JAYA.AI — matchday prediction desk

A football prediction product that does more than list 1X2 tips. For every matchday it:

1. **Prices every match** with a Dixon–Coles adjusted bivariate Poisson goal model built from attack/defence
   strength, recent form, home edge and league scoring baselines.
2. **Scans nine SportyBet market families** off the same scoreline matrix — 1X2, double chance, total goals,
   BTTS, team totals (1.5 and 2.5 lines only, because SportyBet does not post 0.5 on most fixtures), Asian
   handicap, bet-builder combos, win-either-half and correct score.
3. **Filters for edge**: model probability minus the implied probability of the price. Only positive-edge
   selections with enough structural reliability qualify.
4. **Compiles a slip ladder** — 30x, 50x, 75x, 100x, 150x, 200x — by searching one-leg-per-fixture combinations
   for the build with the highest joint win probability that still clears each payout target.
5. **Audits itself** with a 14-matchday calibration backtest, so the strike rate on screen can be compared with
   what the model actually expected.

## SportyBet calibration

The board does not pretend SportyBet pays fair prices. Every number is converted to what the ticket actually
returns before the compiler sees it:

| Market family | Calibration |
| --- | --- |
| 1X2 | −2.5% |
| Double chance | −3.0% |
| Total goals | −3.5% |
| BTTS | −4.0% |
| Team totals / Asian handicap | −5.0% |
| Win either half | −5.0% |
| Bet builder | −6.0% |
| Correct score | −8.0% |

Prices that come from SportyBet's own feed skip the conversion (they are already the counter price); prices from
ESPN/DraftKings get the same haircut, so the ladder is quoted on one basis. Because of that the compiler lands
**on** each rung rather than under it: a 100x slip prints at ~100x instead of 85x, and a rung it cannot build is
shown as "not constructible" instead of being back-filled with a shorter slip.

`/api/ladder` returns the same rungs as JSON with every leg and its SportyBet price, so a slip can be checked
without loading the board. Rungs the day's pool cannot reach are omitted rather than back-filled with a shorter
slip, and the UI prints them as "not constructible today".

Team-total markets carry 1.5 and 2.5 only — the 0.5 lines that SportyBet frequently omits are gone from the
catalogue, so the board never offers a leg you cannot actually place.

## Empty matchdays

An empty date is never shown as a mixed slate and never silently becomes demo data. The board probes forward up to
six days and hands over to the first matchday that has fixtures, with a note naming both dates; the Results tab
records against the matchday actually shown, not the date that was asked for. Rolling only moves forward, only
from today or a future date, and a historical date stays pinned. `npm run roll-check` covers those rules.

If nothing within the window has fixtures, or ESPN is unreachable, the demo slate is shown with an explicit
banner and a Retry button — and failed lookups are cached for 45 seconds instead of four minutes, so a blip
cannot pin the demo board.

## Results ledger (Neon)

The board is computed on every request and nothing is stored by default. To keep a real record of what was
published — and what actually happened — connect a Postgres (Neon) database:

1. Vercel dashboard → this project → **Storage** → **Create Database** → **Neon** (Free), region **AWS us-east-1**
   so it sits beside the functions in `iad1`.
2. Connect it to `jayaibet-predictions` for **Production, Preview and Development**. Vercel injects
   `DATABASE_URL` (plus `DATABASE_URL_UNPOOLED`, `PGHOST`, …) automatically.
3. **Redeploy** — environment variables only apply to a new build.

With `DATABASE_URL` present, the Results tab fills itself. Without it the tab explains the setup and every other
page behaves exactly as before, so the app never crashes on a missing database.

What is stored, and when:

| Table | Holds | Written by |
| --- | --- | --- |
| `slips` | one row per published rung: matchday, target, achieved odds, joint chance, risk grade, status | `/api/cron/record` (08:30 WAT) or the **Record today** button |
| `slip_legs` | the exact legs: fixture, market key, selection, SportyBet price, model probability, final score, verdict | same as above |

A rung is inserted once. Re-recording the same matchday never rewrites an existing row, so a slip cannot be
improved after kickoff. Only `LIVE_FEED` matchdays are recorded — demo and sample boards are skipped.

Grading is automatic: `/api/cron/settle` (23:30 WAT) reads ESPN final scores for today and yesterday and settles
every pending leg through the same `settleKey` used by the backtest. A rung is lost as soon as one leg loses,
won when every leg wins, and shown as “Won · leg void” when a leg cannot be graded from a full-time score
(win-either-half needs half-time data the feed does not carry).

Endpoints: `GET /api/results` (history JSON), `POST /api/results` with `{"action":"record"|"settle"|"sync"}`,
and the two cron routes. Set `CRON_SECRET` to require `Authorization: Bearer $CRON_SECRET` on the cron paths.

`npm run results-check` exercises the whole ledger against an in-memory Postgres (PGlite): record, re-record,
settle, re-settle and history all run without a network or credentials.

## Live deployment

Production build connected to the keyless ESPN football feed:
**https://jayaibetpredictions.vercel.app**

No environment variables, keys or setup steps are required — open it and the board is already live. Nothing on that
host is tennis/basketball/NFL: the adapter only ever queries the nine football league slugs.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # production build
```

## What's in the box

| Area | Path | Notes |
| --- | --- | --- |
| Goal model | `lib/model/poisson.ts` | Poisson pmf, Dixon–Coles low-score correction, market helpers |
| Market pricing | `lib/model/markets.ts` | Nine market families, synthetic closing line, margin + reliability |
| Fixtures & form | `lib/data/fixtures.ts`, `lib/data/leagues.ts` | 10 leagues, deterministic matchday generation |
| Pick scanner | `lib/engine/picks.ts` | Eligibility, edge scoring, tiering, per-fixture bench |
| Slip compiler | `lib/engine/slips.ts` | Beam search over leg combinations, league caps, risk grading |
| Settlement | `lib/engine/settle.ts` | Grades a market key against a final score |
| Backtest | `lib/engine/backtest.ts` | 14-day calibration harness with deliberate model error |
| JSON API | `app/api/board`, `app/api/backtest` | Board + pool + ladder, and the calibration report |
| UI | `app/page.tsx`, `components/*` | Matchday board, fixture market lab, slip compiler, track record, model notes |

## The daily card: bankers first, then the ladder

The card publishes two tiers, because a 30x ticket that wins one day in twenty is not a strategy:

- **Bankers (2x / 3x / 5x / 10x)** — two to six legs at 60–86% each, built first so they get the cleanest
  fixtures, and never sharing a fixture with another banker. On a real 30-fixture slate the 2x rung wins about
  one day in two; the 10x about one in eight.
- **Long shots (30x / 100x / 200x)** — three rungs, not six. Six rungs needed more distinct fixtures than a normal
  matchday has, so the extra rungs were copies: on 26 Dec the top four rungs shared the same two anchors and both
  failed, killing every slip at once. Every rung now states its true hit rate ("roughly one winning day in N") and
  fixtures are capped at two rungs (three on a thin slate, with a warning). `50x`/`75x`/`150x` are still buildable
  in the slip lab, they are just not published as separate bets.

## The slip compiler

For a target `T`:

- **Pool** — every eligible pick, with the best selection kept in each price band (short / mid / long) so the
  optimiser can build both deep and compact tickets.
- **Search** — beam search keyed on rounded total log-odds. For each bucket we keep the states with the highest
  `Σ log(p)`. A state is only extended while it stays under `T × 1.65` in odds, respects `maxLegs` and the
  per-league cap, and never repeats a fixture.
- **Selection** — among states within ±8% of `T`, pick the highest joint probability, penalising very long builds.
  If nothing lands in tolerance, the nearest constructible build is returned with an explicit warning.
- **Output** — achieved odds, joint probability, a 45%-haircut EV, a risk grade (A–E), correlation warnings and a
  reference code. Everything is recomputable client-side from the pool.

## Data feeds

The engine never reads a provider directly — it consumes normalised match records, so transports are swappable.
**Out of the box the board connects to ESPN's public football feed with no key and no setup.** Football only:
ESPN's tennis, basketball and NFL endpoints are never queried.

| Provider | Type | Key | What it supplies |
| --- | --- | --- | --- |
| **ESPN (keyless, default)** | live | **no** | Fixtures + kickoffs, real league tables (GF/GA, W/D/L), last-5 form, venue, and DraftKings/Bet365 1X2 + O/U prices |
| API-Football (`api-sports.io`) | live | yes | Fixtures by date + league standings; use when you want your own quota/coverage |
| SportyBet (direct public endpoints) | live | no | Upcoming events + prices for 1X2, DC, O/U, BTTS |
| The Odds API | live | yes | H2H, totals and BTTS prices across the covered leagues |
| Sample payload | offline | no | API-Football-shaped payload for testing the mapping layer |
| Demo feed | offline | no | Deterministic matchday generator |

ESPN coverage (all football): Premier League, LaLiga, Bundesliga, Serie A, Ligue 1, Eredivisie, Primeira Liga,
Saudi Pro League, Championship. Anything outside that list is skipped and counted, never guessed.

**Auto-detection order** (`lib/providers/index.ts`): explicit request → `SPORTS_PROVIDER` / `ODDS_PROVIDER` env →
`SPORTS_API_KEY` (API-Football) → **ESPN keyless** → demo. The odds leg mirrors the sports leg: The Odds API when a
key exists, otherwise ESPN's DraftKings book, otherwise model pricing. `SPORTS_DISABLE_ESPN=1` forces the demo board.

**Empty days roll forward:** when no date is requested and today has no fixtures (Monday, international break), the
desk serves the next matchday within four days and says so in the notes, instead of showing a demo slate.

**Connecting from the UI:** the badge in the header (`LIVE · ESPN (keyless)`) opens the connection panel. It
defaults to *Automatic*; manual providers and key fields (API-Football, The Odds API) stay available for anyone who
prefers their own quota. Keys are stored in `localStorage` and sent as `x-sports-key` /
`x-odds-key` headers on each board request — never in a URL and never persisted server-side. Set env keys on the
host instead to make live the default for every visitor.

**Sandbox note:** the build sandbox used to develop this repo blocks outbound HTTP, so a `localhost` preview there
reports `Upstream unreachable: fetch failed` and shows the demo board with the error surfaced. Deployed on any normal
host (Vercel, Fly, a VPS) the same code goes live with no configuration. The adapters are verified without network in
`scripts/espn-check.ts` (contract) and `scripts/espn-board-check.ts` (stubbed end-to-end board), plus the older mock:

```bash
node scripts/mock-feed.mjs                       # mock API-Football / Odds API / SportyBet on :4001
npx tsx --tsconfig scripts/tsconfig.json scripts/feed-check.ts
```

### JSON API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/board?date=YYYY-MM-DD&provider=api-football&oddsProvider=the-odds-api` | Board, picks, pool, ladder |
| `GET /api/feed-status` | Provider catalogue + which keys the server has |
| `GET /api/backtest?days=14` | Calibration report (always demo history) |

Board requests accept `x-sports-key`, `x-odds-key`, `x-sports-provider`, `x-odds-provider` and
`x-sports-host` (RapidAPI) headers. Responses include `meta.source` (`DEMO_FEED` / `LIVE_FEED` /
`SAMPLE_FEED`), `meta.providerLabel`, `meta.fallback`, `meta.error` and merge notes — the UI renders those
verbatim so a failed sync is never presented as live data.

## Honest limits

- Line-ups, injuries, rotation and weather are not in the feed yet.
- Without an odds key, prices are the model's synthetic closing line; with one, live prices replace them per
  market and the edge is measured against the actual book.
- Provider payloads change. Adapters are defensive (fuzzy team/league matching, tolerant parsing) but a renamed
  competition can still drop fixtures — the board then falls back and shows why.
- Accumulators multiply variance. A ~1% joint chance wins once in a hundred tries, regardless of how good the edge
  is on each leg. The ledger is public for exactly this reason: 32 published long-shot rungs over seven matchdays
  produced zero wins, while 67% of their individual legs landed.
- The backtest is a **calibration harness**, not a record of live settled bets, and it is labelled as such in the UI.

18+ only. Betting carries a risk of loss.
