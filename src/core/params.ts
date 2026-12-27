// Parameters and definition areas of a curve definition.
// Old: CurveParameterDefinition (Kind Factor/X/Y) and CurveParameterDefinitionArea.

export type ParamKind = "x" | "y" | "factor" | "t";

/** Default range of the parameter t of parametric and polar curves: one full turn. */
export const T_MIN = 0;
export const T_MAX = 2 * Math.PI;

export interface ParamDef {
  name: string;
  kind: ParamKind;
  description: string;
  /** Only for factors: allowed range and default value. */
  min?: number;
  max?: number;
  default?: number;
}

/** A closed interval of x. Infinity means unbounded. */
export interface Area {
  min: number;
  max: number;
}

export type ParamValues = Record<string, number>;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Sorts, drops invalid and merges overlapping areas. */
export function normalizeAreas(areas: Area[]): Area[] {
  const ok = areas
    .filter((a) => !Number.isNaN(a.min) && !Number.isNaN(a.max) && a.min <= a.max)
    .map((a) => ({ min: a.min, max: a.max }))
    .sort((p, q) => p.min - q.min);
  const out: Area[] = [];
  for (const a of ok) {
    const last = out[out.length - 1];
    if (last && a.min <= last.max) last.max = Math.max(last.max, a.max);
    else out.push(a);
  }
  return out;
}

/** Smallest min over all areas (old getMin started at 0 and never returned negative areas). */
export function areasMin(areas: Area[]): number {
  return areas.length ? Math.min(...areas.map((a) => a.min)) : NaN;
}

export function areasMax(areas: Area[]): number {
  return areas.length ? Math.max(...areas.map((a) => a.max)) : NaN;
}

/** Cuts the areas to [lo, hi]. */
export function intersectAreas(areas: Area[], lo: number, hi: number): Area[] {
  const out: Area[] = [];
  for (const a of areas) {
    const min = Math.max(a.min, lo);
    const max = Math.min(a.max, hi);
    if (min <= max) out.push({ min, max });
  }
  return out;
}
