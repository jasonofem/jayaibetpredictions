"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import type { Fixture, MarketGroup, MarketOutcome, Pick } from "@/lib/types";
import { pickFromOutcome } from "@/lib/engine/picks";
import { cx, odds as fmtOdds, pct, pts } from "@/lib/format";
import { Badge, FormPills, SectionTitle, TeamCrest, WinBar } from "@/components/ui";

const GROUPS: (MarketGroup | "All")[] = [
  "All",
  "1X2",
  "Double Chance",
  "Goals",
  "BTTS",
  "Team Goals",
  "Handicap",
  "Combos",
  "Halves",
  "Score",
];

export function FixtureDetail({
  fixture,
  onClose,
  onAdd,
  added,
}: {
  fixture: Fixture;
  onClose: () => void;
  onAdd: (pick: Pick) => void;
  added: Set<string>;
}) {
  const [group, setGroup] = useState<MarketGroup | "All">("All");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const markets = useMemo(
    () =>
      fixture.markets
        .filter((m) => (group === "All" ? true : m.group === group))
        .sort((a, b) => a.odds - b.odds),
    [fixture.markets, group],
  );

  const totals = useMemo(() => {
    const o25 = fixture.markets.find((m) => m.key === "ou:2.5:O")?.probability ?? 0;
    const btts = fixture.markets.find((m) => m.key === "btts:Y")?.probability ?? 0;
    const o15 = fixture.markets.find((m) => m.key === "ou:1.5:O")?.probability ?? 0;
    return { o25, btts, o15 };
  }, [fixture.markets]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div
        className="absolute inset-0"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-line bg-ink-2 shadow-2xl sm:rounded-3xl">
        <div className="relative shrink-0 border-b border-line bg-panel/80 px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{fixture.leagueName}</Badge>
                <Badge tone="mint">{fixture.kickoffLabel} WAT</Badge>
                <Badge tone="neutral">{fixture.weather}</Badge>
                {fixture.venue ? <Badge tone="neutral">{fixture.venue}</Badge> : null}
                <span className="text-[10px] text-ash">Ref {fixture.referee}</span>
              </div>
              <h2 className="mt-3 flex items-center gap-2.5 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                <TeamCrest name={fixture.home.name} code={fixture.home.short} size={28} />
                <span className="truncate">{fixture.home.name}</span>
                <span className="shrink-0 text-sm font-normal text-ash">vs</span>
                <TeamCrest name={fixture.away.name} code={fixture.away.short} size={28} />
                <span className="truncate">{fixture.away.name}</span>
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-fog">
                <FormPills results={fixture.homeForm.results} />
                <span>{fixture.homeForm.pointsPerGame} ppg</span>
                <span className="text-ash">·</span>
                <FormPills results={fixture.awayForm.results} />
                <span>{fixture.awayForm.pointsPerGame} ppg</span>
                {fixture.tags.map((t) => (
                  <Badge key={t} tone="amber">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
            <button
              onClick={onClose}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-fog transition hover:border-rose/40 hover:text-rose"
              aria-label="Close fixture"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Expected goals" value={`${fixture.lambdaHome.toFixed(2)} – ${fixture.lambdaAway.toFixed(2)}`} />
            <MiniStat label="BTTS" value={pct(totals.btts, 0)} />
            <MiniStat label="Over 2.5" value={pct(totals.o25, 0)} />
            <MiniStat label="Model confidence" value={`${fixture.confidence}/100`} />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.05fr_1fr]">
            <div className="space-y-5">
              <div>
                <SectionTitle kicker="Distribution" title="Scoreline matrix" />
                <div className="rounded-2xl border border-line bg-panel/50 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-4 text-[10px] text-fog">
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald" />
                        {fixture.home.short} win {pct(fixture.probHome, 0)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-white/30" />
                        draw {pct(fixture.probDraw, 0)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-mint" />
                        {fixture.away.short} win {pct(fixture.probAway, 0)}
                      </span>
                    </div>
                  </div>
                  <WinBar home={fixture.probHome} draw={fixture.probDraw} away={fixture.probAway} height={8} />
                  <Heatmap fixture={fixture} />
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {fixture.topScores.map((s) => (
                      <span
                        key={`${s.home}-${s.away}`}
                        className="num rounded-md border border-line bg-white/[0.03] px-2 py-1 text-[10px] text-fog"
                      >
                        {s.home}-{s.away} <span className="text-ash">{pct(s.probability, 1)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-panel/50 p-4">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">
                  Model thesis
                </div>
                <ul className="mt-3 space-y-2.5">
                  {fixture.rationale.map((line, i) => (
                    <li key={i} className="flex gap-2.5 text-[12px] leading-relaxed text-fog">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-mint/70" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-line bg-panel/50 p-4">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">Head to head</div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-fog">
                  <span className="num">
                    {fixture.h2h.homeWins} <span className="text-ash">wins</span>
                  </span>
                  <span className="num">
                    {fixture.h2h.draws} <span className="text-ash">draws</span>
                  </span>
                  <span className="num">
                    {fixture.h2h.awayWins} <span className="text-ash">wins</span>
                  </span>
                </div>
                <p className="mt-2 text-[11px] text-ash">{fixture.h2h.note}</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <SectionTitle kicker="Market book" title="Every outcome, priced" />
                <div className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1">
                  {GROUPS.filter((g) => g === "All" || fixture.markets.some((m) => m.group === g)).map((g) => (
                    <button
                      key={g}
                      onClick={() => setGroup(g)}
                      className={cx(
                        "shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition",
                        group === g
                          ? "border-mint/40 bg-mint/10 text-mint"
                          : "border-line bg-panel/60 text-fog hover:text-white",
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <div className="overflow-hidden rounded-xl border border-line">
                  <div className="grid grid-cols-[1fr_58px_52px_54px_30px] items-center gap-2 border-b border-line bg-white/[0.02] px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.12em] text-ash">
                    <div>Selection</div>
                    <div className="text-right">Price</div>
                    <div className="text-right">Model</div>
                    <div className="text-right">Edge</div>
                    <div />
                  </div>
                  <div className="max-h-[420px] divide-y divide-line/60 overflow-y-auto">
                    {markets.map((m) => (
                      <MarketRow
                        key={m.key}
                        market={m}
                        fixture={fixture}
                        onAdd={onAdd}
                        added={added}
                      />
                    ))}
                  </div>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-ash">
                  Edge = model probability minus the implied probability of the price. Positive edge is the only
                  thing that qualifies a leg for the compiler.{" "}
                  {fixture.markets.some((m) => m.oddsSource === "live") ? (
                    <span className="text-emerald">● live bookmaker price</span>
                  ) : null}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-white/[0.02] px-3 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-ash">{label}</div>
      <div className="num mt-1 text-sm font-semibold text-white">{value}</div>
    </div>
  );
}

function MarketRow({
  market,
  fixture,
  onAdd,
  added,
}: {
  market: MarketOutcome;
  fixture: Fixture;
  onAdd: (pick: Pick) => void;
  added: Set<string>;
}) {
  const pick = useMemo(() => pickFromOutcome(fixture, market), [fixture, market]);
  const isAdded = added.has(pick.fixtureId + pick.outcomeKey);
  const positive = market.edge > 0;
  return (
    <div className="grid grid-cols-[1fr_58px_52px_54px_30px] items-center gap-2 px-3 py-2 transition hover:bg-white/[0.02]">
      <div className="min-w-0">
        <div className="truncate text-[12px] text-white">{market.selection}</div>
        <div className="text-[9px] uppercase tracking-[0.08em] text-ash">{market.group}</div>
      </div>
      <div className="flex items-center justify-end gap-1">
        {market.oddsSource === "live" ? (
          <span
            className="h-1.5 w-1.5 rounded-full bg-emerald"
            title="Live bookmaker price"
          />
        ) : null}
        <span className="num text-right text-[12px] font-semibold text-white">{fmtOdds(market.odds)}</span>
      </div>
      <div className="num text-right text-[11px] text-fog">{pct(market.probability, 0)}</div>
      <div className={cx("num text-right text-[11px] font-medium", positive ? "text-emerald" : "text-rose/80")}>
        {pts(market.edge)}
      </div>
      <button
        onClick={() => onAdd(pick)}
        className={cx(
          "grid h-6 w-6 place-items-center rounded-md border transition",
          isAdded
            ? "border-emerald/40 bg-emerald/10 text-emerald"
            : "border-line text-ash hover:border-mint/40 hover:text-mint",
        )}
        aria-label={`Add ${market.selection}`}
      >
        {isAdded ? "✓" : <Plus className="h-3 w-3" />}
      </button>
    </div>
  );
}

function Heatmap({ fixture }: { fixture: Fixture }) {
  const size = 8;
  const max = useMemo(() => Math.max(...fixture.matrix.flat()), [fixture.matrix]);
  return (
    <div className="mt-4 overflow-x-auto">
      <div className="inline-block min-w-full">
        <div className="mb-1 grid" style={{ gridTemplateColumns: `18px repeat(${size}, minmax(0,1fr))` }}>
          <div />
          {Array.from({ length: size }, (_, a) => (
            <div key={a} className="num text-center text-[8px] text-ash">
              {a}
            </div>
          ))}
        </div>
        {Array.from({ length: size }, (_, h) => (
          <div
            key={h}
            className="grid gap-[2px]"
            style={{ gridTemplateColumns: `18px repeat(${size}, minmax(0,1fr))` }}
          >
            <div className="num flex items-center justify-center text-[8px] text-ash">{h}</div>
            {Array.from({ length: size }, (_, a) => {
              const p = fixture.matrix[h][a];
              const intensity = Math.min(1, p / max);
              return (
                <div
                  key={a}
                  title={`${h}-${a}: ${pct(p, 2)}`}
                  className="grid aspect-square place-items-center rounded-[3px] text-[8px]"
                  style={{
                    backgroundColor: `rgba(201, 247, 94, ${0.04 + intensity * 0.8})`,
                    color: intensity > 0.55 ? "#08110b" : "#93a69b",
                  }}
                >
                  {intensity > 0.34 ? (p * 100).toFixed(0) : ""}
                </div>
              );
            })}
          </div>
        ))}
        <div className="mt-1.5 flex items-center justify-between text-[8px] uppercase tracking-[0.12em] text-ash">
          <span>Home goals ↓</span>
          <span>Away goals →</span>
        </div>
      </div>
    </div>
  );
}

