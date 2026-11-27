/**
 * Pure numerical methods for scientific computation.
 * All methods operate on real numbers and return explicit diagnostic metadata.
 */

export function centralDifference(fn: (x: number) => number, x: number, h = 1e-5): number {
  if (h <= 0) throw new Error('Step size h must be positive.');
  return (fn(x + h) - fn(x - h)) / (2 * h);
}

export function simpsonIntegrate(
  fn: (x: number) => number,
  a: number,
  b: number,
  intervals = 100
): number {
  const m = Math.max(2, Math.floor(intervals));
  const n = m % 2 === 0 ? m : m + 1;
  const h = (b - a) / n;
  let sum = fn(a) + fn(b);
  for (let i = 1; i < n; i++) {
    const x = a + i * h;
    sum += (i % 2 === 0 ? 2 : 4) * fn(x);
  }
  return (h / 3) * sum;
}

export function bisectionRoot(
  fn: (x: number) => number,
  a: number,
  b: number,
  tolerance = 1e-7,
  maxIterations = 100
): { root: number; iterations: number; converged: boolean } {
  let lo = a;
  let hi = b;
  let flo = fn(lo);
  const fhi = fn(hi);
  if (Math.abs(flo) <= tolerance) {
    return { root: lo, iterations: 0, converged: true };
  }
  if (Math.abs(fhi) <= tolerance) {
    return { root: hi, iterations: 0, converged: true };
  }
  if (Math.sign(flo) === Math.sign(fhi)) {
    throw new Error('Bisection requires f(a) and f(b) to have opposite signs.');
  }
  let mid = (lo + hi) / 2;
  for (let i = 1; i <= maxIterations; i++) {
    mid = (lo + hi) / 2;
    const fmid = fn(mid);
    if (Math.abs(fmid) < tolerance || Math.abs(hi - lo) / 2 < tolerance) {
      return { root: mid, iterations: i, converged: true };
    }
    if (Math.sign(flo) !== Math.sign(fmid)) {
      hi = mid;
    } else {
      lo = mid;
      flo = fmid;
    }
  }
  return { root: mid, iterations: maxIterations, converged: false };
}

export function linearInterpolate(x0: number, y0: number, x1: number, y1: number, x: number): number {
  if (x1 === x0) throw new Error('Interpolation requires distinct x0 and x1.');
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

export function vectorMagnitude(v: [number, number, number]): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function vectorDot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vectorCross(
  a: [number, number, number],
  b: [number, number, number]
): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function matrix2x2Determinant(a: number, b: number, c: number, d: number): number {
  return a * d - b * c;
}

export function rssErrorPropagation(uncertainties: number[]): number {
  return Math.sqrt(uncertainties.reduce((acc, u) => acc + u * u, 0));
}

export function basicStatistics(values: number[]): {
  count: number;
  mean: number;
  variance: number;
  stdDev: number;
  min: number;
  max: number;
} {
  if (values.length === 0) {
    throw new Error('Statistics require at least one value.');
  }
  const count = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / count;
  const variance =
    count > 1 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (count - 1) : 0;
  return {
    count,
    mean,
    variance,
    stdDev: Math.sqrt(variance),
    min: Math.min(...values),
    max: Math.max(...values),
  };
}
