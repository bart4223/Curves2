// Ready-made curve sets for the Samples list. They are plain data, checked by the tests.
import type { AreaData, CurveData, CurveSetData } from "./files.ts";
import { curveSetFromManager, FORMAT, VERSION } from "./files.ts";
import { poly1, poly2 } from "./definition.ts";
import { CurveManager } from "./manager.ts";
import type { WorkspaceData } from "./workspacefile.ts";
import { WORKSPACE_FORMAT, WORKSPACE_VERSION } from "./workspacefile.ts";

export interface Sample {
  id: string;
  name: string;
  description: string;
  set: CurveSetData;
}

const ALL: AreaData[] = [{ min: null, max: null }];

function c(definition: string, name: string, color: string, params: Record<string, number>, lineSize = 2, areas: AreaData[] = ALL): CurveData {
  return { definition, name, color, lineSize, params, areas };
}

function set(curves: CurveData[], current?: string, ppu = 40): CurveSetData {
  const s: CurveSetData = { format: FORMAT, version: VERSION, view: { cx: 0, cy: 0, pxPerUnit: ppu }, curves };
  if (current) s.current = current;
  return s;
}

export function emptySet(): CurveSetData {
  return { format: FORMAT, version: VERSION, view: { cx: 0, cy: 0, pxPerUnit: 40 }, curves: [] };
}

export const samples: Sample[] = [
  {
    id: "lines",
    name: "01 Lines",
    description: "Three first degree polynomials: slope a and offset b.",
    set: set([
      c("poly1", "Rising", "blue", { a: 1, b: 0 }),
      c("poly1", "Falling", "red", { a: -0.5, b: 2 }),
      c("poly1", "Steep", "green", { a: 3, b: -4 }),
    ], "Rising"),
  },
  {
    id: "parabolas",
    name: "02 Parabolas",
    description: "y = a x^2 with different a: wider, narrower, opening downwards.",
    set: set([
      c("poly2", "a=1", "blue", { a: 1, b: 0, c: 0 }),
      c("poly2", "a=0.25", "orange", { a: 0.25, b: 0, c: 0 }),
      c("poly2", "a=-0.5", "red", { a: -0.5, b: 0, c: 0 }),
      c("poly2", "shifted", "purple", { a: 0.5, b: -2, c: 1 }),
    ], "a=1"),
  },
  {
    id: "roots",
    name: "03 Roots",
    description: "A parabola with roots at -3 and 1, a cubic with roots at -2, 0 and 2, and the x axis as a line.",
    set: set([
      c("poly2", "Roots -3 and 1", "red", { a: 1, b: 2, c: -3 }),
      c("poly3", "Roots -2, 0, 2", "green", { a: 1, b: 0, c: -4, d: 0 }),
      c("poly1", "x axis", "gray", { a: 0, b: 0 }, 1),
    ], "Roots -3 and 1"),
  },
  {
    id: "cubics",
    name: "04 Cubics",
    description: "Third degree polynomials: S shape, two turning points and a flat spot.",
    set: set([
      c("poly3", "S shape", "blue", { a: 0.25, b: 0, c: 0, d: 0 }),
      c("poly3", "Two turns", "teal", { a: 0.3, b: 0, c: -3, d: 1 }),
      c("poly3", "Flat spot", "pink", { a: -0.2, b: 0, c: 0, d: 2 }),
    ], "S shape"),
  },
  {
    id: "gaps",
    name: "05 Definition areas",
    description: "Curves that are defined only on parts of x: one interval, and two intervals with a gap.",
    set: set([
      c("poly2", "On -3..3", "orange", { a: -0.5, b: 0, c: 4 }, 3, [{ min: -3, max: 3 }]),
      c("poly1", "Two pieces", "purple", { a: 1, b: -1 }, 3, [{ min: -8, max: -2 }, { min: 2, max: 8 }]),
      c("poly3", "Right half", "teal", { a: 0.1, b: 0, c: -1, d: 0 }, 2, [{ min: 0, max: null }]),
    ], "On -3..3"),
  },
  {
    id: "oldscale",
    name: "06 Old scale 1",
    description: "The old default zoom (Scale 1, one pixel per unit) with flat curves over a wide range.",
    set: set([
      c("poly2", "Wide parabola", "blue", { a: 0.004, b: 0, c: -10 }),
      c("poly3", "Wide cubic", "red", { a: 0.00001, b: 0, c: -0.5, d: 0 }),
      c("poly1", "Slope", "green", { a: 0.5, b: 10 }),
    ], "Wide parabola", 1),
  },
  {
    id: "waves",
    name: "07 Waves",
    description: "Sine and cosine: amplitude a, frequency b, shift c, offset d.",
    set: set([
      c("sin", "Sine", "blue", { a: 2, b: 1, c: 0, d: 0 }),
      c("cos", "Cosine", "red", { a: 1, b: 2, c: 0, d: 0 }),
      c("sin", "Slow and shifted", "green", { a: 3, b: 0.5, c: 1, d: -1 }),
    ], "Sine", 30),
  },
  {
    id: "growth",
    name: "08 Growth and poles",
    description: "Exponential, logarithm, reciprocal (with a pole at x=-b) and absolute value.",
    set: set([
      c("exp", "Growth", "orange", { a: 0.5, b: 0.5, c: 0 }),
      c("ln", "Logarithm", "purple", { a: 2, b: 0, c: 0 }),
      c("inv", "Reciprocal", "teal", { a: 2, b: -1, c: 0 }),
      c("abs", "Absolute", "gray", { a: 1, b: 0, c: -3 }),
    ], "Growth"),
  },
  {
    id: "formulas",
    name: "09 Own formulas",
    description: "Curves made from a typed formula. Letters other than x and e become factors with sliders.",
    set: set([
      c("formula:a*sin(b*x)/x", "Sinc like", "blue", { a: 4, b: 2 }),
      c("formula:a*exp(-x^2/b)", "Bell", "red", { a: 3, b: 4 }),
      c("formula:tan(x)", "Tangent", "green", {}),
    ], "Bell"),
  },
];

export function getSample(id: string): Sample | undefined {
  return samples.find((s) => s.id === id);
}

/** The curves a fresh start and Reset all begin with: one window, a parabola and a line. */
export function startWorkspace(): WorkspaceData {
  const m = new CurveManager();
  m.addCurve(poly2, "Parabola");
  m.addCurve(poly1, "Line", { a: 0.5, b: 1 });
  return { format: WORKSPACE_FORMAT, version: WORKSPACE_VERSION, windows: [{ name: "Window1", set: curveSetFromManager(m) }] };
}
