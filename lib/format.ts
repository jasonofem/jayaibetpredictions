export function pct(value: number, dp = 1): string {
  return `${(value * 100).toFixed(dp)}%`;
}

export function pts(value: number, dp = 1): string {
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(dp)}`;
}

export function odds(value: number): string {
  return value.toFixed(2);
}

export function dateLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function tierStyle(tier: string): string {
  switch (tier) {
    case "BANKER":
      return "border-emerald/30 bg-emerald/10 text-emerald";
    case "CORE":
      return "border-mint/30 bg-mint/10 text-mint";
    case "VALUE":
      return "border-sky-400/30 bg-sky-400/10 text-sky-300";
    case "STRETCH":
      return "border-amber/30 bg-amber/10 text-amber";
    default:
      return "border-rose/30 bg-rose/10 text-rose";
  }
}

export function gradeStyle(grade: string): string {
  switch (grade) {
    case "A":
      return "border-emerald/40 bg-emerald/10 text-emerald";
    case "B":
      return "border-mint/40 bg-mint/10 text-mint";
    case "C":
      return "border-amber/40 bg-amber/10 text-amber";
    case "D":
      return "border-orange-400/40 bg-orange-400/10 text-orange-300";
    default:
      return "border-rose/40 bg-rose/10 text-rose";
  }
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function bookingCode(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  let v = h;
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[v % alphabet.length];
    v = Math.floor(v / 7) + 13 * (i + 3);
  }
  return `JYA-${out.slice(0, 4)}-${out.slice(4)}`;
}


export function feedBadge(meta: { source: string; fallback: boolean }): {
  label: string;
  tone: "neutral" | "mint" | "emerald" | "amber" | "rose" | "sky";
} {
  if (meta.source === "LIVE_FEED") return { label: "Live", tone: "emerald" };
  if (meta.source === "SAMPLE_FEED") return { label: "Sample", tone: "sky" };
  if (meta.fallback) return { label: "Fallback", tone: "rose" };
  return { label: "Demo", tone: "amber" };
}
