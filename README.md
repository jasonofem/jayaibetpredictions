# JAYA.AI — matchday prediction desk

A football prediction product that does more than list 1X2 tips. For every matchday it:

1. **Prices every match** with a Dixon–Coles adjusted bivariate Poisson goal model built from attack/defence
   strength, recent form, home edge and league scoring baselines.
2. **Scans nine SportyBet-style market families** off the same scoreline matrix — 1X2, double chance, total goals,
   BTTS, team totals, Asian handicap, bet-builder combos, win-either-half and correct score.
3. **Filters for edge**: model probability minus the implied probability of the price. Only positive-edge
   selections with enough structural reliability qualify.
4. **Compiles a slip ladder** — 30x, 50x, 75x, 100x, 150x, 200x — by searching one-leg-per-fixture combinations
   for the build with the highest joint win probability that still clears each payout target.
5. **Audits itself** with a 14-matchday calibration backtest, so the strike rate on screen can be compared with
   what the model actually expected.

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

The repo ships with `ODDS_FEED=demo`: fixtures, form and prices are generated deterministically per date, so a
review of "today" is reproducible tomorrow. The model and compiler never read the feed directly — they consume
normalised match records — so a live odds provider can be dropped in behind `lib/model/markets.ts` and
`lib/data/fixtures.ts` without touching the engine. See `.env.example`.

## Honest limits

- No injuries, line movement, rotation or weather data is wired in yet.
- Demo prices are synthetic; a real bookmaker's margin and limits change every slip's expectation.
- Accumulators multiply variance. A ~1% joint chance wins once in a hundred tries, regardless of how good the edge
  is on each leg.
- The backtest is a **calibration harness**, not a record of live settled bets, and it is labelled as such in the UI.

18+ only. Betting carries a risk of loss.
