// Grid and axis maths for the graph window (no drawing here, so it can be tested).
// Old: a fixed grid distance of 10 px and a tick every grid line, long and short alternating.

/** Smallest 1, 2 or 5 times a power of ten whose distance on screen is at least minPx. */
export function niceStep(pxPerUnit: number, minPx = 25): number {
  const raw = minPx / pxPerUnit;
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  const f = raw / base;
  const pick = f <= 1 + 1e-9 ? 1 : f <= 2 + 1e-9 ? 2 : f <= 5 + 1e-9 ? 5 : 10;
  return Number((pick * base).toPrecision(12));
}

export interface Tick {
  /** Index: value = n * step. */
  n: number;
  value: number;
  /** Long tick (every second one, like the old display). */
  long: boolean;
  /** Draw a number next to it. */
  labeled: boolean;
}

export interface AxisTicks {
  step: number;
  ticks: Tick[];
}

/** Ticks of one axis for the visible range [lo, hi]. */
export function axisTicks(lo: number, hi: number, pxPerUnit: number, minPx = 25): AxisTicks {
  const step = niceStep(pxPerUnit, minPx);
  const first = Math.ceil(lo / step - 1e-9);
  const last = Math.floor(hi / step + 1e-9);
  const stepPx = step * pxPerUnit;
  const ticks: Tick[] = [];
  if (!(last >= first) || last - first > 5000) return { step, ticks };
  for (let n = first; n <= last; n++) {
    const long = n % 2 === 0;
    ticks.push({ n, value: Number((n * step).toPrecision(12)), long, labeled: stepPx >= 50 || long });
  }
  return { step, ticks };
}

/** Text of a tick value: as many decimals as the step needs, never "-0". */
export function formatTick(value: number, step: number): string {
  const decimals = Math.min(10, Math.max(0, -Math.floor(Math.log10(step) + 1e-9)));
  const s = value.toFixed(decimals);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Decimals for the mouse position so that one pixel is still visible (old: whole numbers). */
export function positionDecimals(pxPerUnit: number): number {
  return Math.max(0, Math.min(8, Math.ceil(Math.log10(pxPerUnit) - 1e-9)));
}
