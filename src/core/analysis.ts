// Analysis of a curve: roots, extrema, derivative, tangent. Numbers only, no drawing.
import type { Curve } from "./curve.ts";
import { intersectAreas } from "./params.ts";

export type Fn = (x: number) => number;

export interface Extremum {
  x: number;
  y: number;
  kind: "min" | "max";
}

export interface Tangent {
  x: number;
  y: number;
  slope: number;
}

export const ANALYSIS_KEYS = ["roots", "extrema", "derivative", "tangent", "difference", "intersections", "integral"] as const;
export type AnalysisKey = (typeof ANALYSIS_KEYS)[number];
export type AnalysisOptions = Record<AnalysisKey, boolean>;

export function defaultAnalysis(): AnalysisOptions {
  return { roots: false, extrema: false, derivative: false, tangent: false, difference: false, intersections: false, integral: false };
}

/** Numeric noise like -8e-13 shows as 0. */
export function clean(v: number): number {
  return Math.abs(v) < 1e-9 ? 0 : v;
}

const MAX_RESULTS = 200;
const SAMPLES = 2000;

/** Derivative at x (five point formula; the step follows the size of x). */
export function derivativeAt(f: Fn, x: number): number {
  const h = 1e-4 * Math.max(1, Math.abs(x));
  return (8 * (f(x + h) - f(x - h)) - (f(x + 2 * h) - f(x - 2 * h))) / (12 * h);
}

/** Bisection for a sign change of g between a and b; returns the better end after 80 rounds. */
function bisect(g: Fn, a: number, b: number): number {
  let ya = g(a);
  for (let i = 0; i < 80 && b - a > 0; i++) {
    const m = (a + b) / 2;
    const ym = g(m);
    if (!Number.isFinite(ym)) break;
    if (ym === 0) return m;
    if (Math.sign(ym) === Math.sign(ya)) {
      a = m;
      ya = ym;
    } else b = m;
  }
  return (a + b) / 2;
}

/** Smallest |f| between a and b by golden section search. */
function minAbs(f: Fn, a: number, b: number): number {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  for (let i = 0; i < 80; i++) {
    if (Math.abs(f(c)) < Math.abs(f(d))) b = d;
    else a = c;
    c = b - r * (b - a);
    d = a + r * (b - a);
  }
  return (a + b) / 2;
}

function dedupe(xs: number[], tol: number): number[] {
  const out: number[] = [];
  for (const x of [...xs].sort((p, q) => p - q)) if (!out.length || x - out[out.length - 1] > tol) out.push(x);
  return out;
}

/** Roots of f in [lo, hi]: sign changes (poles are not roots) and touching points like x². */
export function findRoots(f: Fn, lo: number, hi: number, samples = SAMPLES): number[] {
  if (!(hi > lo)) return [];
  const step = (hi - lo) / samples;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = i === samples ? hi : lo + i * step;
    xs.push(x);
    ys.push(f(x));
  }
  const scale = Math.max(1e-12, ...ys.filter(Number.isFinite).map(Math.abs).filter((v) => v < 1e12));
  const found: number[] = [];
  for (let i = 0; i < samples && found.length < MAX_RESULTS; i++) {
    const ya = ys[i]!;
    const yb = ys[i + 1]!;
    if (!Number.isFinite(ya) || !Number.isFinite(yb)) continue;
    if (ya === 0) {
      found.push(xs[i]!);
    } else if (Math.sign(ya) !== Math.sign(yb) && yb !== 0) {
      const r = bisect(f, xs[i]!, xs[i + 1]!);
      const yr = f(r);
      if (Number.isFinite(yr) && Math.abs(yr) <= Math.min(Math.abs(ya), Math.abs(yb))) found.push(r);
    } else if (i > 0 && Number.isFinite(ys[i - 1]!)) {
      // touching: |f| has a local minimum at this sample but no sign change
      const ym = ys[i - 1]!;
      if (Math.abs(ya) < Math.abs(ym) && Math.abs(ya) <= Math.abs(yb) && Math.sign(ym) === Math.sign(ya) && Math.sign(ya) === Math.sign(yb)) {
        const r = minAbs(f, xs[i - 1]!, xs[i + 1]!);
        if (Math.abs(f(r)) < 1e-9 * Math.max(1, scale)) found.push(r);
      }
    }
  }
  if (ys[samples] === 0) found.push(xs[samples]!);
  return dedupe(found, step * 1.5);
}

/** Local minima and maxima of f in [lo, hi] (where the derivative changes sign). */
export function findExtrema(f: Fn, lo: number, hi: number, samples = SAMPLES): Extremum[] {
  if (!(hi > lo)) return [];
  const d: Fn = (x) => derivativeAt(f, x);
  const step = (hi - lo) / samples;
  const xs: number[] = [];
  const ds: number[] = [];
  for (let i = 0; i <= samples; i++) {
    const x = i === samples ? hi : lo + i * step;
    xs.push(x);
    ds.push(d(x));
  }
  const out: Extremum[] = [];
  for (let i = 0; i < samples && out.length < MAX_RESULTS; i++) {
    const a = ds[i]!;
    const b = ds[i + 1]!;
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0 || Math.sign(a) === Math.sign(b)) continue;
    const x = bisect(d, xs[i]!, xs[i + 1]!);
    const y = f(x);
    if (!Number.isFinite(y)) continue;
    const kind = a > 0 ? "max" : "min";
    // a jump of the function (pole, step) is no extremum: the neighbours must lie on one side
    const e = step * 0.5;
    const yl = f(x - e);
    const yr = f(x + e);
    if (!Number.isFinite(yl) || !Number.isFinite(yr)) continue;
    if (Math.abs(y) > 1 && Math.abs(y) > 10 * Math.max(Math.abs(yl), Math.abs(yr))) continue; // spike next to a pole
    const tol = 1e-9 * Math.max(1, Math.abs(y));
    if (kind === "max" ? yl > y + tol || yr > y + tol : yl < y - tol || yr < y - tol) continue;
    out.push({ x, y, kind });
  }
  return out;
}

export function tangentAt(f: Fn, x: number): Tangent | null {
  const y = f(x);
  const slope = derivativeAt(f, x);
  return Number.isFinite(y) && Number.isFinite(slope) ? { x, y, slope } : null;
}

/** Text for the tangent line y = m x + n. */
export function tangentEquation(t: Tangent): string {
  const n = t.y - t.slope * t.x;
  const r = (v: number) => Number(v.toPrecision(5)).toString();
  return `y = ${r(t.slope)}·x ${n < 0 ? "−" : "+"} ${r(Math.abs(n))}`;
}

// ---- on curves (respects the x areas) ----

export function rootsOfCurve(c: Curve, lo: number, hi: number): number[] {
  const f: Fn = (x) => c.valueAt(x);
  return dedupe(intersectAreas(c.areas, lo, hi).flatMap((a) => findRoots(f, a.min, a.max)), 1e-9);
}

export function extremaOfCurve(c: Curve, lo: number, hi: number): Extremum[] {
  const f: Fn = (x) => c.valueAt(x);
  return intersectAreas(c.areas, lo, hi).flatMap((a) => findExtrema(f, a.min, a.max));
}

/** The derivative as a curve of its own (for drawing); not part of any manager. */
export function derivativeCurve(c: Curve): Curve {
  const d = Object.create(Object.getPrototypeOf(c)) as Curve;
  Object.assign(d, c);
  const f: Fn = (x) => c.valueAt(x);
  d.valueAt = (x: number) => (Number.isFinite(f(x)) ? derivativeAt(f, x) : NaN);
  return d;
}

// ---- compare two curves ----

/** The difference a − b as a curve of its own (for drawing); NaN where one of them is not defined. */
export function differenceCurve(a: Curve, b: Curve): Curve {
  const d = Object.create(Object.getPrototypeOf(a)) as Curve;
  Object.assign(d, a);
  d.definition = { ...a.definition, poles: a.definition.poles || b.definition.poles };
  d.valueAt = (x: number) => {
    const p = a.valueAt(x);
    const q = b.valueAt(x);
    return Number.isFinite(p) && Number.isFinite(q) ? p - q : NaN;
  };
  return d;
}

export interface Intersection {
  x: number;
  y: number;
}

/** Where the two curves meet or touch inside [lo, hi]. */
export function intersectionsOf(a: Curve, b: Curve, lo: number, hi: number): Intersection[] {
  const diff = (x: number) => {
    const p = a.valueAt(x);
    const q = b.valueAt(x);
    return Number.isFinite(p) && Number.isFinite(q) ? p - q : NaN;
  };
  return findRoots(diff, lo, hi).map((x) => ({ x, y: a.valueAt(x) }));
}
