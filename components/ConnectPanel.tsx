"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Cloud, Database, ExternalLink, Loader2, PlugZap, TriangleAlert, X } from "lucide-react";
import type { Board } from "@/lib/types";
import { cx, feedBadge } from "@/lib/format";
import { Badge } from "@/components/ui";

export const STORAGE_KEYS = {
  provider: "jaya.sportsProvider",
  oddsProvider: "jaya.oddsProvider",
  sportsKey: "jaya.sportsKey",
  oddsKey: "jaya.oddsKey",
  rapidApi: "jaya.rapidApi",
} as const;

export interface StoredConnection {
  provider: string;
  oddsProvider: string;
  sportsKey: string;
  oddsKey: string;
  rapidApi?: boolean;
}

export function readStored(): StoredConnection {
  if (typeof window === "undefined") {
    return { provider: "", oddsProvider: "", sportsKey: "", oddsKey: "" };
  }
  return {
    // Empty string = let the server auto-detect: ESPN keyless feed, football only.
    provider: localStorage.getItem(STORAGE_KEYS.provider) ?? "",
    oddsProvider: localStorage.getItem(STORAGE_KEYS.oddsProvider) ?? "",
    sportsKey: localStorage.getItem(STORAGE_KEYS.sportsKey) ?? "",
    oddsKey: localStorage.getItem(STORAGE_KEYS.oddsKey) ?? "",
    rapidApi: localStorage.getItem(STORAGE_KEYS.rapidApi) === "1",
  };
}

export function persist(cfg: StoredConnection) {
  localStorage.setItem(STORAGE_KEYS.provider, cfg.provider);
  localStorage.setItem(STORAGE_KEYS.oddsProvider, cfg.oddsProvider);
  localStorage.setItem(STORAGE_KEYS.sportsKey, cfg.sportsKey);
  localStorage.setItem(STORAGE_KEYS.oddsKey, cfg.oddsKey);
  localStorage.setItem(STORAGE_KEYS.rapidApi, cfg.rapidApi ? "1" : "0");
}

export async function fetchBoard(
  date: string,
  cfg: StoredConnection,
): Promise<Board> {
  const headers: Record<string, string> = {};
  if (cfg.sportsKey.trim()) headers["x-sports-key"] = cfg.sportsKey.trim();
  if (cfg.rapidApi) headers["x-sports-host"] = "v3.football.api-sports.io";
  if (cfg.oddsKey.trim()) headers["x-odds-key"] = cfg.oddsKey.trim();
  const params = new URLSearchParams({ date, provider: cfg.provider, oddsProvider: cfg.oddsProvider });
  const res = await fetch(`/api/board?${params.toString()}`, { headers, cache: "no-store" });
  if (!res.ok) throw new Error(`Board request failed (${res.status})`);
  return (await res.json()) as Board;
}

const PROVIDERS = [
  { id: "", label: "Automatic", note: "ESPN keyless feed · football only · default", key: false },
  { id: "espn", label: "ESPN (keyless)", note: "Public fixtures, tables + DraftKings prices", key: false },
  { id: "api-football", label: "API-Football", note: "Global fixtures + league tables", key: true },
  { id: "sportybet", label: "SportyBet direct", note: "Keyless public markets", key: false },
  { id: "sample", label: "Sample payload", note: "Offline adapter test", key: false },
  { id: "demo", label: "Demo feed", note: "Deterministic matchday", key: false },
];

const ODDS_PROVIDERS = [
  { id: "", label: "Automatic", note: "ESPN / DraftKings when live" },
  { id: "espn", label: "ESPN / DraftKings", note: "Live 1X2 + totals, keyless" },
  { id: "model", label: "Model pricing", note: "Synthetic closing line" },
  { id: "the-odds-api", label: "The Odds API", note: "Pinnacle/Bet365 style book" },
  { id: "sportybet", label: "SportyBet prices", note: "Direct market prices" },
];

export function ConnectPanel({
  open,
  board,
  onClose,
  onBoard,
  onToast,
}: {
  open: boolean;
  board: Board;
  onClose: () => void;
  onBoard: (board: Board) => void;
  onToast: (msg: string) => void;
}) {
  const [cfg, setCfg] = useState<StoredConnection>({
    provider: "",
    oddsProvider: "",
    sportsKey: "",
    oddsKey: "",
    rapidApi: false,
  });
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (open) {
      setCfg(readStored());
      setResult(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const activeProvider = useMemo(
    () => PROVIDERS.find((p) => p.id === cfg.provider) ?? PROVIDERS[0],
    [cfg.provider],
  );

  const apply = async () => {
    setLoading(true);
    setResult(null);
    try {
      const next = await fetchBoard(board.meta.date, cfg);
      persist(cfg);
      onBoard(next);
      if (next.meta.fallback) {
        setResult({
          ok: false,
          message:
            next.meta.error ??
            "The feed did not return usable fixtures, so the demo matchday is being shown.",
        });
      } else if (next.meta.source === "LIVE_FEED" || next.meta.source === "SAMPLE_FEED") {
        setResult({
          ok: true,
          message: `${next.meta.source === "SAMPLE_FEED" ? "Sample feed" : "Live"} · ${next.meta.fixtures} fixtures from ${next.meta.providerLabel}. Prices: ${next.meta.oddsProviderLabel}.`,
        });
        onToast("Live feed connected");
        onClose();
      } else {
        setResult({ ok: true, message: "Demo feed active." });
        onToast("Demo feed active");
        onClose();
      }
    } catch (error) {
      setResult({
        ok: false,
        message: error instanceof Error ? error.message : "Could not reach the board API",
      });
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-6">
      <div className="absolute inset-0" onClick={onClose} aria-hidden />
      <div className="relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-line bg-ink-2 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-mint/10 text-mint">
                <PlugZap className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-white">Data connection</h2>
                <p className="text-[11px] text-ash">Live sports feed + optional odds provider</p>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-fog transition hover:border-rose/40 hover:text-rose"
            aria-label="Close connection panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5">
            <Badge tone={feedBadge(board.meta).tone}>{feedBadge(board.meta).label}</Badge>
            <span className="text-[11px] text-white">{board.meta.providerLabel}</span>
            <span className="text-[11px] text-ash">· {board.meta.fixtures} fixtures</span>
            <span className="text-[11px] text-ash">· odds: {board.meta.oddsProviderLabel}</span>
            <span className="ml-auto num text-[10px] text-ash">
              sync {new Date(board.meta.syncedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>

          {board.meta.notes.length > 0 && (
            <ul className="mb-4 space-y-1 rounded-xl border border-line/70 bg-black/20 p-3">
              {board.meta.notes.slice(0, 4).map((note, i) => (
                <li key={i} className="flex gap-2 text-[10px] leading-relaxed text-fog">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ash" />
                  {note}
                </li>
              ))}
            </ul>
          )}

          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">Sports feed</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                onClick={() => setCfg((c) => ({ ...c, provider: p.id }))}
                className={cx(
                  "rounded-xl border p-3 text-left transition",
                  cfg.provider === p.id
                    ? "border-mint/40 bg-mint/[0.07]"
                    : "border-line bg-white/[0.015] hover:border-line/80",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-white">{p.label}</span>
                  {p.key ? (
                    <span className="text-[9px] uppercase tracking-[0.1em] text-amber">key</span>
                  ) : (
                    <span className="text-[9px] uppercase tracking-[0.1em] text-emerald">free</span>
                  )}
                </div>
                <div className="mt-1 text-[10px] text-ash">{p.note}</div>
              </button>
            ))}
          </div>

          <div className="mt-4">
            <label className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">
              Sports API key
            </label>
            <input
              type="password"
              value={cfg.sportsKey}
              onChange={(e) => setCfg((c) => ({ ...c, sportsKey: e.target.value }))}
              placeholder={activeProvider.key ? "Paste your API-Football key" : "Automatic — no key needed"}
              disabled={!activeProvider.key}
              className="mt-1.5 w-full rounded-lg border border-line bg-panel/80 px-3 py-2 text-[12px] text-white placeholder:text-ash focus:border-mint/40 focus:outline-none disabled:opacity-50"
            />
            {cfg.provider === "api-football" && (
              <label className="mt-2 flex items-center gap-2 text-[10px] text-fog">
                <input
                  type="checkbox"
                  checked={Boolean(cfg.rapidApi)}
                  onChange={(e) => setCfg((c) => ({ ...c, rapidApi: e.target.checked }))}
                  className="h-3 w-3 accent-[#c9f75e]"
                />
                Key is from RapidAPI (adds the RapidAPI host header)
              </label>
            )}
            <p className="mt-1 text-[10px] leading-relaxed text-ash">
              Stored in this browser only and sent with each board request. Add{" "}
              <code className="text-fog">SPORTS_API_KEY</code> to the server environment to make it the default for
              every visitor.
            </p>
          </div>

          <div className="mt-5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">Odds provider</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {ODDS_PROVIDERS.map((p) => (
              <button
                key={p.id}
                onClick={() => setCfg((c) => ({ ...c, oddsProvider: p.id }))}
                className={cx(
                  "rounded-xl border p-2.5 text-left transition",
                  cfg.oddsProvider === p.id
                    ? "border-mint/40 bg-mint/[0.07]"
                    : "border-line bg-white/[0.015] hover:border-line/80",
                )}
              >
                <div className="text-[11px] font-medium text-white">{p.label}</div>
                <div className="mt-0.5 text-[9px] text-ash">{p.note}</div>
              </button>
            ))}
          </div>

          {cfg.oddsProvider !== "model" && cfg.oddsProvider !== "espn" && cfg.oddsProvider !== "sportybet" && (
            <div className="mt-4">
              <label className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ash">Odds API key</label>
              <input
                type="password"
                value={cfg.oddsKey}
                onChange={(e) => setCfg((c) => ({ ...c, oddsKey: e.target.value }))}
                placeholder="Paste your The Odds API key"
                className="mt-1.5 w-full rounded-lg border border-line bg-panel/80 px-3 py-2 text-[12px] text-white placeholder:text-ash focus:border-mint/40 focus:outline-none"
              />
              <p className="mt-1 text-[10px] text-ash">
                Optional. Without it the board keeps live fixtures but prices every market with the model.
              </p>
            </div>
          )}

          {result && (
            <div
              className={cx(
                "mt-4 flex gap-2 rounded-xl border p-3 text-[11px] leading-relaxed",
                result.ok
                  ? "border-emerald/30 bg-emerald/[0.06] text-emerald"
                  : "border-amber/30 bg-amber/[0.06] text-amber",
              )}
            >
              {result.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              {result.message}
            </div>
          )}

          <div className="mt-5 grid gap-2 text-[10px] text-ash sm:grid-cols-2">
            <a
              href="https://www.api-football.com/"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg border border-line px-3 py-2 transition hover:border-mint/30 hover:text-mint"
            >
              <span className="flex items-center gap-2">
                <Cloud className="h-3.5 w-3.5" /> Get an API-Football key
              </span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://the-odds-api.com/"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg border border-line px-3 py-2 transition hover:border-mint/30 hover:text-mint"
            >
              <span className="flex items-center gap-2">
                <Database className="h-3.5 w-3.5" /> Get a The Odds API key
              </span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <p className="mt-4 text-[10px] leading-relaxed text-ash">
            This sandbox blocks outbound API traffic, so live calls here will report a network error and fall back to
            the demo matchday. On a deployed server (Vercel etc.) the same code path reaches the provider directly.
          </p>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-panel/60 px-5 py-3">
          <button
            onClick={() => {
              const demo = { provider: "demo", oddsProvider: "model", sportsKey: "", oddsKey: "", rapidApi: false };
              setCfg(demo);
              persist(demo);
              setLoading(true);
              fetchBoard(board.meta.date, demo)
                .then((next) => {
                  onBoard(next);
                  setResult({ ok: true, message: "Demo feed active." });
                  onToast("Demo feed active");
                })
                .catch((e) => setResult({ ok: false, message: String(e) }))
                .finally(() => setLoading(false));
            }}
            className="rounded-lg border border-line px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-fog transition hover:border-line/80 hover:text-white"
          >
            Use demo feed
          </button>
          <button
            onClick={apply}
            disabled={loading}
            className="flex items-center gap-2 rounded-lg border border-mint/40 bg-mint/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-mint transition hover:bg-mint/20 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
            {loading ? "Connecting…" : "Save & fetch"}
          </button>
        </div>
      </div>
    </div>
  );
}
