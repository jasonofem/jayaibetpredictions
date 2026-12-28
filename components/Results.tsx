"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Database, Loader2, RefreshCw, XCircle } from "lucide-react";
import type { HistoryDay, HistoryLeg, HistoryPayload, HistorySlip } from "@/lib/results/store";
import { cx, odds as fmtOdds, pct } from "@/lib/format";
import { Badge, SectionTitle, StatTile } from "@/components/ui";

const STATUS_TONE: Record<string, "neutral" | "mint" | "emerald" | "amber" | "rose"> = {
  won: "emerald",
  lost: "rose",
  pending: "neutral",
  partial: "amber",
  void: "neutral",
};

const STATUS_LABEL: Record<string, string> = {
  won: "Won",
  lost: "Lost",
  pending: "Awaiting result",
  partial: "Won · leg void",
  void: "Void",
};

function LegRow({ leg }: { leg: HistoryLeg }) {
  const icon =
    leg.status === "won" ? (
      <CheckCircle2 className="h-3 w-3 text-emerald" />
    ) : leg.status === "lost" ? (
      <XCircle className="h-3 w-3 text-rose" />
    ) : (
      <Clock className="h-3 w-3 text-ash" />
    );
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line/40 py-1.5 last:border-0">
      <div className="flex min-w-0 items-center gap-2">
        {icon}
        <span className="truncate text-[10px] text-fog">
          {leg.home} v {leg.away} · <span className="text-white/80">{leg.selection}</span>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-[10px]">
        <span className="num text-ash">{pct(leg.probability, 0)}</span>
        {leg.homeGoals !== null && leg.awayGoals !== null ? (
          <span className="num text-white">
            {leg.homeGoals}–{leg.awayGoals}
          </span>
        ) : (
          <span className="text-ash">—</span>
        )}
        <span className="num w-9 text-right text-white">{fmtOdds(leg.odds)}</span>
      </div>
    </div>
  );
}

function SlipRow({ slip }: { slip: HistorySlip }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-line/70">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2">
          <Badge tone={STATUS_TONE[slip.status] ?? "neutral"}>{STATUS_LABEL[slip.status] ?? slip.status}</Badge>
          <span className="num text-[11px] text-fog">{slip.target}x target</span>
          {slip.target <= 10 && <Badge tone="mint">banker</Badge>}
        </div>
        <div className="flex items-center gap-3">
          <span className="num text-[11px] text-white">{slip.achieved.toFixed(2)}x</span>
          <span className="hidden text-[10px] text-ash sm:inline">
            {slip.legs} legs · {pct(slip.jointProbability, 2)} model
          </span>
          <span className="text-[10px] text-ash">{open ? "hide" : "legs"}</span>
        </div>
      </button>
      {open && (
        <div className="border-t border-line/60 px-3 pb-2 pt-1">
          {slip.legsList.map((leg) => (
            <LegRow key={`${leg.home}${leg.away}${leg.marketKey}`} leg={leg} />
          ))}
        </div>
      )}
    </div>
  );
}

function DayCard({ day }: { day: HistoryDay }) {
  const graded = day.rungsWon + day.rungsLost;
  return (
    <section className="rounded-2xl border border-line bg-panel/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="num text-sm font-semibold text-white">{day.date}</span>
          <Badge tone={day.rungsPending > 0 ? "neutral" : day.rungsWon > 0 ? "emerald" : "rose"}>
            {day.rungsPending > 0 ? `${day.rungsPending} open` : `${day.rungsWon}/${graded} rungs landed`}
          </Badge>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-ash">
          <span>
            legs {day.legsWon}/{day.legsWon + day.legsLost}
            {day.legsVoid > 0 ? ` · ${day.legsVoid} void` : ""}
          </span>
          <span>{day.slips.length} rungs</span>
        </div>
      </div>
      <div className="space-y-2">
        {day.slips.map((slip) => (
          <SlipRow key={slip.id} slip={slip} />
        ))}
      </div>
    </section>
  );
}

function SetupCard() {
  const steps = [
    "Vercel dashboard → this project → Storage → Create Database",
    "Choose Neon, Free plan, region AWS us-east-1 (same region as the functions)",
    "Connect it to jayaibet-predictions, all three environments",
    "Deployments → Redeploy so DATABASE_URL reaches the build",
  ];
  return (
    <section className="rounded-2xl border border-mint/25 bg-mint/[0.04] p-5">
      <div className="flex items-center gap-2">
        <Database className="h-4 w-4 text-mint" />
        <h2 className="text-sm font-semibold text-white">Results need a database</h2>
      </div>
      <p className="mt-2 max-w-2xl text-[11px] leading-relaxed text-fog">
        The desk computes everything live and stores nothing yet, so there is no record to show. Add Neon once and
        every published ladder is frozen, graded against final scores and kept here.
      </p>
      <ol className="mt-3 space-y-1.5">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-2 text-[11px] text-fog">
            <span className="num shrink-0 text-mint">{i + 1}.</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[10px] text-ash">
        Already connected? The build reads <code className="text-mint">DATABASE_URL</code> — redeploy after adding it.
      </p>
    </section>
  );
}

export function Results() {
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/results?days=30", { cache: "no-store" });
      const body = (await res.json()) as HistoryPayload & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Results API returned ${res.status}`);
      setData(body);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load results");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(
    async (action: "record" | "settle") => {
      setBusy(action);
      setNotice(null);
      try {
        const res = await fetch("/api/results", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const body = (await res.json()) as Record<string, unknown>;
        if (!res.ok) throw new Error(String(body.error ?? `Request failed (${res.status})`));
        if (action === "record") {
          const rec = body.record as { recorded?: number; alreadyStored?: number; skippedReason?: string } | undefined;
          setNotice(
            rec?.skippedReason
              ? `Nothing recorded: ${rec.skippedReason}`
              : `Recorded ${rec?.recorded ?? 0} new rungs (${rec?.alreadyStored ?? 0} already stored).`,
          );
        } else {
          const today = body.settleToday as { legsSettled?: number; slipsWon?: number; slipsLost?: number } | undefined;
          const yesterday = body.settle as { legsSettled?: number } | undefined;
          setNotice(
            `Graded ${(today?.legsSettled ?? 0) + (yesterday?.legsSettled ?? 0)} legs · ${today?.slipsWon ?? 0} rungs won, ${
              today?.slipsLost ?? 0
            } lost today.`,
          );
        }
        await load();
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Action failed");
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  const totals = data?.totals;
  const settled = (totals?.won ?? 0) + (totals?.lost ?? 0) + (totals?.partial ?? 0);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/60 p-5 md:p-7">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="mint">Results ledger</Badge>
              <Badge tone="neutral">{data?.configured ? "Database connected" : "No database"}</Badge>
              {totals ? <Badge tone="neutral">{totals.matchdays} matchdays stored</Badge> : null}
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">
              What the ladder actually did
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-fog">
              The first time a rung is recorded it is frozen — legs, prices and model probabilities. After the final
              whistle every leg is graded from ESPN final scores, so the hit rate below is real, not simulated.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => void run("record")}
              disabled={busy !== null || !data?.configured}
              className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-fog transition hover:border-mint/40 hover:text-mint disabled:opacity-40"
            >
              {busy === "record" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Database className="h-3 w-3" />}
              Record today
            </button>
            <button
              onClick={() => void run("settle")}
              disabled={busy !== null || !data?.configured}
              className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-fog transition hover:border-mint/40 hover:text-mint disabled:opacity-40"
            >
              {busy === "settle" ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              Grade results
            </button>
          </div>
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-mint/25 bg-mint/[0.05] px-4 py-2.5 text-[11px] text-mint">{notice}</div>
      )}
      {error && (
        <div className="rounded-xl border border-rose/30 bg-rose/[0.06] px-4 py-2.5 text-[11px] text-rose">{error}</div>
      )}

      {data && !data.configured ? (
        <SetupCard />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Rungs landed"
              value={settled > 0 ? `${(totals?.won ?? 0) + (totals?.partial ?? 0)}/${settled}` : "—"}
              sub={`${totals?.pending ?? 0} awaiting result`}
              tone="mint"
            />
            <StatTile
              label="Leg hit rate"
              value={totals?.hitRate !== null && totals?.hitRate !== undefined ? pct(totals.hitRate, 1) : "—"}
              sub={`${totals?.legsWon ?? 0} won · ${totals?.legsLost ?? 0} lost`}
              tone="emerald"
            />
            <StatTile label="Legs stored" value={totals?.legs ?? 0} sub="one row per fixture per rung" />
            <StatTile
              label="Matchdays"
              value={totals?.matchdays ?? 0}
              sub={data?.today ? `today ${data.today}` : ""}
              tone="amber"
            />
          </div>

          {data && data.days.length === 0 ? (
            <section className="rounded-2xl border border-dashed border-line bg-panel/40 p-6 text-center">
              <div className="text-sm font-semibold text-white">Nothing recorded yet</div>
              <p className="mx-auto mt-2 max-w-md text-[11px] leading-relaxed text-fog">
                The ledger fills at 08:30 WAT every day (and again after the last whistle). You can also press
                “Record today” right now to freeze today&apos;s ladder — only live-feed matchdays are stored.
              </p>
            </section>
          ) : (
            <div className="space-y-4">
              <SectionTitle kicker="History" title="Recorded matchdays" />
              {data?.days.map((day) => (
                <DayCard key={day.date} day={day} />
              ))}
            </div>
          )}
        </>
      )}

      <section className={cx("rounded-2xl border border-line bg-panel/60 p-4", !data && "animate-pulse")}>
        <SectionTitle kicker="How grading works" title="Rules" />
        <ul className="space-y-1.5 text-[11px] leading-relaxed text-fog">
          <li>• A rung is only stored once, from the live feed — later price drift cannot rewrite it.</li>
          <li>• Every leg is graded from the full-time score: 1X2, double chance, totals, BTTS, team totals, handicap, combos, correct score.</li>
          <li>• Win-either-half needs half-time data the feed does not carry, so that leg is marked void and the rung shows “Won · leg void”.</li>
          <li>• A rung is lost the moment one leg loses; it stays open until every leg has finished.</li>
        </ul>
      </section>
    </div>
  );
}
