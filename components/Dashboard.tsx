"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, BarChart3, BookOpen, Database, Layers, PlugZap, Trash2, X } from "lucide-react";
import type { BacktestResult, Board, Fixture, Pick } from "@/lib/types";
import { cx, dateLabel, feedBadge, odds as fmtOdds, pct } from "@/lib/format";
import { Badge, Logo } from "@/components/ui";
import { ConnectPanel, fetchBoard, readStored } from "@/components/ConnectPanel";
import { Matchday } from "@/components/Matchday";
import { FixtureDetail } from "@/components/FixtureDetail";
import { SlipLab } from "@/components/SlipLab";
import { TrackRecord } from "@/components/TrackRecord";
import { Results } from "@/components/Results";
import { ModelPage } from "@/components/ModelPage";

type Tab = "matchday" | "slips" | "results" | "track" | "model";

const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
  { key: "matchday", label: "Matchday", icon: <Activity className="h-3.5 w-3.5" /> },
  { key: "slips", label: "Slip lab", icon: <Layers className="h-3.5 w-3.5" /> },
  { key: "results", label: "Results", icon: <Database className="h-3.5 w-3.5" /> },
  { key: "track", label: "Track record", icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { key: "model", label: "Model", icon: <BookOpen className="h-3.5 w-3.5" /> },
];

export function Dashboard({ board: initialBoard, backtest }: { board: Board; backtest: BacktestResult }) {
  const [board, setBoard] = useState<Board>(initialBoard);
  const [connectOpen, setConnectOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("matchday");
  const [selected, setSelected] = useState<Fixture | null>(null);
  const [customLegs, setCustomLegs] = useState<Pick[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const added = useMemo(
    () => new Set(customLegs.map((l) => `${l.fixtureId}${l.outcomeKey}`)),
    [customLegs],
  );

  const customTotals = useMemo(() => {
    if (customLegs.length === 0) return null;
    const odds = customLegs.reduce((a, l) => a * l.odds, 1);
    const joint = customLegs.reduce((a, l) => a * l.probability, 1);
    return { odds, joint };
  }, [customLegs]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Reconnect automatically if this browser saved a live configuration.
  useEffect(() => {
    const stored = readStored();
    // Auto mode (empty provider) is the default: try the keyless ESPN feed on load.
    if (stored.provider === "demo") return;
    let cancelled = false;
    fetchBoard(initialBoard.meta.date, stored)
      .then((next) => {
        if (cancelled) return;
        if (next.meta.source === "LIVE_FEED" || next.meta.source === "SAMPLE_FEED") {
          setBoard(next);
          setToast(`Feed reconnected · ${next.meta.providerLabel}`);
        } else if (next.meta.fallback) {
          setToast("Live feed unreachable from this host — demo matchday in use");
        }
      })
      .catch(() => {
        /* silent: demo board stays in place */
      });
    return () => {
      cancelled = true;
    };
  }, [initialBoard.meta.date]);

  // Ask the server again with no date pinned, so an empty day rolls forward to
  // the next matchday instead of dropping straight to the demo slate.
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const next = await fetchBoard("", readStored());
      setBoard(next);
      setToast(
        next.meta.source === "LIVE_FEED" || next.meta.source === "SAMPLE_FEED"
          ? `Live card · ${next.meta.date} · ${next.meta.providerLabel}`
          : "Still no live fixtures — demo matchday kept",
      );
    } catch {
      setToast("Refresh failed — the current card is unchanged");
    } finally {
      setRefreshing(false);
    }
  }, []);

  const addLeg = useCallback(
    (pick: Pick) => {
      const exists = customLegs.some(
        (l) => l.fixtureId === pick.fixtureId && l.outcomeKey === pick.outcomeKey,
      );
      if (exists) {
        setToast("That leg is already in your slip.");
        return;
      }
      const sameMatch = customLegs.find((l) => l.fixtureId === pick.fixtureId);
      if (sameMatch) {
        setCustomLegs((prev) => prev.map((l) => (l.fixtureId === pick.fixtureId ? pick : l)));
        setToast(`One leg per match — swapped to ${pick.selection}.`);
        return;
      }
      setCustomLegs((prev) => [...prev, pick]);
      setToast(`${pick.selection} added @ ${fmtOdds(pick.odds)}`);
    },
    [customLegs],
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 md:px-8">
          <button onClick={() => setTab("matchday")} className="shrink-0">
            <Logo />
          </button>

          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={cx(
                  "flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium transition",
                  tab === t.key
                    ? "bg-white/[0.06] text-white"
                    : "text-fog hover:bg-white/[0.03] hover:text-white",
                )}
              >
                <span className={tab === t.key ? "text-mint" : "text-ash"}>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-lg border border-line bg-panel/60 px-3 py-1.5 sm:flex">
              <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-emerald" />
              <span className="num text-[11px] text-fog">{dateLabel(board.meta.date)}</span>
            </div>
            <div className="hidden rounded-lg border border-line bg-panel/60 px-3 py-1.5 sm:block">
              <span className="num text-[11px] text-white">{board.meta.bankroll.toLocaleString()}</span>
              <span className="ml-1 text-[9px] uppercase tracking-[0.1em] text-ash">bank</span>
            </div>
            <button
              onClick={() => setConnectOpen(true)}
              aria-label="Data connection"
              className={cx(
                "grid h-8 w-8 place-items-center rounded-lg border transition lg:hidden",
                board.meta.source === "LIVE_FEED"
                  ? "border-emerald/30 bg-emerald/10 text-emerald"
                  : board.meta.source === "SAMPLE_FEED"
                    ? "border-sky-400/30 bg-sky-400/10 text-sky-300"
                    : "border-line bg-panel/60 text-fog",
              )}
            >
              <PlugZap className="h-4 w-4" />
            </button>
            <button
              onClick={() => setConnectOpen(true)}
              className={cx(
                "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition lg:inline-flex",
                board.meta.source === "LIVE_FEED"
                  ? "border-emerald/30 bg-emerald/10 text-emerald hover:bg-emerald/20"
                  : board.meta.source === "SAMPLE_FEED"
                    ? "border-sky-400/30 bg-sky-400/10 text-sky-300 hover:bg-sky-400/20"
                    : board.meta.fallback
                      ? "border-rose/30 bg-rose/10 text-rose hover:bg-rose/20"
                      : "border-amber/30 bg-amber/10 text-amber hover:bg-amber/20",
              )}
            >
              <span
                className={cx(
                  "h-1.5 w-1.5 rounded-full",
                  board.meta.source === "LIVE_FEED"
                    ? "bg-emerald pulse-dot"
                    : board.meta.source === "SAMPLE_FEED"
                      ? "bg-sky-400"
                      : board.meta.fallback
                        ? "bg-rose"
                        : "bg-amber",
                )}
              />
              {feedBadge(board.meta).label} · {board.meta.providerLabel}
            </button>
          </div>
        </div>
      </header>

      <main className={cx("mx-auto max-w-[1440px] px-4 pb-28 pt-5 md:px-8 md:pb-16", customLegs.length > 0 && "pb-44 md:pb-28")}>
        {tab === "matchday" && (
          <Matchday
            board={board}
            onSelect={setSelected}
            onQuickAdd={addLeg}
            added={added}
            onOpenSlips={() => setTab("slips")}
            onConnect={() => setConnectOpen(true)}
            onRefresh={() => void refresh()}
            refreshing={refreshing}
          />
        )}
        {tab === "slips" && (
          <SlipLab
            pool={board.pool}
            initialSlips={board.slips}
            customLegs={customLegs}
            onClearCustom={() => setCustomLegs([])}
          />
        )}
        {tab === "results" && <Results />}
        {tab === "track" && <TrackRecord backtest={backtest} />}
        {tab === "model" && <ModelPage board={board} backtest={backtest} onConnect={() => setConnectOpen(true)} />}

        <footer className="mt-12 border-t border-line/60 pt-6 text-[10px] leading-relaxed text-ash">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <p>
              JAYA.AI · model {board.meta.model} · generated {new Date(board.meta.generatedAt).toUTCString()}
            </p>
            <p className="max-w-md text-fog md:text-right">
              {board.meta.source === "LIVE_FEED"
                ? `Live football feed · ${board.meta.providerLabel} · prices ${board.meta.oddsProviderLabel} with model fallback.`
                : board.meta.source === "SAMPLE_FEED"
                  ? "Sample feed · prices are model estimates."
                  : "Demo data · prices are model estimates."}{" "}
              Football only · not affiliated with SportyBet. 18+ · betting carries risk of loss; predictions are
              estimates, not guarantees.
            </p>
          </div>
        </footer>
      </main>

      {/* Custom slip tray */}
      {customLegs.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 z-30 px-3 pb-2 md:bottom-0 md:px-8 md:pb-5">
          <div className="mx-auto max-w-[1440px] rounded-2xl border border-mint/25 bg-panel/95 p-3 shadow-[0_18px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5">
                <Layers className="h-3.5 w-3.5 text-mint" />
                <span className="num text-[11px] text-white">{customLegs.length} legs</span>
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <div className="text-[9px] uppercase tracking-[0.12em] text-ash">Combined</div>
                  <div className="num text-sm font-semibold text-mint">{customTotals?.odds.toFixed(2)}x</div>
                </div>
                <div>
                  <div className="text-[9px] uppercase tracking-[0.12em] text-ash">Joint chance</div>
                  <div className="num text-sm font-semibold text-white">{pct(customTotals?.joint ?? 0, 2)}</div>
                </div>
              </div>
              <div className="hidden flex-1 gap-1 overflow-x-auto lg:flex">
                {customLegs.slice(0, 4).map((l) => (
                  <span
                    key={l.fixtureId + l.outcomeKey}
                    className="shrink-0 rounded-md border border-line bg-white/[0.02] px-2 py-1 text-[10px] text-fog"
                  >
                    {l.home.split(" ")[0]} v {l.away.split(" ")[0]} · {l.selection}
                  </span>
                ))}
                {customLegs.length > 4 && (
                  <span className="shrink-0 px-1 py-1 text-[10px] text-ash">+{customLegs.length - 4}</span>
                )}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <button
                  onClick={() => setCustomLegs([])}
                  className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-2 text-[10px] uppercase tracking-[0.1em] text-ash transition hover:border-rose/40 hover:text-rose"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
                <button
                  onClick={() => setTab("slips")}
                  className="flex items-center gap-1.5 rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-mint transition hover:bg-mint/20"
                >
                  Slip lab <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/95 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-4">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cx(
                "flex flex-col items-center gap-1 py-2.5 text-[9px] font-medium uppercase tracking-[0.08em] transition",
                tab === t.key ? "text-mint" : "text-ash",
              )}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      {toast && (
        <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-full border border-mint/30 bg-panel/95 px-4 py-2 text-[11px] text-white shadow-xl backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-mint" />
            {toast}
            <button onClick={() => setToast(null)} className="ml-1 text-ash hover:text-white">
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      <ConnectPanel
        open={connectOpen}
        board={board}
        onClose={() => setConnectOpen(false)}
        onBoard={setBoard}
        onToast={setToast}
      />

      {selected && (
        <FixtureDetail
          fixture={selected}
          onClose={() => setSelected(null)}
          onAdd={addLeg}
          added={added}
        />
      )}
    </div>
  );
}
