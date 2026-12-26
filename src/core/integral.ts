// Area under a curve: numeric integral between two limits. Numbers only, no drawing.
import type { Curve } from "./curve.ts";
import type { Area } from "./params.ts";
import { intersectAreas } from "./params.ts";
import type { Fn } from "./analysis.ts";
import { findRoots } from "./analysis.ts";

/** Settings of the area display of one window; null limits mean the visible part. */
export interface AreaOptions {
  from: number | null;
  to: number | null;
  /** Area between the current curve and the compare curve instead of the x axis. */
  between: boolean;
}

export function defaultArea(): AreaOptions {
  return { from: null, to: null, between: false };
}

export interface IntegralResult {
  /** Signed integral (above the axis counts plus, below minus); null when no honest number exists. */
  value: number | null;
  /** Sum of the parts above the axis (zero or more). */
  positive: number;
  /** Sum of the parts below the axis (zero or less). */
  negative: number;
  /** Why there is no number: pole, gap, no convergence. */
  problem: string | null;
  /** Remarks that do not stop the result (parts outside the x areas were left out). */
  notes: string[];
}

const SAMPLES = 600;
const PIECES = 16;
const MAX_DEPTH = 40;
const MAX_EVALS = 400000;

const fmt = (n: number) => Number(n.toPrecision(5)).toString();

function failed(problem: string): IntegralResult {
  return { value: null, positive: 0, negative: 0, problem, notes: [] };
}

/** Looks for points where f is not defined or runs off to infinity; returns a message or null. */
function checkDefined(f: Fn, a: number, b: number): string | null {
  const step = (b - a) / SAMPLES;
  const ys: number[] = [];
  const xs: number[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const x = i === SAMPLES ? b : a + i * step;
    xs.push(x);
    ys.push(f(x));
  }
  for (let i = 0; i <= SAMPLES; i++) {
    if (!Number.isFinite(ys[i]!)) return `not defined near x = ${fmt(xs[i]!)}`;
  }
  const mags = ys.map(Math.abs).sort((p, q) => p - q);
  const median = mags[Math.floor(mags.length / 2)]!;
  for (let i = 0; i < SAMPLES; i++) {
    const p = ys[i]!;
    const q = ys[i + 1]!;
    if (Math.sign(p) !== Math.sign(q) && Math.min(Math.abs(p), Math.abs(q)) > 20 * (1 + median)) {
      return `pole near x = ${fmt((xs[i]! + xs[i + 1]!) / 2)}`;
    }
    if (Math.abs(p) > 1e9) return `pole near x = ${fmt(xs[i]!)}`;
  }
  return null;
}

interface Run {
  evals: number;
  unconverged: number;
}

/** Adaptive Simpson on one piece. */
function simpson(f: Fn, a: number, b: number, eps: number, run: Run): number {
  const fa = f(a);
  const fb = f(b);
  const m = (a + b) / 2;
  const fm = f(m);
  run.evals += 3;
  const whole = ((b - a) / 6) * (fa + 4 * fm + fb);
  const rec = (x0: number, x1: number, f0: number, fmid: number, f1: number, w: number, e: number, depth: number): number => {
    const mid = (x0 + x1) / 2;
    const lm = (x0 + mid) / 2;
    const rm = (mid + x1) / 2;
    const flm = f(lm);
    const frm = f(rm);
    run.evals += 2;
    const left = ((mid - x0) / 6) * (f0 + 4 * flm + fmid);
    const right = ((x1 - mid) / 6) * (fmid + 4 * frm + f1);
    const delta = left + right - w;
    if (Math.abs(delta) <= 15 * e) return left + right + delta / 15;
    if (depth >= MAX_DEPTH || run.evals > MAX_EVALS) {
      if (Math.abs(delta) > 1e-7 * Math.max(1, Math.abs(left + right))) run.unconverged++;
      return left + right + delta / 15;
    }
    return rec(x0, mid, f0, flm, fmid, left, e / 2, depth + 1) + rec(mid, x1, fmid, frm, f1, right, e / 2, depth + 1);
  };
  return rec(a, b, fa, fm, fb, whole, eps, 0);
}

/** Integral of f from a to b with the parts above and below the x axis told apart. */
export function integrate(f: Fn, a: number, b: number): IntegralResult {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return failed("the limits must be finite numbers");
  if (a === b) return { value: 0, positive: 0, negative: 0, problem: null, notes: [] };
  if (a > b) {
    const r = integrate(f, b, a);
    if (r.value === null) return r;
    return { ...r, value: -r.value, positive: -r.negative, negative: -r.positive };
  }
  const bad = checkDefined(f, a, b);
  if (bad) return failed(bad);
  // pieces between the roots, so that every piece has one sign and no kink inside
  const roots = findRoots(f, a, b).filter((r) => r > a && r < b);
  const cuts = [a, ...roots, b];
  const run: Run = { evals: 0, unconverged: 0 };
  let positive = 0;
  let negative = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const lo = cuts[i]!;
    const hi = cuts[i + 1]!;
    let v = 0;
    for (let j = 0; j < PIECES; j++) {
      const x0 = lo + ((hi - lo) * j) / PIECES;
      const x1 = j === PIECES - 1 ? hi : lo + ((hi - lo) * (j + 1)) / PIECES;
      v += simpson(f, x0, x1, 1e-11 * Math.max(1, hi - lo), run);
    }
    if (v >= 0) positive += v;
    else negative += v;
  }
  if (!Number.isFinite(positive + negative)) return failed("the result is not a finite number");
  if (run.unconverged > 0) return failed("the integral does not settle (a pole or a very steep part?)");
  const clip = (v: number) => (Math.abs(v) < 1e-10 ? 0 : v);
  positive = clip(positive);
  negative = clip(negative);
  return { value: clip(positive + negative), positive, negative, problem: null, notes: [] };
}

function commonAreas(curves: Curve[], lo: number, hi: number): Area[] {
  let parts: Area[] = [{ min: lo, max: hi }];
  for (const c of curves) {
    parts = parts.flatMap((p) => intersectAreas(c.areas, p.min, p.max));
  }
  return parts.filter((p) => p.max > p.min);
}

function integrateOver(f: Fn, parts: Area[], lo: number, hi: number, what: string): IntegralResult {
  if (hi < lo) return integrate(f, lo, hi);
  if (!parts.length) return failed(`${what} has no defined part between x = ${fmt(lo)} and x = ${fmt(hi)}`);
  let positive = 0;
  let negative = 0;
  for (const p of parts) {
    const r = integrate(f, p.min, p.max);
    if (r.value === null) return r;
    positive += r.positive;
    negative += r.negative;
  }
  const notes: string[] = [];
  const covered = parts.reduce((s, p) => s + (p.max - p.min), 0);
  if (covered < hi - lo - 1e-12) notes.push("parts outside the x areas are not counted");
  return { value: positive + negative, positive, negative, problem: null, notes };
}

/** Integral of a curve between lo and hi, only over its x areas. */
export function integralOfCurve(c: Curve, lo: number, hi: number): IntegralResult {
  const f: Fn = (x) => c.valueAt(x);
  if (hi < lo) return integrate(f, lo, hi);
  return integrateOver(f, commonAreas([c], lo, hi), lo, hi, c.name);
}

/** Integral of a − b between lo and hi, only where both curves are defined. */
export function integralBetween(a: Curve, b: Curve, lo: number, hi: number): IntegralResult {
  const f: Fn = (x) => a.valueAt(x) - b.valueAt(x);
  if (hi < lo) return integrate(f, lo, hi);
  return integrateOver(f, commonAreas([a, b], lo, hi), lo, hi, `${a.name} and ${b.name} together`);
}

/** One line for the panel and the console, e.g. "area 2.6667 (above 2.6667, below 0)". */
export function describeIntegral(r: IntegralResult, between = false): string {
  if (r.value === null) return `no value: ${r.problem}`;
  const total = r.positive - r.negative;
  const text = between
    ? `integral ${fmt(r.value)}, area between ${fmt(total)} (a above b ${fmt(r.positive)}, below ${fmt(-r.negative)})`
    : `integral ${fmt(r.value)}, area ${fmt(total)} (above ${fmt(r.positive)}, below ${fmt(-r.negative)})`;
  return r.notes.length ? `${text}; ${r.notes.join("; ")}` : text;
}
