// The desk used to publish six near-identical 30x–200x rungs: on 26 Dec every
// rung shared the same two anchors, both failed, and all four slips died on one
// result. This check pins the replacement behaviour — short banker rungs that
// actually land, a trimmed ladder, and rungs that are not copies of each other.
import { buildDemoBoard } from "@/lib/engine/board";
import { buildSlipLadder } from "@/lib/engine/slips";

function main(): void {
  const problems: string[] = [];
  const board = buildDemoBoard("2026-12-26");
  const slips = buildSlipLadder(board.pool, "balanced");
  const starters = slips.filter((s) => s.tier === "starter");
  const ladder = slips.filter((s) => s.tier === "ladder");

  console.log(`pool ${board.pool.length} picks · ${board.fixtures.length} fixtures`);
  for (const s of slips) {
    const oneIn = Math.max(2, Math.round(1 / Math.max(s.jointProbability, 0.002)));
    console.log(
      `${s.tier.padEnd(7)} ${String(s.target).padStart(3)}x → ${s.achieved.toFixed(2)}x · ` +
        `${s.legs.length} legs · ${(s.jointProbability * 100).toFixed(1)}% · 1 in ${oneIn} · ` +
        `min leg ${Math.min(...s.legs.map((l) => l.probability)).toFixed(2)}`,
    );
  }

  // 1. Bankers exist, are short, and are genuinely hittable.
  if (starters.length < 3) problems.push(`expected at least 3 banker rungs, got ${starters.length}`);
  for (const s of starters) {
    if (s.legs.length > 6) problems.push(`${s.target}x banker has ${s.legs.length} legs — that is not a banker`);
    if (s.legs.some((l) => l.probability < 0.55)) problems.push(`${s.target}x banker leans on a coin-flip leg`);
    if (s.jointProbability < 0.1) problems.push(`${s.target}x banker wins less than 1 day in 10`);
    if (!s.notes.some((n) => n.startsWith("Roughly one winning day in"))) {
      problems.push(`${s.target}x banker does not state its hit rate`);
    }
  }

  const double = starters.find((s) => s.target === 2);
  if (!double) problems.push("no 2x banker rung");
  else {
    if (double.legs.length > 3) problems.push(`2x banker uses ${double.legs.length} legs`);
    if (double.jointProbability < 0.45) {
      problems.push(`2x banker wins only ${(double.jointProbability * 100).toFixed(1)}% of the time`);
    }
  }

  // 2. Bankers do not share fixtures: they are the rungs you stake.
  const starterUse = new Map<string, number>();
  for (const s of starters) for (const l of s.legs) starterUse.set(l.fixtureId, (starterUse.get(l.fixtureId) ?? 0) + 1);
  const sharedStarter = [...starterUse.values()].filter((n) => n > 1).length;
  if (sharedStarter > 0) problems.push(`${sharedStarter} fixtures appear in more than one banker rung`);

  // 3. Hit rate must fall as the target climbs — no fake "safe" long shot.
  const ordered = [...starters, ...ladder].sort((a, b) => a.target - b.target);
  for (let i = 1; i < ordered.length; i += 1) {
    if (ordered[i].jointProbability > ordered[i - 1].jointProbability + 1e-9) {
      problems.push(`${ordered[i].target}x is more likely than ${ordered[i - 1].target}x`);
    }
  }

  // 4. The published ladder is trimmed and still offers the headline rungs.
  if (ladder.length === 0) problems.push("no ladder rungs published");
  if (!ladder.some((s) => s.target === 30)) problems.push("no 30x rung on the card");
  if (!slips.some((s) => s.target === 200)) problems.push("no 200x rung on the card");

  // 5. No fixture may prop up four or more rungs (the 26 Dec failure mode).
  const use = new Map<string, number>();
  for (const s of slips) for (const l of s.legs) use.set(l.fixtureId, (use.get(l.fixtureId) ?? 0) + 1);
  const overloaded = [...use.entries()].filter(([, n]) => n >= 4);
  if (overloaded.length) problems.push(`${overloaded.length} fixtures still prop up 4+ rungs`);
  const worst = Math.max(...use.values());
  console.log(`max rungs per fixture: ${worst} (was 4+ before, ten rungs over the same legs)`);

  // 6. A three-fixture slate still gets a banker instead of nothing at all.
  const seen = new Set<string>();
  const thin = board.pool.filter((p) => (seen.has(p.fixtureId) ? false : (seen.add(p.fixtureId), true))).slice(0, 3);
  const thinSlips = buildSlipLadder(thin, "balanced");
  const thinStarter = thinSlips.find((s) => s.tier === "starter");
  console.log(
    `thin slate (${thin.length} fixtures): ${thinSlips.map((s) => `${s.target}x(${(s.jointProbability * 100).toFixed(0)}%)`).join(" ") || "nothing"}`,
  );
  if (!thinStarter) problems.push("a three-fixture slate produced no banker rung");

  if (problems.length) {
    console.error(`\nbanker check FAILED:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nbanker + ladder check passed (short rungs first, hit rates honest, rungs separated)");
}

main();
