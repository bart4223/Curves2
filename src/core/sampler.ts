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

export function sampleCurve(curve: Curve, view: View, opts: SampleOptions = {}): Segment[] {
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
