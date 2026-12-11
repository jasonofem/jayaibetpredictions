// Settles a market key against a final score. Returns null when the model
// cannot be graded from a full-time score alone (e.g. "win either half").

export function settleKey(key: string, home: number, away: number): boolean | null {
  const total = home + away;
  const [head, ...rest] = key.split(":");

  if (head === "1x2") {
    if (rest[0] === "H") return home > away;
    if (rest[0] === "D") return home === away;
    if (rest[0] === "A") return away > home;
  }

  if (head === "dc") {
    if (rest[0] === "1X") return home >= away;
    if (rest[0] === "X2") return away >= home;
    if (rest[0] === "12") return home !== away;
  }

  if (head === "ou") {
    const line = Number(rest[0]);
    return rest[1] === "O" ? total > line : total < line;
  }

  if (head === "btts") {
    const both = home > 0 && away > 0;
    return rest[0] === "Y" ? both : !both;
  }

  if (head === "tg") {
    const side = rest[0];
    const line = Number(rest[1]);
    const value = side === "H" ? home : away;
    return value > line;
  }

  if (head === "ah") {
    const side = rest[0];
    const line = Number(rest[1]);
    const margin = side === "H" ? home - away : away - home;
    const adjusted = margin + line;
    if (Math.abs(adjusted) < 0.001) return null; // push
    return adjusted > 0;
  }

  if (head === "combo") {
    const both = home > 0 && away > 0;
    switch (rest[0]) {
      case "btts_o25":
        return both && total > 2.5;
      case "H_o15":
        return home > away && total > 1.5;
      case "A_o15":
        return away > home && total > 1.5;
      case "H_btts":
        return home > away && both;
      case "dc1X_o15":
        return home >= away && total > 1.5;
      default:
        return null;
    }
  }

  if (head === "weoh") return null;

  if (head === "cs") {
    return rest[0] === `${home}-${away}`;
  }

  return null;
}
