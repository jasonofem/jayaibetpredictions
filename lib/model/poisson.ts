// Dixon-Coles adjusted bivariate Poisson scoreline model.

const MAX_GOALS = 9;
const RHO = -0.055;

const LOG_FACT = Array.from({ length: MAX_GOALS + 2 }, (_, k) => {
  let acc = 0;
  for (let i = 2; i <= k; i += 1) acc += Math.log(i);
  return acc;
});

export function poissonPmf(k: number, lambda: number): number {
  if (k < 0 || lambda <= 0) return 0;
  return Math.exp(k * Math.log(lambda) - lambda - LOG_FACT[k]);
}

export function buildMatrix(lambdaHome: number, lambdaAway: number): number[][] {
  const matrix: number[][] = [];
  for (let h = 0; h <= MAX_GOALS; h += 1) {
    const row: number[] = [];
    for (let a = 0; a <= MAX_GOALS; a += 1) {
      let p = poissonPmf(h, lambdaHome) * poissonPmf(a, lambdaAway);
      if (h === 0 && a === 0) p *= 1 - lambdaHome * lambdaAway * RHO;
      else if (h === 1 && a === 0) p *= 1 + lambdaAway * RHO;
      else if (h === 0 && a === 1) p *= 1 + lambdaHome * RHO;
      else if (h === 1 && a === 1) p *= 1 - RHO;
      row.push(Math.max(p, 0));
    }
    matrix.push(row);
  }
  // Re-normalise after the low-score correction (also absorbs the >MAX tail).
  let total = 0;
  for (const row of matrix) for (const p of row) total += p;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) matrix[h][a] /= total;
  }
  return matrix;
}

export function total(matrix: number[][]): number {
  let acc = 0;
  for (const row of matrix) for (const p of row) acc += p;
  return acc;
}

export function outcomeProbs(matrix: number[][]) {
  let home = 0;
  let draw = 0;
  let away = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const p = matrix[h][a];
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
    }
  }
  return { home, draw, away };
}

export function overProb(matrix: number[][], line: number): number {
  const floor = Math.floor(line);
  const half = line - floor;
  let over = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const goals = h + a;
      if (half === 0.5 ? goals > floor : goals >= floor) over += matrix[h][a];
    }
  }
  return over;
}

export function btts(matrix: number[][]): number {
  let yes = 0;
  for (let h = 1; h < matrix.length; h += 1) {
    for (let a = 1; a < matrix[h].length; a += 1) yes += matrix[h][a];
  }
  return yes;
}

export function teamOver(matrix: number[][], side: "home" | "away", line: number): number {
  const floor = Math.floor(line);
  let acc = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const value = side === "home" ? h : a;
      if (value > floor) acc += matrix[h][a];
    }
  }
  return acc;
}

export function handicap(matrix: number[][], side: "home" | "away", line: number) {
  // Integer / half lines only: stake refunded on integer push.
  let win = 0;
  let push = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const margin = side === "home" ? h - a : a - h;
      const adjusted = margin + line;
      if (adjusted > 0.001) win += matrix[h][a];
      else if (Math.abs(adjusted) < 0.001) push += matrix[h][a];
    }
  }
  const effective = win / (1 - push);
  return { win: effective, push, line };
}

export function correctScores(matrix: number[][], count = 4) {
  const rows: { home: number; away: number; probability: number }[] = [];
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      const p = matrix[h][a];
      if (p > 0.004) rows.push({ home: h, away: a, probability: p });
    }
  }
  return rows.sort((x, y) => y.probability - x.probability).slice(0, count);
}

export function sampleScore(matrix: number[][], r: number) {
  let acc = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    for (let a = 0; a < matrix[h].length; a += 1) {
      acc += matrix[h][a];
      if (r < acc) return { home: h, away: a };
    }
  }
  return { home: 1, away: 0 };
}
