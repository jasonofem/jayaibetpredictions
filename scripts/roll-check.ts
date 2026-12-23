import { candidateDates } from "@/lib/engine/board";

// The desk must never show a mixed slate, but an empty day (cup week, winter
// break) should still hand over to the next matchday. These assertions pin the
// roll-forward window and its two guard rails.
function main(): void {
  const problems: string[] = [];
  const expect = (label: string, got: unknown, want: unknown) => {
    const a = JSON.stringify(got);
    const b = JSON.stringify(want);
    if (a !== b) problems.push(`${label}: got ${a}, want ${b}`);
  };

  // Today, empty → probe today plus the next six days, in order.
  expect("today rolls a week", candidateDates("2026-12-23", "2026-12-23"), [
    "2026-12-23",
    "2026-12-24",
    "2026-12-25",
    "2026-12-26",
    "2026-12-27",
    "2026-12-28",
    "2026-12-29",
  ]);

  // A future date rolls forward from itself, never backwards.
  const future = candidateDates("2026-12-28", "2026-12-23");
  expect("future starts at the date", future[0], "2026-12-28");
  expect("future never goes back", future.every((d) => d >= "2026-12-28"), true);

  // A historical date is pinned: browsing an empty Tuesday must not show next week.
  expect("history is pinned", candidateDates("2026-12-01", "2026-12-23"), ["2026-12-01"]);

  // Explicit opt-out (grading, ledger writes) is always a single date.
  expect("roll disabled", candidateDates("2026-12-23", "2026-12-23", false), ["2026-12-23"]);

  // Month and year boundaries are handled by the date maths.
  expect("month boundary", candidateDates("2026-12-30", "2026-12-30").at(-1), "2027-01-05");
  expect("leap year", candidateDates("2028-02-27", "2028-02-27").at(-1), "2028-03-04");

  if (problems.length > 0) {
    console.error(`roll-forward check FAILED:\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }
  console.log("roll-forward check passed (7-day window, forward only, history pinned)");
}

main();
