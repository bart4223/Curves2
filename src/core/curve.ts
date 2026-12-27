// A curve = a definition with factor values, name, colour and line size (old: CustomCurve / Curve2D).
import type { CurveDefinition } from "./definition.ts";
import { defaultValues, factorsOf, renderFormula } from "./definition.ts";
import type { Area, ParamValues } from "./params.ts";
import { clamp, normalizeAreas } from "./params.ts";

export class Curve {
  readonly id: string;
  definition: CurveDefinition;
  name: string;
  color: string;
  lineSize: number;
  /** Definition areas for x of this curve (start as a copy of the definition's). */
  areas: Area[];
  private values: ParamValues;

  constructor(id: string, name: string, definition: CurveDefinition, color = "blue", lineSize = 1) {
    this.id = id;
    this.name = name;
    this.definition = definition;
    this.color = color;
    this.lineSize = lineSize;
    this.areas = normalizeAreas(definition.areas);
    this.values = defaultValues(definition);
  }

  /** Copy of the factor values. */
  get params(): ParamValues {
    return { ...this.values };
  }

  getParam(name: string): number {
    const v = this.values[name];
    if (v === undefined) throw new Error(`Curve ${this.name}: unknown factor "${name}"`);
    return v;
  }

  /** Sets a factor, clamped to its range. Returns the stored value. */
  setParam(name: string, value: number): number {
    const def = factorsOf(this.definition).find((p) => p.name === name);
    if (!def) throw new Error(`Curve ${this.name}: unknown factor "${name}"`);
    if (!Number.isFinite(value)) throw new Error(`Curve ${this.name}: factor "${name}" needs a finite number`);
    const v = clamp(value, def.min ?? -Infinity, def.max ?? Infinity);
    this.values[name] = v;
    return v;
  }

  /** Another definition (own formulas): factors with the same name keep their value, new ones start at their default. */
  setDefinition(definition: CurveDefinition): void {
    const old = this.values;
    this.definition = definition;
    this.values = defaultValues(definition);
    for (const p of factorsOf(definition)) {
      const v = old[p.name];
      if (v !== undefined) this.values[p.name] = clamp(v, p.min ?? -Infinity, p.max ?? Infinity);
    }
  }

  get formula(): string {
    return renderFormula(this.definition, this.values);
  }

  get description(): string {
    return this.definition.description;
  }

  /** True for curves given by (x(t), y(t)) or r(θ): the definition areas are then ranges of t. */
  get parametric(): boolean {
    return this.definition.parametric !== undefined;
  }

  /** The point for one value of t (parametric curves only). Outside the areas of t the point is (NaN, NaN). */
  pointAt(t: number): { x: number; y: number } {
    const spec = this.definition.parametric;
    if (!spec) return { x: NaN, y: NaN };
    if (!this.areas.some((a) => t >= a.min && t <= a.max)) return { x: NaN, y: NaN };
    return spec.point({ ...this.values, t });
  }

  /** y for one x. Parametric curves have no y(x): NaN. Outside the definition areas the result is NaN. */
  valueAt(x: number): number {
    if (this.parametric) return NaN;
    if (!this.areas.some((a) => x >= a.min && x <= a.max)) return NaN;
    return this.definition.evaluate({ ...this.values, x });
  }
}
