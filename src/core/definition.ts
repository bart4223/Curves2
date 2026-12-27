// Curve definitions (old: CustomCurveDefinition + CustomCurveSolutionProcedure "Value").
// A definition knows its formula template, its parameters and how to compute y.
import { compileFormula, FORMULA_PREFIX, isFormulaId } from "./formula.ts";
import type { Area, ParamDef, ParamValues } from "./params.ts";
import { T_MAX, T_MIN } from "./params.ts";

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
  /** True when the curve can jump through a pole (1/x, tan): no line is drawn across the jump. */
  poles?: boolean;
  /** Computes y; values holds x and all factors. May return NaN or Infinity. Parametric curves have no y(x): NaN. */
  evaluate(v: ParamValues): number;
  /** Only for parametric and polar curves: the point (x(t), y(t)); the definition areas are then ranges of t. */
  parametric?: ParametricSpec;
}

/** x(t) and y(t) of a curve given by a parameter. values holds t and all factors. May return NaN or Infinity. */
export interface ParametricSpec {
  point(v: ParamValues): { x: number; y: number };
}

const UNBOUNDED: Area[] = [{ min: -Infinity, max: Infinity }];

function factor(name: string, def: number, description = ""): ParamDef {
  return { name, kind: "factor", description, min: -10, max: 10, default: def };
}

const X: ParamDef = { name: "x", kind: "x", description: "independent variable" };
/** The parameter of parametric curves; its range is the definition area, 0 to 2π at first. */
export const T: ParamDef = { name: "t", kind: "t", description: "curve parameter", min: T_MIN, max: T_MAX };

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

export const sine: CurveDefinition = {
  id: "sin",
  name: "Sine Function",
  description: "Sine function like y=a sin(bx+c)+d: amplitude a, frequency b, shift c, offset d",
  formula: "y={a}sin({b}x+{c})+{d}",
  params: [X, Y, factor("a", 1), factor("b", 1), factor("c", 0), factor("d", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * Math.sin(v.b * v.x + v.c) + v.d,
};

export const cosine: CurveDefinition = {
  id: "cos",
  name: "Cosine Function",
  description: "Cosine function like y=a cos(bx+c)+d: amplitude a, frequency b, shift c, offset d",
  formula: "y={a}cos({b}x+{c})+{d}",
  params: [X, Y, factor("a", 1), factor("b", 1), factor("c", 0), factor("d", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * Math.cos(v.b * v.x + v.c) + v.d,
};

export const exponential: CurveDefinition = {
  id: "exp",
  name: "Exponential Function",
  description: "Exponential function like y=a e^(bx)+c",
  formula: "y={a}e^({b}x)+{c}",
  params: [X, Y, factor("a", 1), factor("b", 1), factor("c", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * Math.exp(v.b * v.x) + v.c,
};

export const logarithm: CurveDefinition = {
  id: "ln",
  name: "Logarithm Function",
  description: "Natural logarithm like y=a ln(x+b)+c, only defined for x+b>0",
  formula: "y={a}ln(x+{b})+{c}",
  params: [X, Y, factor("a", 1), factor("b", 0), factor("c", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * Math.log(v.x + v.b) + v.c,
};

export const inverse: CurveDefinition = {
  id: "inv",
  name: "Reciprocal Function",
  description: "Reciprocal function like y=a/(x+b)+c with a pole at x=-b",
  formula: "y={a}/(x+{b})+{c}",
  params: [X, Y, factor("a", 1), factor("b", 0), factor("c", 0)],
  areas: UNBOUNDED,
  poles: true,
  evaluate: (v) => v.a / (v.x + v.b) + v.c,
};

export const absolute: CurveDefinition = {
  id: "abs",
  name: "Absolute Value Function",
  description: "Absolute value function like y=a|x+b|+c",
  formula: "y={a}|x+{b}|+{c}",
  params: [X, Y, factor("a", 1), factor("b", 0), factor("c", 0)],
  areas: UNBOUNDED,
  evaluate: (v) => v.a * Math.abs(v.x + v.b) + v.c,
};

export interface ParametricInput {
  id: string;
  name: string;
  description: string;
  formula: string;
  /** Only the factors; the parameter t is added. */
  factors: ParamDef[];
  /** Range of t, default 0 to 2π. */
  range?: Area;
  poles?: boolean;
  point(v: ParamValues): { x: number; y: number };
}

/** A curve (x(t), y(t)). Polar curves r(θ) are made with it as (r cos θ, r sin θ). */
export function parametricDefinition(i: ParametricInput): CurveDefinition {
  return {
    id: i.id,
    name: i.name,
    description: i.description,
    formula: i.formula,
    params: [T, ...i.factors],
    areas: [i.range ?? { min: T_MIN, max: T_MAX }],
    poles: i.poles,
    evaluate: () => NaN,
    parametric: { point: i.point },
  };
}

/** Registry of the built-in definitions. Own formulas are not listed, they are made from their text. */
export const definitions: CurveDefinition[] = [poly1, poly2, poly3, sine, cosine, exponential, logarithm, inverse, absolute];

/** A built-in family by id, or an own formula ("formula:a*sin(x)"). Undefined when unknown or the formula is wrong. */
export function getDefinition(id: string): CurveDefinition | undefined {
  if (isFormulaId(id)) return compileFormula(id.slice(FORMULA_PREFIX.length)).definition;
  return definitions.find((d) => d.id === id);
}

/** Like getDefinition, with the reason when a formula is wrong. */
export function resolveDefinition(id: string): { definition?: CurveDefinition; error?: string } {
  if (isFormulaId(id)) {
    const r = compileFormula(id.slice(FORMULA_PREFIX.length));
    return r.definition ? { definition: r.definition } : { error: `${r.error?.message} (position ${(r.error?.pos ?? 0) + 1})` };
  }
  const d = definitions.find((x) => x.id === id);
  return d ? { definition: d } : {};
}

export function isParametric(def: CurveDefinition): boolean {
  return def.parametric !== undefined;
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
