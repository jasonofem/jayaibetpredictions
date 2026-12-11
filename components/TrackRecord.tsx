"use client";

import type { BacktestResult } from "@/lib/types";
import { cx, pct, shortDate, pts } from "@/lib/format";
import { Badge, SectionTitle, Sparkline, StatTile } from "@/components/ui";

export function TrackRecord({ backtest }: { backtest: BacktestResult }) {
  const { calibration, byMarket, daily, slips } = backtest;
  const maxMarketLegs = Math.max(...byMarket.map((m) => m.legs), 1);
  const bankValues = [100, ...daily.map((d) => d.bankAfter)];
  const dayChanges = daily.map((d, i) => d.bankAfter - (i === 0 ? 100 : daily[i - 1].bankAfter));
  const bestDay = dayChanges.length ? Math.max(...dayChanges) : 0;
  const worstDay = dayChanges.length ? Math.min(...dayChanges) : 0;
  const bestMarket = [...byMarket].sort((a, b) => b.roi - a.roi)[0];
  const worstMarket = [...byMarket].sort((a, b) => a.roi - b.roi)[0];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/60 p-5 md:p-7">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="amber">Simulation</Badge>
              <Badge tone="neutral">{backtest.days} matchdays</Badge>
              <Badge tone="neutral">{backtest.settledLegs} graded legs</Badge>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">Track record</h1>
            <p className="mt-2 text-sm leading-relaxed text-fog">
              Every pick the model made on the last {backtest.days} matchdays, graded against results sampled with a
              deliberate 4.5% mis-specification so the report reflects model error instead of perfect hindsight.
            </p>
            <p className="mt-1.5 text-[10px] leading-relaxed text-ash">
              Always run on the deterministic demo matchdays, independent of whichever live feed is connected to the
              board. Prices are SportyBet-calibrated, so the ROI shown already pays the book&apos;s margin — a flat
              stake losing a few percent is the expected shape, not a bug.
            </p>
          </div>
          <div className="rounded-xl border border-amber/25 bg-amber/[0.06] px-4 py-3 text-[11px] leading-relaxed text-amber/90 md:max-w-xs">
            <strong className="font-semibold">Not live results.</strong> This is a calibration harness on synthetic
            closing lines. Use it to judge whether the model is coherent — never as proof of future profit.
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Hit rate"
          value={pct(backtest.hitRate)}
          sub={`model expected ${pct(backtest.predictedHitRate)}`}
          tone="mint"
        />
        <StatTile
          label="Flat-stake ROI"
          value={pts(backtest.roi)}
          sub={`${backtest.returned.toFixed(1)}u returned on ${backtest.staked}u`}
          tone={backtest.roi >= 0 ? "emerald" : "amber"}
        />
        <StatTile
          label="Bankroll"
          value={`${backtest.bankroll.toFixed(1)}u`}
          sub="started at 100u · 1u per leg"
          tone="default"
        />
        <StatTile
          label="Best market"
          value={bestMarket?.label ?? "—"}
          sub={bestMarket ? `${pts(bestMarket.roi)} ROI over ${bestMarket.legs} legs` : ""}
          tone="amber"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle
            kicker="Equity curve"
            title="Bankroll path"
            right={<span className="num text-[11px] text-fog">{backtest.bankroll >= 100 ? "+" : ""}{(backtest.bankroll - 100).toFixed(1)}u</span>}
          />
          <div className="rounded-xl border border-line/60 bg-black/20 p-3">
            <Sparkline values={bankValues} height={90} />
            <div className="mt-2 flex justify-between text-[9px] uppercase tracking-[0.12em] text-ash">
              <span>{daily[0] ? shortDate(daily[0].date) : ""}</span>
              <span>{daily[daily.length - 1] ? shortDate(daily[daily.length - 1].date) : ""}</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-line/60 bg-white/[0.02] px-3 py-2">
              <div className="text-[9px] uppercase tracking-[0.12em] text-ash">Best day</div>
              <div className="num mt-1 text-sm text-emerald">
                {bestDay >= 0 ? "+" : ""}
                {bestDay.toFixed(1)}u
              </div>
            </div>
            <div className="rounded-lg border border-line/60 bg-white/[0.02] px-3 py-2">
              <div className="text-[9px] uppercase tracking-[0.12em] text-ash">Worst day</div>
              <div className="num mt-1 text-sm text-rose">
                {worstDay >= 0 ? "+" : ""}
                {worstDay.toFixed(1)}u
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle kicker="Calibration" title="Predicted vs actual" />
          <div className="space-y-3">
            {calibration.map((bucket) => (
              <div key={bucket.label}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="num text-fog">{bucket.label}</span>
                  <span className="num text-white">
                    {pct(bucket.hitRate, 0)} <span className="text-ash">/ {pct(bucket.predictedRate, 0)}</span>
                  </span>
                </div>
                <div className="mt-1.5 space-y-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-mint" style={{ width: `${bucket.hitRate * 100}%` }} />
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-white/25"
                      style={{ width: `${bucket.predictedRate * 100}%` }}
                    />
                  </div>
                </div>
                <div className="mt-0.5 text-[9px] text-ash">
                  {bucket.legs} legs · ROI {pts(bucket.roi)}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-ash">
            Mint = realised hit rate. Grey = what the model predicted. The two should sit on top of each other;
            drift upward means the model is over-confident.
          </p>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle
            kicker="By market family"
            title="Where the edge lives"
            right={
              worstMarket ? (
                <span className="text-[10px] uppercase tracking-[0.1em] text-ash">
                  weakest: <span className="text-rose/90">{worstMarket.label}</span>
                </span>
              ) : null
            }
          />
          <div className="space-y-2.5">
            {byMarket.map((m) => (
              <div key={m.label} className="rounded-lg border border-line/60 bg-white/[0.015] px-3 py-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-white">{m.label}</span>
                  <span className={cx("num font-medium", m.roi >= 0 ? "text-emerald" : "text-rose")}>
                    {pts(m.roi)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald/60 to-mint"
                      style={{ width: `${(m.legs / maxMarketLegs) * 100}%` }}
                    />
                  </div>
                  <span className="num w-24 text-right text-[9px] text-ash">
                    {m.legs} legs · {pct(m.hitRate, 0)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-4">
          <SectionTitle kicker="Ladder audit" title="Did the slips land?" />
          <div className="overflow-hidden rounded-xl border border-line/60">
            <div className="grid grid-cols-[64px_1fr_56px_56px_64px] gap-2 border-b border-line bg-white/[0.02] px-3 py-2 text-[9px] font-semibold uppercase tracking-[0.1em] text-ash">
              <div>Target</div>
              <div>Built</div>
              <div className="text-right">Won</div>
              <div className="text-right">Hit</div>
              <div className="text-right">Avg x</div>
            </div>
            {slips.map((s) => (
              <div
                key={s.target}
                className="grid grid-cols-[64px_1fr_56px_56px_64px] items-center gap-2 border-b border-line/40 px-3 py-2 text-[11px] last:border-0"
              >
                <div className="num font-semibold text-white">{s.target}x</div>
                <div className="num text-fog">{s.built} slips</div>
                <div className="num text-right text-mint">{s.won}</div>
                <div className="num text-right text-fog">{pct(s.hitRate, 0)}</div>
                <div className="num text-right text-ash">{s.avgOdds.toFixed(1)}</div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed text-ash">
            A 200x build landing one time in fourteen matchdays is exactly what a ~1% joint chance looks like. The
            ladder is not a promise — it is a probability you can inspect before staking.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-line bg-panel/60 p-4">
        <SectionTitle kicker="Daily log" title="Last 14 matchdays" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[11px]">
            <thead>
              <tr className="text-left text-[9px] uppercase tracking-[0.12em] text-ash">
                <th className="pb-2 font-semibold">Date</th>
                <th className="pb-2 text-right font-semibold">Legs</th>
                <th className="pb-2 text-right font-semibold">Won</th>
                <th className="pb-2 text-right font-semibold">Hit rate</th>
                <th className="pb-2 text-right font-semibold">ROI</th>
                <th className="pb-2 text-right font-semibold">Bank</th>
              </tr>
            </thead>
            <tbody>
              {[...daily].reverse().map((d) => (
                <tr key={d.date} className="border-t border-line/40">
                  <td className="py-1.5 text-fog">{shortDate(d.date)}</td>
                  <td className="num py-1.5 text-right text-fog">{d.legs}</td>
                  <td className="num py-1.5 text-right text-white">{d.wins}</td>
                  <td className="num py-1.5 text-right text-fog">{pct(d.hitRate, 0)}</td>
                  <td className={cx("num py-1.5 text-right", d.roi >= 0 ? "text-emerald" : "text-rose")}>
                    {pts(d.roi, 1)}
                  </td>
                  <td className="num py-1.5 text-right text-white">{d.bankAfter.toFixed(1)}u</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-amber/20 bg-amber/[0.04] p-4">
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber">Read this before staking</div>
        <p className="mt-2 text-[11px] leading-relaxed text-fog">{backtest.disclaimer}</p>
        <p className="mt-2 text-[11px] leading-relaxed text-fog">
          Even a genuinely positive-edge model loses most accumulators: a 1% joint win chance wins once in a hundred
          tries. Stake only what you can lose, and never chase a lost slip with a bigger one.
        </p>
      </section>
    </div>
  );
}
