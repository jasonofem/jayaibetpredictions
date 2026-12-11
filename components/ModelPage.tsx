"use client";

import { useMemo } from "react";
import { Boxes, Braces, Cpu, Database, GitBranch, Radar, ShieldAlert, Terminal } from "lucide-react";
import type { BacktestResult, Board } from "@/lib/types";
import { feedBadge, pct, pts } from "@/lib/format";
import { Badge, SectionTitle, StatTile } from "@/components/ui";

const PIPELINE = [
  {
    icon: <Database className="h-4 w-4" />,
    title: "1 · Ingest",
    body: "Fixtures, form, head-to-head and prices are normalised into one match record. The demo feed ships deterministic matchdays so the board is stable inside a day and reproducible for review.",
  },
  {
    icon: <Cpu className="h-4 w-4" />,
    title: "2 · Goal model",
    body: "Each side gets an expected-goals rate from attack/defence ratings, recent form, home edge and league scoring baselines. A Dixon-Coles correction rebuilds the low-score cells, then the 10×10 matrix is re-normalised.",
  },
  {
    icon: <Radar className="h-4 w-4" />,
    title: "3 · Market scan",
    body: "Nine market families are priced off the same matrix — 1X2, double chance, totals, BTTS, team totals, Asian handicap, bet-builder combos, win-either-half and correct score. Edge is model probability minus implied probability.",
  },
  {
    icon: <GitBranch className="h-4 w-4" />,
    title: "4 · Slip solver",
    body: "A beam search over one-leg-per-fixture combinations maximises Σ log(p) while landing inside ±8% of each payout target, with league-exposure caps and correlation warnings attached to every build.",
  },
];

const LIMITS = [
  "Line-ups, injuries, rotation and weather are not in the feed yet — those move real prices more than any goal model.",
  "Prices are synthetic. A live bookmaker's margin and limits change every accumulator's true expectation.",
  "The model is deliberately conservative on long prices: a 200x build is a 15-leg ticket, not a shortcut.",
  "Accumulators multiply variance. Even a positive-edge model loses the vast majority of high-payout slips.",
];

export function ModelPage({
  board,
  backtest,
  onConnect,
}: {
  board: Board;
  backtest: BacktestResult;
  onConnect: () => void;
}) {
  const coverage = useMemo(() => {
    const map = new Map<string, { n: number; rel: number; edge: number }>();
    for (const pick of board.pool) {
      const e = map.get(pick.group) ?? { n: 0, rel: 0, edge: 0 };
      e.n += 1;
      e.rel += pick.reliability;
      e.edge += pick.edge;
      map.set(pick.group, e);
    }
    return [...map.entries()]
      .map(([label, v]) => ({
        label,
        n: v.n,
        rel: v.rel / v.n,
        edge: v.edge / v.n,
      }))
      .sort((a, b) => b.n - a.n);
  }, [board.pool]);

  const totalMarkets = board.fixtures.reduce((a, f) => a + f.markets.length, 0);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/60 p-5 md:p-7">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <Badge tone="mint">{board.meta.model}</Badge>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">
              Under the hood
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-fog">
              Four stages, one probability engine. Everything on the board traces back to the same scoreline matrix,
              which is why a 1X2 price, a team-total price and a bet-builder combo never disagree with each other.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="Markets priced" value={totalMarkets} sub="per matchday" />
            <StatTile label="Legs scanned" value={board.pool.length} sub="after edge filter" tone="mint" />
            <StatTile label="Leagues" value={board.meta.leagues} sub="10 countries" tone="emerald" />
          </div>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {PIPELINE.map((step) => (
          <div key={step.title} className="rounded-2xl border border-line bg-panel/60 p-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-mint/10 text-mint">
              {step.icon}
            </div>
            <div className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white">{step.title}</div>
            <p className="mt-2 text-[11px] leading-relaxed text-fog">{step.body}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle kicker="Coverage" title="Market families" right={<Badge tone="neutral">SportyBet-style</Badge>} />
          <div className="overflow-hidden rounded-xl border border-line/60">
            <div className="grid grid-cols-[1fr_52px_64px_56px] gap-2 border-b border-line bg-white/[0.02] px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-ash">
              <div>Family</div>
              <div className="text-right">Legs</div>
              <div className="text-right">Reliab.</div>
              <div className="text-right">Avg edge</div>
            </div>
            {coverage.map((c) => (
              <div
                key={c.label}
                className="grid grid-cols-[1fr_52px_64px_56px] items-center gap-2 border-b border-line/40 px-3 py-2 text-[11px] last:border-0"
              >
                <div className="text-white">{c.label}</div>
                <div className="num text-right text-fog">{c.n}</div>
                <div className="num text-right text-fog">{pct(c.rel, 0)}</div>
                <div className="num text-right text-emerald">{pts(c.edge)}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-ash">
            Reliability discounts market families the model trusts less (win-either-half and correct score carry
            heavy structural noise). Low-reliability legs need a bigger edge to qualify.
          </p>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle
            kicker="Feed"
            title="Data source"
            right={
              <Badge tone={feedBadge(board.meta).tone}>{feedBadge(board.meta).label}</Badge>
            }
          />
          <div className="space-y-3">
            <FeedRow
              icon={<Database className="h-3.5 w-3.5" />}
              name="Sports feed"
              status={board.meta.providerLabel}
              tone={
                board.meta.source === "LIVE_FEED"
                  ? "emerald"
                  : board.meta.source === "SAMPLE_FEED"
                    ? "amber"
                    : board.meta.fallback
                      ? "rose"
                      : "amber"
              }
              note={`${board.meta.fixtures} fixtures · synced ${new Date(board.meta.syncedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} WAT`}
            />
            <FeedRow
              icon={<Boxes className="h-3.5 w-3.5" />}
              name="Prices"
              status={board.meta.oddsProviderLabel}
              note={
                board.meta.oddsProviderId === "model"
                  ? "Model closing line calibrated to SportyBet: probability + margin, then the SportyBet haircut."
                  : "Live bookmaker prices merged per market, then recalibrated to SportyBet; gaps stay model-priced."
              }
            />
            <FeedRow
              icon={<ShieldAlert className="h-3.5 w-3.5" />}
              name="Connection errors"
              status={board.meta.error ? "Attention" : "None"}
              tone={board.meta.error ? "rose" : "emerald"}
              note={board.meta.error ?? "No feed errors on the current sync."}
            />
          </div>

          <button
            onClick={onConnect}
            className="mt-4 w-full rounded-xl border border-mint/30 bg-mint/[0.07] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-mint transition hover:bg-mint/15"
          >
            Manage data connection
          </button>

          <div className="mt-3 rounded-xl border border-line/60 bg-black/30 p-3 font-mono text-[10px] leading-relaxed text-fog">
            <div className="text-ash"># .env.local (server default)</div>
            <div>SPORTS_PROVIDER=api-football</div>
            <div>SPORTS_API_KEY=</div>
            <div>ODDS_PROVIDER=the-odds-api</div>
            <div>ODDS_API_KEY=</div>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ash">
            Keys entered in the UI live in this browser only and travel with each board request. Server env keys make
            the live feed the default for every visitor.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-panel/60 p-4">
        <SectionTitle kicker="Machine access" title="JSON endpoints" right={<Badge tone="neutral"><Braces className="h-3 w-3" /> API</Badge>} />
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-line/60 bg-black/30 p-3">
            <div className="flex items-center gap-2 text-[11px] text-mint">
              <Terminal className="h-3.5 w-3.5" /> GET /api/board
            </div>
            <pre className="mt-2 overflow-x-auto text-[10px] leading-relaxed text-fog">{`{
  "meta": { "date": "${board.meta.date}", "fixtures": ${board.meta.fixtures}, "picks": ${board.meta.picks} },
  "fixtures": [ { "home": "...", "markets": [ ... ] } ],
  "picks": [ { "selection": "...", "odds": 1.62, "edge": 0.031 } ],
  "pool": [ ... ],
  "slips": [ { "target": 100, "achieved": 96.4, "legs": [ ... ] } ]
}`}</pre>
          </div>
          <div className="rounded-xl border border-line/60 bg-black/30 p-3">
            <div className="flex items-center gap-2 text-[11px] text-mint">
              <Terminal className="h-3.5 w-3.5" /> GET /api/backtest?days=14
            </div>
            <pre className="mt-2 overflow-x-auto text-[10px] leading-relaxed text-fog">{`{
  "days": ${backtest.days},
  "settledLegs": ${backtest.settledLegs},
  "hitRate": ${backtest.hitRate.toFixed(3)},
  "roi": ${backtest.roi.toFixed(3)},
  "calibration": [ ... ],
  "byMarket": [ ... ],
  "slips": [ { "target": 30, "built": 14, "won": 3 } ]
}`}</pre>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-rose/20 bg-rose/[0.04] p-4">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-rose">
          <ShieldAlert className="h-3.5 w-3.5" /> Known limits
        </div>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {LIMITS.map((l) => (
            <li key={l} className="flex gap-2 text-[11px] leading-relaxed text-fog">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose/60" />
              {l}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] leading-relaxed text-ash">
          Model output is an estimate, not insider knowledge. Betting is negative expected value for most
          participants once the bookmaker margin is included; a positive model edge is a hypothesis that needs
          live results to confirm.
        </p>
      </section>
    </div>
  );
}

function FeedRow({
  icon,
  name,
  status,
  note,
  tone = "amber",
}: {
  icon: React.ReactNode;
  name: string;
  status: string;
  note: string;
  tone?: "amber" | "emerald" | "rose";
}) {
  return (
    <div className="rounded-xl border border-line/60 bg-white/[0.015] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-medium text-white">
          <span className="text-mint">{icon}</span>
          {name}
        </div>
        <span
          className={
            tone === "emerald"
              ? "num text-[9px] uppercase tracking-[0.1em] text-emerald"
              : tone === "rose"
                ? "num text-[9px] uppercase tracking-[0.1em] text-rose"
                : "num text-[9px] uppercase tracking-[0.1em] text-amber"
          }
        >
          {status}
        </span>
      </div>
      <p className="mt-1.5 text-[10px] leading-relaxed text-ash">{note}</p>
    </div>
  );
}
