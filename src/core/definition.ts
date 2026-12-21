// Curve definitions (old: CustomCurveDefinition + CustomCurveSolutionProcedure "Value").
// A definition knows its formula template, its parameters and how to compute y.
import type { Area, ParamDef, ParamValues } from "./params.ts";

export interface CurveDefinition {
  /** Stable id used in files and the console, e.g. "poly1". */
  id: string;
  name: string;
  description: string;
  /** Formula template with {name} slots for factors, e.g. "y={a}x+{b}". */
  formula: string;
  params: ParamDef[];
  /** Default definition areas for x. */
  areas: Area[];
  /** Computes y; values holds x and all factors. May return NaN or Infinity. */
  evaluate(v: ParamValues): number;
}

const UNBOUNDED: Area[] = [{ min: -Infinity, max: Infinity }];

function factor(name: string, def: number, description = ""): ParamDef {
  return { name, kind: "factor", description, min: -10, max: 10, default: def };
}

const X: ParamDef = { name: "x", kind: "x", description: "independent variable" };
const Y: ParamDef = { name: "y", kind: "y", description: "function value" };

export const poly1: CurveDefinition = {
  id: "poly1",
  name: "First Degree Polynomial Function",
  description: "First degree polynomial function like y=ax+b",
  formula: "y={a}x+{b}",
  params: [X, Y, factor("a", 1), factor("b", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * v.x + v.b,
};

export const poly2: CurveDefinition = {
  id: "poly2",
  name: "Second Degree Polynomial Function",
  description: "Second degree polynomial function like y=ax^2+bx+c",
  formula: "y={a}x^2+{b}x+{c}",
  params: [X, Y, factor("a", 1), factor("b", 0), factor("c", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * v.x * v.x + v.b * v.x + v.c,
};

export const poly3: CurveDefinition = {
  id: "poly3",
  name: "Third Degree Polynomial Function",
  description: "Third degree polynomial function like y=ax^3+bx^2+cx+d",
  formula: "y={a}x^3+{b}x^2+{c}x+{d}",
  params: [X, Y, factor("a", 1), factor("b", 0), factor("c", 0), factor("d", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * v.x * v.x * v.x + v.b * v.x * v.x + v.c * v.x + v.d,
};

/** Registry of the built-in definitions (more in Phase 5). */
export const definitions: CurveDefinition[] = [poly1, poly2, poly3];

export function getDefinition(id: string): CurveDefinition | undefined {
  return definitions.find((d) => d.id === id);
}

export function factorsOf(def: CurveDefinition): ParamDef[] {
  return def.params.filter((p) => p.kind === "factor");
}

export function defaultValues(def: CurveDefinition): ParamValues {
  const out: ParamValues = {};
  for (const p of factorsOf(def)) out[p.name] = p.default ?? 0;
  return out;
}

/** Fills the {name} slots with the factor values (two decimals, like the old getFormula). */
export function renderFormula(def: CurveDefinition, values: ParamValues): string {
  return def.formula.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = values[name];
    return v === undefined ? m : v.toFixed(2);
  });
}
