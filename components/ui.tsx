"use client";

import { cx, gradeStyle, pct, tierStyle } from "@/lib/format";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-mint text-ink shadow-[0_0_24px_-6px_rgba(201,247,94,0.65)]">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M13 2 4.5 13.5H11l-1 8.5L19.5 10H13l0-8Z" fill="currentColor" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <div className="text-[15px] font-semibold tracking-tight text-white">
            JAYA<span className="text-mint">.AI</span>
          </div>
          <div className="mt-1 text-[9px] font-medium uppercase tracking-[0.22em] text-ash">
            Prediction desk
          </div>
        </div>
      )}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "mint" | "emerald" | "amber" | "rose" | "sky";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-line bg-white/[0.03] text-fog",
    mint: "border-mint/30 bg-mint/10 text-mint",
    emerald: "border-emerald/30 bg-emerald/10 text-emerald",
    amber: "border-amber/30 bg-amber/10 text-amber",
    rose: "border-rose/30 bg-rose/10 text-rose",
    sky: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function TierBadge({ tier }: { tier: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em]",
        tierStyle(tier),
      )}
    >
      {tier}
    </span>
  );
}

export function GradeBadge({ grade, label }: { grade: string; label?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.14em]",
        gradeStyle(grade),
      )}
    >
      <span className="grid h-4 w-4 place-items-center rounded-sm bg-white/10 text-[10px]">{grade}</span>
      {label ?? "Risk"}
    </span>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone = "default",
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "default" | "mint" | "emerald" | "amber";
  className?: string;
}) {
  const valueTone =
    tone === "mint" ? "text-mint" : tone === "emerald" ? "text-emerald" : tone === "amber" ? "text-amber" : "text-white";
  return (
    <div className={cx("rounded-2xl border border-line bg-panel-2/70 p-4", className)}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">{label}</div>
      <div className={cx("num mt-2 text-2xl font-semibold tracking-tight", valueTone)}>{value}</div>
      {sub ? <div className="mt-1 text-[11px] text-fog">{sub}</div> : null}
    </div>
  );
}

export function WinBar({
  home,
  draw,
  away,
  height = 6,
}: {
  home: number;
  draw: number;
  away: number;
  height?: number;
}) {
  return (
    <div className="flex w-full overflow-hidden rounded-full bg-white/5" style={{ height }}>
      <div className="bg-emerald/80" style={{ width: `${home * 100}%` }} title={`Home ${pct(home)}`} />
      <div className="bg-white/25" style={{ width: `${draw * 100}%` }} title={`Draw ${pct(draw)}`} />
      <div className="bg-mint/80" style={{ width: `${away * 100}%` }} title={`Away ${pct(away)}`} />
    </div>
  );
}

export function FormPills({ results }: { results: string[] }) {
  return (
    <div className="flex items-center gap-[3px]">
      {results.map((r, i) => (
        <span
          key={i}
          className={cx(
            "grid h-4 w-4 place-items-center rounded-[4px] text-[8px] font-bold",
            r === "W" && "bg-emerald/15 text-emerald",
            r === "D" && "bg-white/10 text-fog",
            r === "L" && "bg-rose/15 text-rose",
          )}
        >
          {r}
        </span>
      ))}
    </div>
  );
}

export function Sparkline({
  values,
  width = 320,
  height = 64,
  stroke = "#c9f75e",
}: {
  values: number[];
  width?: number;
  height?: number;
  stroke?: string;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const points = values.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / span) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = `M${points.join(" L")}`;
  const area = `${line} L${width},${height} L0,${height} Z`;
  const last = values[values.length - 1];
  const lastY = height - ((last - min) / span) * (height - 8) - 4;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#sparkFill)" />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx={width} cy={lastY} r="2.6" fill={stroke} />
    </svg>
  );
}

export function Meter({ value, tone = "mint" }: { value: number; tone?: "mint" | "emerald" | "amber" | "rose" }) {
  const color =
    tone === "emerald" ? "bg-emerald" : tone === "amber" ? "bg-amber" : tone === "rose" ? "bg-rose" : "bg-mint";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div className={cx("h-full rounded-full", color)} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}

export function SectionTitle({
  kicker,
  title,
  right,
}: {
  kicker?: string;
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        {kicker ? (
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mint/80">{kicker}</div>
        ) : null}
        <h2 className="text-lg font-semibold tracking-tight text-white md:text-xl">{title}</h2>
      </div>
      {right}
    </div>
  );
}


export function TeamCrest({ name, code, size = 20 }: { name: string; code: string; size?: number }) {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (Math.imul(h, 31) + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border border-white/10 font-bold text-white/85"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.32,
        background: `linear-gradient(150deg, hsl(${hue} 48% 34%), hsl(${(hue + 46) % 360} 42% 17%))`,
        letterSpacing: "0.02em",
      }}
      aria-hidden
    >
      {code.slice(0, 3)}
    </span>
  );
}
