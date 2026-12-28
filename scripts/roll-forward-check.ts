// Proves the empty-day behaviour without touching the network: fetch is stubbed
// so the next three days have no fixtures and the day after that does. The board
// must roll forward to it and never show a mixed slate or drop to demo data.
// Dates are relative to the real WAT matchday, so this check does not rot.
import { watToday } from "@/lib/engine/board";

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const TODAY = watToday();
const CARD_DAY = shiftDate(TODAY, 3);
const CARD_DAY_ESPN = CARD_DAY.replace(/-/g, "");
const EMPTY_DAYS = new Set([0, 1, 2].map((n) => shiftDate(TODAY, n).replace(/-/g, "")));

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

const realFetch = globalThis.fetch;

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

  const scoreboard = url.match(/sports\/soccer\/([a-z0-9.]+)\/scoreboard\?dates=(\d{8})/);
  if (scoreboard) {
    const [, slug, day] = scoreboard;
    if (slug !== "eng.1" || day !== CARD_DAY_ESPN || EMPTY_DAYS.has(day)) {
      return jsonResponse({ events: [] });
    }
    return jsonResponse({
      events: [
        {
          id: "999001",
          date: `${CARD_DAY}T15:00Z`,
          competitions: [
            {
              status: { type: { state: "pre", completed: false } },
              competitors: [
                {
                  homeAway: "home",
                  form: "WWDDW",
                  records: [{ type: "total", summary: "10-4-2" }],
                  team: { displayName: "Arsenal", shortDisplayName: "Arsenal", abbreviation: "ARS" },
                },
                {
                  homeAway: "away",
                  form: "WDWLW",
                  records: [{ type: "total", summary: "9-3-4" }],
                  team: { displayName: "Manchester City", shortDisplayName: "Man City", abbreviation: "MCI" },
                },
              ],
            },
          ],
        },
      ],
    });
  }

  if (url.includes("/standings")) return jsonResponse({ children: [] });
  if (url.includes("/odds")) return jsonResponse({ items: [] });
  return realFetch(input as RequestInfo, init);
};

async function main(): Promise<void> {
  const { getBoard } = await import("@/lib/engine/board");
  const problems: string[] = [];

  const rolled = await getBoard({ date: TODAY });
  console.log(`rolled → ${rolled.meta.source} · ${rolled.meta.date} · ${rolled.meta.fixtures} fixtures`);
  if (rolled.meta.source !== "LIVE_FEED") problems.push(`expected LIVE_FEED, got ${rolled.meta.source}`);
  if (rolled.meta.date !== CARD_DAY) problems.push(`expected ${CARD_DAY}, got ${rolled.meta.date}`);
  if (rolled.fixtures.length === 0) problems.push("rolled board has no fixtures");
  if (rolled.fixtures.some((f) => f.date !== CARD_DAY)) problems.push("rolled board mixes matchdays");
  const note = rolled.meta.notes.find((n) => n.startsWith("No fixtures on"));
  if (!note) problems.push("missing roll-forward note");
  else console.log(`note → ${note}`);

  // The rolled board is served from the in-memory cache on a second hit; the
  // roll note must not accumulate duplicates there.
  const again = await getBoard({ date: TODAY });
  const repeats = again.meta.notes.filter((n) => n.startsWith("No fixtures on")).length;
  console.log(`cache hit → ${again.meta.date} · roll notes ${repeats}`);
  if (repeats !== 1) problems.push(`roll note repeated ${repeats}× on a cached board`);

  // Pinned request (grading, historical views) must not roll.
  const pinned = await getBoard({ date: TODAY, roll: false });
  console.log(`pinned → ${pinned.meta.source} · ${pinned.meta.date}`);
  if (pinned.meta.date !== TODAY) problems.push(`pinned board moved to ${pinned.meta.date}`);

  // Beyond the window: demo slate, flagged as fallback.
  const beyond = await getBoard({ date: shiftDate(TODAY, 10) });
  console.log(`beyond window → ${beyond.meta.source} · ${beyond.meta.date}`);
  if (beyond.meta.source !== "DEMO_FEED") problems.push("expected demo beyond the roll window");
  if (!beyond.meta.fallback) problems.push("demo board should be flagged as fallback");

  // History is pinned: an empty date in the past never rolls forward.
  const past = shiftDate(TODAY, -3);
  const history = await getBoard({ date: past });
  console.log(`past ${past} → ${history.meta.source} · ${history.meta.date}`);
  if (history.meta.date !== past) problems.push(`historical date moved to ${history.meta.date}`);

  if (problems.length > 0) {
    console.error(`\nroll-forward check FAILED:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log(`\nroll-forward network check passed (${TODAY}–${shiftDate(TODAY, 2)} empty → ${CARD_DAY}, never mixed, pinned stays)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
