// Turns a curve into polylines for the current view: one sample per pixel column (old: fixed step).
import type { Curve } from "./curve.ts";
import { intersectAreas } from "./params.ts";
import type { Point, View } from "./view.ts";

/** A run of connected points in unit coordinates. NaN, Infinity and gaps end a run. */
export type Segment = Point[];

export interface SampleOptions {
  samplesPerPixel?: number;
  /** Points further than this many pixels from the center (in y) end a run. */
  limitPx?: number;
  /** Hard cap on samples per area. */
  maxSamples?: number;
}

/** Pixel limits for the refinement of parametric curves. */
const MAX_STEP_PX = 4; // longer pieces are split
const MAX_BEND_PX = 0.35; // pieces whose middle is further from the chord are split
const MAX_DEPTH = 18;

/**
 * Parametric and polar curves: starts with a coarse grid in t and splits every piece that is longer than a few
 * pixels or bends away from its chord, so corners and fast parts stay smooth and slow parts stay cheap.
 * Pieces far outside the view are not refined.
 */
function sampleParametric(curve: Curve, view: View, opts: SampleOptions): Segment[] {
  const limit = (opts.limitPx ?? 1e6) / view.pxPerUnit;
  const maxPoints = opts.maxSamples ?? 20000;
  const seg: Segment[] = [];
  const w = view.xMax - view.xMin;
  const hgt = view.yMax - view.yMin;
  const near = (p: Point) => p.x > view.xMin - w && p.x < view.xMax + w && p.y > view.yMin - hgt && p.y < view.yMax + hgt;
  const ok = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x - view.cx) <= limit && Math.abs(p.y - view.cy) <= limit;
  const poles = curve.definition.poles === true;
  const px = view.pxPerUnit;
  let count = 0;
  for (const area of curve.areas) {
    if (!(area.max > area.min) || !Number.isFinite(area.min) || !Number.isFinite(area.max)) {
      // a single point or an unbounded range of t cannot be drawn
      continue;
    }
    const pts: Array<{ t: number; p: Point }> = [];
    const at = (t: number) => ({ t, p: curve.pointAt(t) });
    const refine = (a: { t: number; p: Point }, b: { t: number; p: Point }, depth: number): void => {
      if (depth < MAX_DEPTH && count < maxPoints && ok(a.p) && ok(b.p) && (near(a.p) || near(b.p))) {
        const dist = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y) * px;
        const m = at((a.t + b.t) / 2);
        let split = dist > MAX_STEP_PX;
        if (!split && ok(m.p)) {
          // distance of the middle point from the chord, in pixels
          const dx = b.p.x - a.p.x;
          const dy = b.p.y - a.p.y;
          const len = Math.hypot(dx, dy);
          const off = len === 0 ? Math.hypot(m.p.x - a.p.x, m.p.y - a.p.y) : Math.abs(dx * (m.p.y - a.p.y) - dy * (m.p.x - a.p.x)) / len;
          split = off * px > MAX_BEND_PX;
        } else if (!ok(m.p)) {
          split = true; // a gap or a pole in between: look closer
        }
        if (split) {
          refine(a, m, depth + 1);
          refine(m, b, depth + 1);
          return;
        }
      }
      pts.push(b);
      count++;
    };
    const n0 = 64;
    let prev = at(area.min);
    pts.push(prev);
    for (let i = 1; i <= n0; i++) {
      const next = at(i === n0 ? area.max : area.min + ((area.max - area.min) * i) / n0);
      refine(prev, next, 0);
      prev = next;
    }
    let run: Segment = [];
    let last: Point | null = null;
    for (const { p } of pts) {
      if (ok(p)) {
        // a jump through a pole: end the run, no line across it
        if (poles && last && Math.hypot(p.x - last.x, p.y - last.y) > 1.5 * Math.max(w, hgt)) {
          seg.push(run);
          run = [];
        }
        run.push({ x: p.x, y: p.y });
        last = p;
      } else if (run.length) {
        seg.push(run);
        run = [];
        last = null;
      }
    }
    if (run.length) seg.push(run);
  }
  return seg;
}

export function sampleCurve(curve: Curve, view: View, opts: SampleOptions = {}): Segment[] {
  if (curve.parametric) return sampleParametric(curve, view, opts);
  const perPx = opts.samplesPerPixel ?? 1;
  const limitPx = opts.limitPx ?? 1e6;
  const maxSamples = opts.maxSamples ?? 20000;
  const margin = 1 / view.pxPerUnit; // one pixel beyond each side
  const areas = intersectAreas(curve.areas, view.xMin - margin, view.xMax + margin);
  const limit = limitPx / view.pxPerUnit;
  const segments: Segment[] = [];
  const poles = curve.definition.poles === true;
  for (const area of areas) {
    const n = Math.max(1, Math.min(maxSamples, Math.ceil((area.max - area.min) * view.pxPerUnit * perPx)));
    const step = (area.max - area.min) / n;
    let run: Segment = [];
    for (let i = 0; i <= n; i++) {
      const x = i === n ? area.max : area.min + i * step;
      const y = curve.valueAt(x);
      if (Number.isFinite(y) && Math.abs(y - view.cy) <= limit) {
        // a jump through a pole (1/x, tan): end the run so no line is drawn across it
        const prev = run[run.length - 1];
        if (poles && prev && Math.abs(y - prev.y) > 1.5 * (view.yMax - view.yMin)) {
          segments.push(run);
          run = [];
        }
        run.push({ x, y });
      } else if (run.length) {
        segments.push(run);
        run = [];
      }
    }
    if (run.length) segments.push(run);
  }
  return segments;
}
