"use client";

import { useMemo, useState } from "react";
import { CalendarClock, ChevronRight, Flame, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Sparkles, TriangleAlert } from "lucide-react";
import type { Board, Fixture, Pick } from "@/lib/types";
import { cx, feedBadge, odds as fmtOdds, pct, pts } from "@/lib/format";
import { Badge, FormPills, GradeBadge, Meter, SectionTitle, StatTile, TeamCrest, TierBadge, WinBar } from "@/components/ui";

type SortKey = "edge" | "kickoff" | "confidence";

export function Matchday({
  board,
  onSelect,
  onQuickAdd,
  added,
  onOpenSlips,
  onConnect,
  onRefresh,
  refreshing,
}: {
  board: Board;
  onSelect: (fixture: Fixture) => void;
  onQuickAdd: (pick: Pick) => void;
  added: Set<string>;
  onOpenSlips: () => void;
  onConnect: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const [league, setLeague] = useState("all");
  const [sort, setSort] = useState<SortKey>("edge");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => {
    const picks = board.picks;
    const avgEdge = picks.length ? picks.reduce((a, p) => a + p.edge, 0) / picks.length : 0;
    const valueLegs = picks.filter((p) => p.edge > 0).length;
    const bestLeague = [...board.leagueSummary]
      .filter((l) => l.picks >= 2)
      .sort((a, b) => b.avgEdge - a.avgEdge)[0];
    const topEdge = [...picks]
      .filter((p) => p.probability >= 0.55)
      .sort((a, b) => b.edge * b.reliability - a.edge * a.reliability)[0];
    const topConfidence = [...picks].sort((a, b) => b.probability - a.probability)[0];
    const goalGame = [...board.fixtures].sort(
      (a, b) => b.lambdaHome + b.lambdaAway - (a.lambdaHome + a.lambdaAway),
    )[0];
    return { avgEdge, valueLegs, bestLeague, topEdge, topConfidence, goalGame };
  }, [board]);

  const fixtures = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = board.fixtures.filter((f) => {
      if (league !== "all" && f.leagueId !== league) return false;
      if (!q) return true;
      return (
        f.home.name.toLowerCase().includes(q) ||
        f.away.name.toLowerCase().includes(q) ||
        f.leagueName.toLowerCase().includes(q) ||
        (f.pick?.selection.toLowerCase().includes(q) ?? false)
      );
    });
    return filtered.sort((a, b) => {
      if (sort === "kickoff") return a.kickoffLabel.localeCompare(b.kickoffLabel);
      if (sort === "confidence") return b.confidence - a.confidence;
      return (b.pick?.edge ?? -1) - (a.pick?.edge ?? -1);
    });
  }, [board.fixtures, league, query, sort]);

  const rollNote = board.meta.notes.find((note) => note.startsWith("No fixtures on"));
  const demo = board.meta.source === "DEMO_FEED";

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/60 p-5 md:p-7 rise">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-[0.55]" />
        <div className="pointer-events-none absolute -right-24 -top-28 h-64 w-64 rounded-full bg-mint/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="emerald" className="gap-1.5">
                <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-emerald" />
                Model live
              </Badge>
              <Badge tone="neutral">{board.meta.model}</Badge>
              <Badge tone="sky">SportyBet prices</Badge>
              <button onClick={onConnect} className="transition hover:opacity-80">
                <Badge tone={feedBadge(board.meta).tone}>
                  {feedBadge(board.meta).label} feed
                  {board.meta.source === "DEMO_FEED" ? "" : ` · ${board.meta.providerLabel}`}
                </Badge>
              </button>
            </div>
            <h1 className="mt-4 text-3xl font-semibold leading-[1.08] tracking-tight text-white md:text-[40px]">
              Every match, priced.
              <br />
              <span className="text-mint">Every edge, quantified.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-fog">
              {board.meta.fixtures} fixtures across {board.meta.leagues} leagues run through a Dixon-Coles goal
              model, then scanned across nine SportyBet market families. Prices are SportyBet-calibrated, so the
              slip compiler builds a ladder that still pays 30x → 200x at the counter.
            </p>
          </div>
          <div className="grid w-full max-w-md grid-cols-2 gap-3 sm:grid-cols-4 lg:w-auto">
            <StatTile label="Fixtures" value={board.meta.fixtures} sub={`${board.meta.leagues} leagues`} />
            <StatTile
              label="Picks"
              value={board.meta.picks}
              sub={`${stats.valueLegs} priced above fair`}
              tone="mint"
            />
            <StatTile
              label="Avg vs fair"
              value={pts(stats.avgEdge)}
              sub="book margin"
              tone={stats.avgEdge >= 0 ? "emerald" : "amber"}
            />
            <StatTile
              label="Best league"
              value={stats.bestLeague?.code ?? "—"}
              sub={stats.bestLeague ? `${pts(stats.bestLeague.avgEdge / 100)} avg` : ""}
              tone="amber"
            />
          </div>
        </div>
      </section>

      {(rollNote || demo) && (
        <section
          className={cx(
            "flex items-start gap-3 rounded-2xl border p-4",
            rollNote ? "border-mint/25 bg-mint/[0.05]" : "border-amber/30 bg-amber/[0.06]",
          )}
        >
          <span className={cx("mt-0.5", rollNote ? "text-mint" : "text-amber")}>
            {rollNote ? <CalendarClock className="h-4 w-4" /> : <TriangleAlert className="h-4 w-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className={cx("text-[11px] font-semibold", rollNote ? "text-mint" : "text-amber")}>
              {rollNote ? "Rolled forward to the next matchday" : "Demo board — the live feed returned nothing"}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-fog">
              {rollNote ??
                board.meta.error ??
                "ESPN is unreachable from this host right now, so the deterministic demo slate is on screen. Prices are model estimates, not SportyBet lines."}
            </p>
          </div>
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-fog transition hover:border-mint/40 hover:text-mint disabled:opacity-40"
            >
              <RefreshCw className={cx("h-3 w-3", refreshing && "animate-spin")} />
              Retry
            </button>
          )}
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-3">
        <SignalCard
          icon={<Flame className="h-4 w-4" />}
          tone="mint"
          label="Biggest modelled edge"
          title={stats.topEdge ? `${stats.topEdge.selection}` : "No qualifying edge"}
          sub={stats.topEdge ? `${stats.topEdge.home} vs ${stats.topEdge.away}` : "Pool is tight today"}
          value={stats.topEdge ? pts(stats.topEdge.edge) : "—"}
          meta={stats.topEdge ? `${fmtOdds(stats.topEdge.odds)} · ${pct(stats.topEdge.probability)} model` : ""}
          onClick={() => stats.topEdge && onQuickAdd(stats.topEdge)}
          added={stats.topEdge ? added.has(stats.topEdge.fixtureId + stats.topEdge.outcomeKey) : false}
        />
        <SignalCard
          icon={<ShieldCheck className="h-4 w-4" />}
          tone="emerald"
          label="Safest rung"
          title={stats.topConfidence?.selection ?? "—"}
          sub={stats.topConfidence ? `${stats.topConfidence.home} vs ${stats.topConfidence.away}` : ""}
          value={stats.topConfidence ? pct(stats.topConfidence.probability) : "—"}
          meta={stats.topConfidence ? `@ ${fmtOdds(stats.topConfidence.odds)} · ${stats.topConfidence.tier}` : ""}
          onClick={() => stats.topConfidence && onQuickAdd(stats.topConfidence)}
          added={
            stats.topConfidence ? added.has(stats.topConfidence.fixtureId + stats.topConfidence.outcomeKey) : false
          }
        />
        <SignalCard
          icon={<Sparkles className="h-4 w-4" />}
          tone="amber"
          label="Highest goal expectancy"
          title={stats.goalGame ? `${stats.goalGame.home.short} vs ${stats.goalGame.away.short}` : "—"}
          sub={stats.goalGame?.leagueName}
          value={stats.goalGame ? (stats.goalGame.lambdaHome + stats.goalGame.lambdaAway).toFixed(2) : "—"}
          meta={stats.goalGame ? `xG ${stats.goalGame.lambdaHome.toFixed(2)} – ${stats.goalGame.lambdaAway.toFixed(2)}` : ""}
          onClick={() => stats.goalGame && onSelect(stats.goalGame)}
        />
      </section>

      <section>
        <SectionTitle
          kicker="Edge board"
          title="Today's card"
          right={
            <div className="hidden items-center gap-2 text-[11px] text-ash sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald" /> home
              <span className="h-1.5 w-1.5 rounded-full bg-white/30" /> draw
              <span className="h-1.5 w-1.5 rounded-full bg-mint" /> away
            </div>
          }
        />

        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1">
            <FilterChip active={league === "all"} onClick={() => setLeague("all")}>
              All leagues
            </FilterChip>
            {board.leagueSummary.map((l) => (
              <FilterChip key={l.leagueId} active={league === l.leagueId} onClick={() => setLeague(l.leagueId)}>
                {l.code}
              </FilterChip>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 lg:w-52">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ash" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Team, league, market"
                className="w-full rounded-lg border border-line bg-panel/80 py-2 pl-8 pr-3 text-xs text-white placeholder:text-ash focus:border-mint/40 focus:outline-none"
              />
            </div>
            <div className="relative">
              <SlidersHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ash" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="appearance-none rounded-lg border border-line bg-panel/80 py-2 pl-8 pr-7 text-xs text-fog focus:border-mint/40 focus:outline-none"
              >
                <option value="edge">Sort: edge</option>
                <option value="kickoff">Sort: kickoff</option>
                <option value="confidence">Sort: confidence</option>
              </select>
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-panel/50">
          <div className="hidden grid-cols-[88px_minmax(0,1.5fr)_140px_minmax(0,1.55fr)_74px_60px] items-center gap-3 border-b border-line bg-white/[0.02] px-4 py-2.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-ash lg:grid">
            <div>Time / League</div>
            <div>Fixture</div>
            <div>Model 1X2</div>
            <div>Model pick</div>
            <div className="text-right">Edge</div>
            <div className="text-right">Conf.</div>
          </div>

          <div className="divide-y divide-line/70">
            {fixtures.map((fixture, i) => (
              <FixtureRow
                key={fixture.id}
                fixture={fixture}
                index={i}
                onSelect={onSelect}
                onQuickAdd={onQuickAdd}
                added={added}
              />
            ))}
            {fixtures.length === 0 && (
              <div className="px-6 py-14 text-center text-sm text-fog">
                No fixtures match that filter. Try another league or clear the search.
              </div>
            )}
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ash">
          {board.meta.source === "LIVE_FEED"
            ? `Prices: ${board.meta.oddsProviderLabel} wherever the book posts a line, model closing line for the gaps. Kickoffs in WAT.`
            : "Prices shown are the model's synthetic closing line for this demo feed. Click any fixture to open the full market book."}
        </p>
      </section>

      <section>
        <SectionTitle
          kicker="Compiled output"
          title="Today's card"
          right={
            <button
              onClick={onOpenSlips}
              className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-fog transition hover:border-mint/40 hover:text-mint"
            >
              Full ladder <ChevronRight className="h-3 w-3" />
            </button>
          }
        />
        {board.slips.length === 0 && (
          <div className="rounded-2xl border border-amber/30 bg-amber/[0.06] p-4 text-[11px] leading-relaxed text-amber">
            <div className="font-semibold">No slips on this slate</div>
            <div className="mt-1 text-amber/80">
              {board.meta.picks} picks across {board.meta.fixtures} fixtures is not enough to build even a 2x
              double without correlated legs. The single-match picks above still carry live prices.
            </div>
          </div>
        )}
        {board.slips.some((s) => s.tier === "starter") && (
          <>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="mint">Bankers · the rungs that land</Badge>
              <span className="text-[10px] text-ash">
                Short builds with 2–6 legs. “1 in N” is how often this exact shape wins.
              </span>
            </div>
            <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {board.slips
                .filter((s) => s.tier === "starter")
                .map((slip) => {
                  const oneIn = Math.max(2, Math.round(1 / Math.max(slip.jointProbability, 0.002)));
                  return (
                    <button
                      key={slip.target}
                      onClick={onOpenSlips}
                      className="group rounded-2xl border border-mint/30 bg-mint/[0.05] p-4 text-left transition hover:border-mint/50 hover:bg-mint/[0.09]"
                    >
                      <div className="flex items-center justify-between">
                        <Badge tone="mint">Target {slip.target}x</Badge>
                        <span className="num text-[10px] text-ash">1 in {oneIn}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between">
                        <div className="num text-2xl font-semibold tracking-tight text-white">
                          {slip.achieved.toFixed(2)}
                          <span className="text-mint">x</span>
                        </div>
                        <div className="text-right">
                          <div className="num text-sm font-semibold text-mint">{pct(slip.jointProbability, 0)}</div>
                          <div className="text-[9px] uppercase tracking-[0.1em] text-ash">win chance</div>
                        </div>
                      </div>
                      <div className="mt-2 border-t border-mint/20 pt-2 text-[10px] text-fog">
                        {slip.legs.length} legs · {slip.legs.map((l) => l.selection).slice(0, 3).join(" · ")}
                        {slip.legs.length > 3 ? " …" : ""}
                      </div>
                    </button>
                  );
                })}
            </div>
          </>
        )}
        {board.slips.some((s) => s.tier === "ladder") && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone="amber">Long shots · 30x and up</Badge>
            <span className="text-[10px] text-ash">
              Built from different fixtures so one bad result cannot gut the whole card.
            </span>
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          {board.slips
            .filter((s) => s.tier === "ladder" && [30, 100, 200].includes(s.target))
            .map((slip) => (
              <button
                key={slip.target}
                onClick={onOpenSlips}
                className="group rounded-2xl border border-line bg-panel/60 p-4 text-left transition hover:border-mint/30 hover:bg-panel/90"
              >
                <div className="flex items-center justify-between">
                  <Badge tone="neutral">Target {slip.target}x</Badge>
                  <GradeBadge grade={slip.riskGrade} label={slip.riskLabel} />
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="num text-3xl font-semibold tracking-tight text-white">
                      {slip.achieved.toFixed(2)}
                      <span className="text-mint">x</span>
                    </div>
                    <div className="num mt-1 text-[10px] text-ash">
                      {slip.legs.length} legs · {slip.leagues} leagues
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-sm font-semibold text-mint">{pct(slip.jointProbability, 2)}</div>
                    <div className="text-[9px] uppercase tracking-[0.1em] text-ash">joint chance</div>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5 border-t border-line/60 pt-3">
                  {slip.legs.slice(0, 3).map((leg) => (
                    <div key={leg.fixtureId + leg.outcomeKey} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[10px] text-fog">
                        {leg.home.split(" ")[0]} v {leg.away.split(" ")[0]} · {leg.selection}
                      </span>
                      <span className="num shrink-0 text-[10px] text-white">{fmtOdds(leg.odds)}</span>
                    </div>
                  ))}
                  {slip.legs.length > 3 && (
                    <div className="text-[10px] text-ash">+{slip.legs.length - 3} more legs</div>
                  )}
                </div>
              </button>
            ))}
        </div>
      </section>
    </div>
  );
}

function SignalCard({
  icon,
  tone,
  label,
  title,
  sub,
  value,
  meta,
  onClick,
  added,
}: {
  icon: React.ReactNode;
  tone: "mint" | "emerald" | "amber";
  label: string;
  title: string;
  sub?: string;
  value: string;
  meta?: string;
  onClick?: () => void;
  added?: boolean;
}) {
  const ring = tone === "mint" ? "text-mint" : tone === "emerald" ? "text-emerald" : "text-amber";
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-line bg-panel/60 p-4 transition hover:border-line/80 hover:bg-panel/90">
      <div className="flex items-start justify-between">
        <div className={cx("flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em]", ring)}>
          {icon}
          {label}
        </div>
        <button
          onClick={onClick}
          className={cx(
            "rounded-md border px-1.5 py-1 text-[9px] font-semibold uppercase tracking-[0.1em] transition",
            added
              ? "border-emerald/40 bg-emerald/10 text-emerald"
              : "border-line text-ash hover:border-mint/40 hover:text-mint",
          )}
        >
          {added ? "Added" : "Add leg"}
        </button>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{title}</div>
          <div className="mt-0.5 truncate text-[11px] text-fog">{sub}</div>
        </div>
        <div className="num shrink-0 text-xl font-semibold text-white">{value}</div>
      </div>
      {meta ? <div className="mt-2 text-[10px] uppercase tracking-[0.1em] text-ash">{meta}</div> : null}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "shrink-0 snap-start rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition",
        active
          ? "border-mint/40 bg-mint/10 text-mint"
          : "border-line bg-panel/60 text-fog hover:border-line/80 hover:text-white",
      )}
    >
      {children}
    </button>
  );
}

function FixtureRow({
  fixture,
  index,
  onSelect,
  onQuickAdd,
  added,
}: {
  fixture: Fixture;
  index: number;
  onSelect: (f: Fixture) => void;
  onQuickAdd: (p: Pick) => void;
  added: Set<string>;
}) {
  const pick = fixture.pick;
  const isAdded = pick ? added.has(pick.fixtureId + pick.outcomeKey) : false;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(fixture)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(fixture);
        }
      }}
      className="group cursor-pointer transition hover:bg-white/[0.025] focus:bg-white/[0.04] focus:outline-none"
      style={{ animationDelay: `${Math.min(index * 18, 320)}ms` }}
    >
      {/* desktop */}
      <div className="hidden grid-cols-[88px_minmax(0,1.5fr)_140px_minmax(0,1.55fr)_74px_60px] items-center gap-3 px-4 py-3 lg:grid">
        <div>
          <div className="num text-sm font-semibold text-white">{fixture.kickoffLabel}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <span className="rounded border border-line bg-white/[0.03] px-1 py-0.5 text-[8px] font-bold tracking-[0.08em] text-ash">
              {fixture.leagueCode}
            </span>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-white">
            <TeamCrest name={fixture.home.name} code={fixture.home.short} size={18} />
            <span className="truncate">{fixture.home.name}</span>
            <span className="shrink-0 text-ash">v</span>
            <TeamCrest name={fixture.away.name} code={fixture.away.short} size={18} />
            <span className="truncate">{fixture.away.name}</span>
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <FormPills results={fixture.homeForm.results} />
            <span className="text-[9px] text-ash">·</span>
            <FormPills results={fixture.awayForm.results} />
            {fixture.tags.slice(0, 1).map((t) => (
              <span
                key={t}
                className="rounded border border-line/70 bg-white/[0.02] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.1em] text-ash"
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px] text-fog">
            <span className="num text-emerald">{Math.round(fixture.probHome * 100)}</span>
            <span className="num text-white/50">{Math.round(fixture.probDraw * 100)}</span>
            <span className="num text-mint">{Math.round(fixture.probAway * 100)}</span>
          </div>
          <div className="mt-1.5">
            <WinBar home={fixture.probHome} draw={fixture.probDraw} away={fixture.probAway} />
          </div>
        </div>

        <div className="min-w-0">
          {pick ? (
            <div className="flex items-center gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[12px] font-medium text-white">{pick.selection}</span>
                  <TierBadge tier={pick.tier} />
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ash">
                  <span className="num text-fog">{fmtOdds(pick.odds)}</span>
                  {pick.oddsSource === "live" ? (
                    <span className="rounded bg-emerald/15 px-1 text-[8px] font-bold tracking-wider text-emerald">
                      LIVE
                    </span>
                  ) : null}
                  <span>·</span>
                  <span className="num">{pct(pick.probability)}</span>
                  <span className="hidden lg:inline">· {pick.group}</span>
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAdd(pick);
                }}
                className={cx(
                  "ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md border transition",
                  isAdded
                    ? "border-emerald/40 bg-emerald/15 text-emerald"
                    : "border-line text-ash opacity-0 group-hover:opacity-100 hover:border-mint/40 hover:text-mint",
                )}
                aria-label="Add leg to custom slip"
              >
                {isAdded ? "✓" : "+"}
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-ash">No qualifying edge</span>
          )}
        </div>

        <div className="text-right">
          {pick ? (
            <>
              <div className="num text-[13px] font-semibold text-mint">{pts(pick.edge)}</div>
              <div className="num text-[9px] text-ash">EV {pts(pick.ev, 0)}</div>
            </>
          ) : (
            <span className="text-[11px] text-ash">—</span>
          )}
        </div>

        <div className="flex items-center justify-end gap-1">
          <div className="w-9">
            <Meter value={fixture.confidence / 100} tone="emerald" />
            <div className="num mt-1 text-right text-[9px] text-ash">{fixture.confidence}</div>
          </div>
          <ChevronRight className="h-3.5 w-3.5 text-ash transition group-hover:translate-x-0.5 group-hover:text-mint" />
        </div>
      </div>

      {/* mobile */}
      <div className="space-y-2.5 px-3.5 py-3 lg:hidden">
        <div className="flex items-center justify-between text-[10px] text-ash">
          <div className="flex items-center gap-1.5">
            <span className="num font-semibold text-white">{fixture.kickoffLabel}</span>
            <span className="rounded border border-line px-1 py-0.5 text-[8px] font-bold tracking-wider">
              {fixture.leagueCode}
            </span>
          </div>
          <span className="num">{fixture.confidence}% conf.</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <TeamCrest name={fixture.home.name} code={fixture.home.short} size={18} />
              <span className="truncate text-[13px] font-medium text-white">{fixture.home.name}</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <TeamCrest name={fixture.away.name} code={fixture.away.short} size={18} />
              <span className="truncate text-[13px] font-medium text-white/70">{fixture.away.name}</span>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="num text-[11px] text-emerald">{Math.round(fixture.probHome * 100)}%</div>
            <div className="num text-[11px] text-white/50">{Math.round(fixture.probDraw * 100)}%</div>
            <div className="num text-[11px] text-mint">{Math.round(fixture.probAway * 100)}%</div>
          </div>
        </div>
        <WinBar home={fixture.probHome} draw={fixture.probDraw} away={fixture.probAway} height={4} />
        {pick ? (
          <div className="flex items-center justify-between rounded-lg border border-line/70 bg-white/[0.02] px-2.5 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[12px] text-white">{pick.selection}</span>
                <TierBadge tier={pick.tier} />
              </div>
              <div className="num mt-0.5 text-[10px] text-ash">
                {fmtOdds(pick.odds)} · {pct(pick.probability)} · edge {pts(pick.edge)}
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd(pick);
              }}
              className={cx(
                "ml-2 shrink-0 rounded-md border px-2 py-1 text-[10px] font-semibold",
                isAdded ? "border-emerald/40 text-emerald" : "border-line text-fog",
              )}
            >
              {isAdded ? "Added" : "+ Add"}
            </button>
          </div>
        ) : (
          <div className="text-[10px] text-ash">No qualifying edge on this fixture.</div>
        )}
      </div>
    </div>
  );
}
