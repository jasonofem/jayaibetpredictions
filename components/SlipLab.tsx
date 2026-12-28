"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Layers, ListChecks, Shuffle, Target, TriangleAlert } from "lucide-react";
import type { Pick, Slip } from "@/lib/types";
import { compileSlip, LADDER, SLIP_STYLES, STARTER_LADDER, type SlipStyleKey } from "@/lib/engine/slips";
import { bookingCode, cx, odds as fmtOdds, pct, pts } from "@/lib/format";
import { Badge, GradeBadge, SectionTitle, TierBadge } from "@/components/ui";

export function SlipLab({
  pool,
  initialSlips,
  customLegs,
  onClearCustom,
}: {
  pool: Pick[];
  initialSlips: Slip[];
  customLegs: Pick[];
  onClearCustom: () => void;
}) {
  const [target, setTarget] = useState(100);
  const [style, setStyle] = useState<SlipStyleKey>("balanced");
  const [copied, setCopied] = useState(false);
  const [stake, setStake] = useState(1000);

  // The short rungs are always built as bankers, whatever style is selected:
  // a 2x "compact" build is not a thing you want the optimiser to invent.
  const build = (t: number) =>
    t <= 10
      ? compileSlip(pool, t, "banker", {
          tier: "starter",
          minLegs: 2,
          minRatio: 0.93,
          maxLegs: t <= 2 ? 3 : t <= 3 ? 4 : t <= 5 ? 5 : 6,
          minProb: t <= 2 ? 0.7 : t <= 3 ? 0.66 : t <= 5 ? 0.64 : 0.6,
        })
      : compileSlip(pool, t, style);

  const slip = useMemo(
    () => initialSlips.find((s) => s.target === target) ?? build(target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, target, style, initialSlips],
  );
  const ladder = useMemo(
    () =>
      [...STARTER_LADDER, ...LADDER].map((t) => ({
        target: t,
        slip: initialSlips.find((s) => s.target === t) ?? build(t),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, style, initialSlips],
  );

  const custom = useMemo(() => {
    if (customLegs.length === 0) return null;
    const odds = customLegs.reduce((a, l) => a * l.odds, 1);
    const joint = customLegs.reduce((a, l) => a * l.probability, 1);
    const adjusted = customLegs.reduce(
      (a, l) => a * Math.max(0.01, l.probability - 0.45 * (l.probability - 1 / l.odds)),
      1,
    );
    return { odds, joint, ev: adjusted * odds };
  }, [customLegs]);

  const copy = async () => {
    if (!slip) return;
    const text = [
      `JAYA.AI — ${slip.target}x build (${slip.achieved.toFixed(2)}x) · ${SLIP_STYLES[style].label}`,
      ...slip.legs.map(
        (l, i) =>
          `${i + 1}. ${l.kickoffLabel} ${l.teams} — ${l.sportyCode} @ ${l.odds.toFixed(2)} (${pct(l.probability)})`,
      ),
      `Joint win chance: ${pct(slip.jointProbability, 2)} · Risk grade ${slip.riskGrade}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/60 p-5 md:p-7">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <Badge tone="mint" className="gap-1.5">
                <Layers className="h-3 w-3" /> Compiler
              </Badge>
              <Badge tone="neutral">{pool.length} eligible legs</Badge>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">
              2x bankers → 200x moonshots
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-fog">
              The short rungs (2x–10x) are the ones that land: two to six legs at 60–86% each, still solved for the
              highest joint win chance that clears the target. The 30x–200x rungs are long shots, and the card only
              publishes three of them so they can be built from different fixtures instead of being copies of each
              other. Prices come from nine market families — not just 1X2.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SLIP_STYLES) as SlipStyleKey[]).map((key) => (
              <button
                key={key}
                onClick={() => setStyle(key)}
                className={cx(
                  "rounded-lg border px-3 py-2 text-left transition",
                  style === key
                    ? "border-mint/40 bg-mint/10 text-mint"
                    : "border-line bg-panel/60 text-fog hover:text-white",
                )}
              >
                <div className="text-[11px] font-semibold uppercase tracking-[0.1em]">{SLIP_STYLES[key].label}</div>
                <div className="mt-0.5 hidden text-[9px] text-ash sm:block">{SLIP_STYLES[key].tagline}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
        {[...STARTER_LADDER, ...LADDER].map((t) => {
          const s = ladder.find((x) => x.target === t)?.slip;
          const active = target === t;
          return (
            <button
              key={t}
              onClick={() => setTarget(t)}
              className={cx(
                "group rounded-xl border px-2 py-3 text-center transition",
                active
                  ? "border-mint/50 bg-mint/10 glow-mint"
                  : "border-line bg-panel/60 hover:border-line/80 hover:bg-panel",
              )}
            >
              <div className={cx("num text-lg font-semibold", active ? "text-mint" : "text-white")}>
                {t}x
              </div>
              <div className="num mt-0.5 text-[10px] text-ash">
                {s ? `${s.achieved.toFixed(1)}x` : "—"}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
        {slip ? (
          <section className="overflow-hidden rounded-2xl border border-line bg-panel/70">
            <div className="border-b border-line bg-gradient-to-br from-mint/[0.07] to-transparent p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">
                    {SLIP_STYLES[style].label} build · target {slip.target}x
                  </div>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className="num text-4xl font-semibold tracking-tight text-white">
                      {slip.achieved.toFixed(2)}
                      <span className="text-mint">x</span>
                    </span>
                    <span className="num text-[11px] text-ash">{slip.legs.length} legs · {slip.leagues} leagues</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <GradeBadge grade={slip.riskGrade} label={slip.riskLabel} />
                    <Badge tone="mint">Joint win {pct(slip.jointProbability, 2)}</Badge>
                    <Badge tone={slip.expectedReturn >= 1 ? "emerald" : "rose"}>
                      EV {pts(slip.expectedReturn - 1, 0)} per unit
                    </Badge>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <button
                    onClick={copy}
                    className="inline-flex items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-mint transition hover:bg-mint/20"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied" : "Copy slip"}
                  </button>
                  <div className="num text-[10px] text-ash">Ref {bookingCode(`${slip.target}-${slip.achieved}-${slip.legs.length}`)}</div>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-line/70 bg-black/25 px-3 py-2">
                <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ash">Stake</span>
                <div className="flex items-center gap-1 rounded-md border border-line bg-white/[0.03] px-2 py-1">
                  <span className="text-[11px] text-ash">₦</span>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={stake}
                    onChange={(e) => setStake(Math.max(0, Number(e.target.value)))}
                    className="num w-20 bg-transparent text-sm text-white outline-none"
                    aria-label="Stake in naira"
                  />
                </div>
                <div className="ml-auto flex items-center gap-4">
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.1em] text-ash">Returns</div>
                    <div className="num text-sm font-semibold text-mint">
                      ₦{Math.round(stake * slip.achieved).toLocaleString("en-NG")}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.1em] text-ash">Expected profit</div>
                    <div
                      className={cx(
                        "num text-sm font-semibold",
                        slip.expectedReturn >= 1 ? "text-emerald" : "text-rose",
                      )}
                    >
                      {slip.expectedReturn >= 1 ? "+" : "−"}₦
                      {Math.abs(Math.round(stake * (slip.expectedReturn - 1))).toLocaleString("en-NG")}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="divide-y divide-line/60">
              {slip.legs.map((leg, i) => (
                <div key={`${leg.fixtureId}-${leg.outcomeKey}`} className="flex items-start gap-3 px-4 py-3">
                  <div className="num mt-0.5 w-5 shrink-0 text-[10px] text-ash">{String(i + 1).padStart(2, "0")}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="num text-[10px] text-ash">{leg.kickoffLabel}</span>
                      <span className="rounded border border-line px-1 text-[8px] font-bold tracking-wider text-ash">
                        {leg.leagueCode}
                      </span>
                      <span className="truncate text-[12px] text-white">{leg.teams}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-mint">{leg.selection}</span>
                      <TierBadge tier={leg.tier} />
                      <span className="text-[9px] uppercase tracking-[0.08em] text-ash">{leg.group}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="num text-[13px] font-semibold text-white">{fmtOdds(leg.odds)}</div>
                    <div className="num text-[9px] text-ash">{pct(leg.probability, 0)}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-line bg-black/20 px-4 py-4">
              {slip.notes.map((n, i) => (
                <p key={i} className="text-[11px] leading-relaxed text-fog">
                  {n}
                </p>
              ))}
              {slip.warnings.length > 0 && (
                <div className="mt-2 space-y-1.5 rounded-lg border border-amber/20 bg-amber/[0.06] p-3">
                  {slip.warnings.map((w, i) => (
                    <p key={i} className="flex gap-2 text-[11px] leading-relaxed text-amber/90">
                      <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" />
                      {w}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : (
          <div className="rounded-2xl border border-line bg-panel/70 p-8 text-center text-sm text-fog">
            The pool is too thin to build this target right now.
          </div>
        )}

        <div className="space-y-4">
          {custom && (
            <section className="rounded-2xl border border-mint/25 bg-mint/[0.04] p-4">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-mint">Your custom slip</div>
                <button onClick={onClearCustom} className="text-[10px] uppercase tracking-[0.1em] text-ash hover:text-rose">
                  Clear
                </button>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <div className="num text-2xl font-semibold text-white">{custom.odds.toFixed(2)}x</div>
                  <div className="text-[10px] text-ash">{customLegs.length} legs hand-picked</div>
                </div>
                <div className="text-right">
                  <div className="num text-sm font-semibold text-mint">{pct(custom.joint, 2)}</div>
                  <div className="text-[10px] text-ash">joint chance</div>
                </div>
              </div>
              <div className="mt-2 text-[10px] text-fog">Risk-adjusted EV {pts(custom.ev - 1, 0)} per unit</div>
              <div className="mt-3 space-y-1.5">
                {customLegs.map((l) => (
                  <div key={l.fixtureId + l.outcomeKey} className="flex items-center justify-between text-[10px]">
                    <span className="truncate text-fog">
                      {l.home} v {l.away} · {l.selection}
                    </span>
                    <span className="num ml-2 shrink-0 text-white">{fmtOdds(l.odds)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-line bg-panel/60 p-4">
            <SectionTitle kicker="Comparison" title="The whole ladder" />
            <div className="space-y-2">
              {ladder.map(({ target: t, slip: s }) => {
                if (!s) {
                  return (
                    <div
                      key={t}
                      className="rounded-lg border border-dashed border-line/60 px-3 py-2 text-[10px] text-ash"
                    >
                      <span className="num text-[12px] font-semibold text-fog">{t}x target</span> · not constructible
                      today — the pool would need legs outside the compiler rules.
                    </div>
                  );
                }
                const short = s.achieved < t * (s.tier === "starter" ? 0.93 : 0.985);
                return (
                  <button
                    key={t}
                    onClick={() => setTarget(t)}
                    className={cx(
                      "w-full rounded-lg border px-3 py-2 text-left transition",
                      t === target ? "border-mint/40 bg-mint/[0.07]" : "border-line/70 hover:border-line",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="num text-[12px] font-semibold text-white">{t}x target</span>
                      <span className={cx("num text-[11px]", short ? "text-amber" : "text-mint")}>
                        {s.achieved.toFixed(1)}x{short ? " · short" : ""}
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between text-[10px] text-ash">
                      <span>
                        {s.legs.length} legs · {s.leagues} leagues
                      </span>
                      <span className="num">{pct(s.jointProbability, 1)} joint</span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/5">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald/70 to-mint"
                        style={{ width: `${Math.min(100, (s.jointProbability / 0.1) * 100)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-ash">
              Longer ladders compound more failure points. A 200x ticket needs a ~15-leg build at these prices, so
              its joint chance is structurally lower — that is the trade the ladder makes explicit.
            </p>
          </section>

          <section className="rounded-2xl border border-line bg-panel/60 p-4">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">Compiler rules</div>
            <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-fog">
              <li className="flex gap-2">
                <ListChecks className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint/80" />
                One leg per fixture — no same-match correlation inside a slip.
              </li>
              <li className="flex gap-2">
                <Shuffle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint/80" />
                Max {SLIP_STYLES[style].maxPerLeague} legs per league and {SLIP_STYLES[style].maxLegs} legs total.
              </li>
              <li className="flex gap-2">
                <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint/80" />
                Only legs with model probability ≥ {pct(SLIP_STYLES[style].minProb, 0)} whose SportyBet price is
                within two points of fair qualify — every price here is what the ticket pays, not a fair-price book.
              </li>
              <li className="flex gap-2">
                <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint/80" />
                Search objective: maximise Σ log(p) while landing on the target (never more than 1.5% short, up to
                8% over), so a 100x slip is ~100x at the counter.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
