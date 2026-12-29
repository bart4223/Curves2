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

export function factor(name: string, def: number, description = ""): ParamDef {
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

export interface PolarInput {
  id: string;
  name: string;
  description: string;
  /** Formula template for r, e.g. "r={a}(1+cos θ)". */
  formula: string;
  factors: ParamDef[];
  /** Range of θ (the parameter t), default 0 to 2π. */
  range?: Area;
  /** The radius r(θ); values holds t (= θ) and the factors. */
  r(v: ParamValues): number;
}

/** A polar curve r(θ), converted to the same form as every parametric curve: (r cos θ, r sin θ). */
export function polarDefinition(i: PolarInput): CurveDefinition {
  return parametricDefinition({
    id: i.id,
    name: i.name,
    description: i.description,
    formula: i.formula,
    factors: i.factors,
    range: i.range,
    point: (v) => {
      const r = i.r(v);
      return { x: r * Math.cos(v.t), y: r * Math.sin(v.t) };
    },
  });
}

const PI = Math.PI;

export const circle = parametricDefinition({
  id: "circle",
  name: "Circle",
  description: "Circle like x=c+r cos t, y=d+r sin t with the radius r and the center (c, d)",
  formula: "x={c}+{r}cos(t); y={d}+{r}sin(t)",
  factors: [factor("r", 4, "radius"), factor("c", 0, "center x"), factor("d", 0, "center y")],
  point: (v) => ({ x: v.c + v.r * Math.cos(v.t), y: v.d + v.r * Math.sin(v.t) }),
});

export const ellipse = parametricDefinition({
  id: "ellipse",
  name: "Ellipse",
  description: "Ellipse like x=c+a cos t, y=d+b sin t with the half axes a and b and the center (c, d)",
  formula: "x={c}+{a}cos(t); y={d}+{b}sin(t)",
  factors: [factor("a", 6, "half axis in x"), factor("b", 3, "half axis in y"), factor("c", 0, "center x"), factor("d", 0, "center y")],
  point: (v) => ({ x: v.c + v.a * Math.cos(v.t), y: v.d + v.b * Math.sin(v.t) }),
});

export const lissajous = parametricDefinition({
  id: "lissajous",
  name: "Lissajous Figure",
  description: "Lissajous figure x=A sin(a t+p), y=B sin(b t): the amplitudes A and B, the frequencies a and b, the phase p; closed for whole frequencies",
  formula: "x={A}sin({a}t+{p}); y={B}sin({b}t)",
  factors: [factor("A", 5, "amplitude in x"), factor("B", 5, "amplitude in y"), factor("a", 3, "frequency in x"), factor("b", 2, "frequency in y"), factor("p", PI / 2, "phase of x")],
  point: (v) => ({ x: v.A * Math.sin(v.a * v.t + v.p), y: v.B * Math.sin(v.b * v.t) }),
});

export const spiral = polarDefinition({
  id: "spiral",
  name: "Archimedean Spiral",
  description: "Archimedean spiral r=a+b θ: starts at radius a and grows by b per radian (three turns at first)",
  formula: "r={a}+{b}θ",
  factors: [factor("a", 0, "start radius"), factor("b", 0.5, "growth per radian")],
  range: { min: 0, max: 6 * PI },
  r: (v) => v.a + v.b * v.t,
});

export const cardioid = polarDefinition({
  id: "cardioid",
  name: "Cardioid",
  description: "Cardioid (heart curve) r=a(1+cos θ) with the size a",
  formula: "r={a}(1+cos θ)",
  factors: [factor("a", 3, "size")],
  r: (v) => v.a * (1 + Math.cos(v.t)),
});

export const rose = polarDefinition({
  id: "rose",
  name: "Rose",
  description: "Rose r=a cos(k θ): k petals for odd k, 2k petals for even k",
  formula: "r={a}cos({k}θ)",
  factors: [factor("a", 5, "size"), factor("k", 3, "petal number")],
  r: (v) => v.a * Math.cos(v.k * v.t),
});

/** Registry of the built-in definitions. Own formulas are not listed, they are made from their text. */
export const definitions: CurveDefinition[] = [poly1, poly2, poly3, sine, cosine, exponential, logarithm, inverse, absolute, circle, ellipse, lissajous, spiral, cardioid, rose];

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
