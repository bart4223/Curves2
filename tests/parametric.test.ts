import test from "node:test";
import assert from "node:assert/strict";
import { Curve, View, sampleCurve, parametricDefinition, factorsOf, defaultValues, T, T_MAX } from "../src/core/index.ts";
import type { ParamDef } from "../src/core/index.ts";

const factor = (name: string, def: number): ParamDef => ({ name, kind: "factor", description: "", min: -10, max: 10, default: def });

const circle = parametricDefinition({
  id: "circle",
  name: "Circle",
  description: "circle",
  formula: "x={r}cos(t); y={r}sin(t)",
  factors: [factor("r", 5)],
  point: (v) => ({ x: v.r * Math.cos(v.t), y: v.r * Math.sin(v.t) }),
});

const astroid = parametricDefinition({
  id: "astroid",
  name: "Astroid",
  description: "four cusps",
  formula: "x={r}cos(t)^3; y={r}sin(t)^3",
  factors: [factor("r", 5)],
  point: (v) => ({ x: v.r * Math.cos(v.t) ** 3, y: v.r * Math.sin(v.t) ** 3 }),
});

const px = (a: { x: number; y: number }, b: { x: number; y: number }, view: View) => Math.hypot(b.x - a.x, b.y - a.y) * view.pxPerUnit;

test("the parameter t is a new kind of parameter with a default range", () => {
  assert.equal(T.kind, "t");
  assert.equal(T.min, 0);
  assert.equal(T.max, T_MAX);
  assert.equal(circle.params[0], T);
  assert.deepEqual(factorsOf(circle).map((p) => p.name), ["r"]);
  assert.deepEqual(defaultValues(circle), { r: 5 });
  assert.deepEqual(circle.areas, [{ min: 0, max: 2 * Math.PI }]);
  assert.ok(Number.isNaN(circle.evaluate({ x: 1, r: 5 })));
});

test("a parametric curve gives points for t, no y for x", () => {
  const c = new Curve("c1", "C", circle);
  assert.equal(c.parametric, true);
  assert.deepEqual(c.areas, [{ min: 0, max: 2 * Math.PI }]);
  const p = c.pointAt(Math.PI / 2);
  assert.ok(Math.abs(p.x) < 1e-12 && Math.abs(p.y - 5) < 1e-12);
  assert.ok(Number.isNaN(c.pointAt(-0.1).x) && Number.isNaN(c.pointAt(7).y));
  assert.ok(Number.isNaN(c.valueAt(1)));
  c.setParam("r", 2);
  assert.ok(Math.abs(c.pointAt(0).x - 2) < 1e-12);
  assert.equal(c.formula, "x=2.00cos(t); y=2.00sin(t)");
  assert.equal(new Curve("c2", "L", { ...circle, parametric: undefined, evaluate: () => 1 }).pointAt(0).x, NaN);
});

test("a circle is one smooth closed run: on the circle, short pieces, little bend", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "C", circle);
  const segs = sampleCurve(c, view);
  assert.equal(segs.length, 1);
  const s = segs[0]!;
  for (const p of s) assert.ok(Math.abs(Math.hypot(p.x, p.y) - 5) < 1e-9);
  assert.ok(Math.hypot(s[0]!.x - s[s.length - 1]!.x, s[0]!.y - s[s.length - 1]!.y) < 1e-9, "closed");
  for (let i = 1; i < s.length; i++) assert.ok(px(s[i - 1]!, s[i]!, view) <= 4.0001, `piece ${i} is ${px(s[i - 1]!, s[i]!, view)} px`);
  // the circle has a circumference of about 1257 px: at least that / 4 pieces, but not wasteful
  assert.ok(s.length > 300 && s.length < 1500, `points ${s.length}`);
  // the middle of every piece lies within a third of a pixel of the chord
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!;
    const b = s[i]!;
    const tm = (Math.atan2(a.y, a.x) + Math.atan2(b.y, b.x)) / 2;
    if (Math.abs(Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x)) > 1) continue; // across the branch cut
    const m = { x: 5 * Math.cos(tm), y: 5 * Math.sin(tm) };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const off = Math.abs(dx * (m.y - a.y) - dy * (m.x - a.x)) / Math.hypot(dx, dy);
    assert.ok(off * view.pxPerUnit < 0.4, `bend ${off * view.pxPerUnit}`);
  }
});

test("the points follow the zoom: more pixels, more points", () => {
  const c = new Curve("c1", "C", circle);
  const small = sampleCurve(c, new View(800, 800, 10))[0]!.length;
  const big = sampleCurve(c, new View(800, 800, 80))[0]!.length;
  assert.ok(big > small * 2, `${small} -> ${big}`);
});

test("corners and cusps stay sharp: the astroid is dense near its four cusps", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "A", astroid);
  const s = sampleCurve(c, view)[0]!;
  for (let i = 1; i < s.length; i++) assert.ok(px(s[i - 1]!, s[i]!, view) <= 4.0001);
  // the cusp at (5, 0): a point very close to it
  const nearCusp = s.some((p) => Math.hypot(p.x - 5, p.y) < 0.02);
  assert.ok(nearCusp, "cusp is reached");
  assert.ok(s.length < 2000, `points ${s.length}`);
});

test("areas of t limit the curve", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "C", circle);
  c.areas = [{ min: 0, max: Math.PI }];
  const s = sampleCurve(c, view);
  assert.equal(s.length, 1);
  for (const p of s[0]!) assert.ok(p.y > -1e-9);
  c.areas = [{ min: 0, max: 1 }, { min: 3, max: 4 }];
  assert.equal(sampleCurve(c, view).length, 2);
  c.areas = [];
  assert.equal(sampleCurve(c, view).length, 0);
  c.areas = [{ min: -Infinity, max: Infinity }];
  assert.equal(sampleCurve(c, view).length, 0, "an unbounded range of t cannot be drawn");
  c.areas = [{ min: 2, max: 2 }];
  assert.equal(sampleCurve(c, view).length, 0);
});

test("undefined parts end the run, a pole is not bridged", () => {
  const view = new View(800, 800, 40);
  const root = parametricDefinition({
    id: "root", name: "R", description: "", formula: "x=t; y=sqrt(t-1)", factors: [], range: { min: 0, max: 4 },
    point: (v) => ({ x: v.t, y: Math.sqrt(v.t - 1) }),
  });
  const s = sampleCurve(new Curve("c1", "R", root), view);
  assert.equal(s.length, 1);
  assert.ok(s[0]![0]!.x >= 1 - 1e-3, `starts at ${s[0]![0]!.x}`);
  const inv = parametricDefinition({
    id: "inv", name: "I", description: "", formula: "x=t; y=1/(t-1)", factors: [], range: { min: 0, max: 2 }, poles: true,
    point: (v) => ({ x: v.t, y: 1 / (v.t - 1) }),
  });
  const parts = sampleCurve(new Curve("c2", "I", inv), view);
  assert.equal(parts.length, 2);
  for (const part of parts) for (let i = 1; i < part.length; i++) assert.ok(Math.abs(part[i]!.y - part[i - 1]!.y) < 20);
});

test("far outside the view nothing is refined, the cap on points holds", () => {
  const view = new View(800, 800, 40);
  const huge = new Curve("c1", "H", circle);
  huge.setParam("r", 10);
  const wide = parametricDefinition({
    id: "wide", name: "W", description: "", formula: "", factors: [factor("r", 1)],
    point: (v) => ({ x: 1e5 * Math.cos(v.t) * v.r, y: 1e5 * Math.sin(v.t) * v.r }),
  });
  const w = sampleCurve(new Curve("c2", "W", wide), view);
  const n = w.reduce((s, x) => s + x.length, 0);
  assert.ok(n < 200, `points ${n}`);
  const capped = sampleCurve(huge, new View(800, 800, 40), { maxSamples: 100 });
  assert.ok(capped[0]!.length <= 100 + 70, `points ${capped[0]!.length}`);
});

test("a polar curve r(θ) as (r cos θ, r sin θ): the spiral grows by arc, not by x", () => {
  const spiral = parametricDefinition({
    id: "spiral", name: "S", description: "", formula: "r={a}θ", factors: [factor("a", 0.5)], range: { min: 0, max: 6 * Math.PI },
    point: (v) => ({ x: v.a * v.t * Math.cos(v.t), y: v.a * v.t * Math.sin(v.t) }),
  });
  const view = new View(800, 800, 40);
  const s = sampleCurve(new Curve("c1", "S", spiral), view);
  assert.equal(s.length, 1);
  const pts = s[0]!;
  assert.ok(Math.hypot(pts[0]!.x, pts[0]!.y) < 1e-9);
  const last = pts[pts.length - 1]!;
  assert.ok(Math.abs(Math.hypot(last.x, last.y) - 0.5 * 6 * Math.PI) < 1e-6);
  for (let i = 1; i < pts.length; i++) assert.ok(px(pts[i - 1]!, pts[i]!, view) <= 4.0001);
});

test("the built-in families: circle, ellipse, Lissajous, spiral, cardioid, rose", async () => {
  const { getDefinition, definitions, polarDefinition } = await import("../src/core/index.ts");
  const ids = ["circle", "ellipse", "lissajous", "spiral", "cardioid", "rose"];
  for (const id of ids) {
    const def = getDefinition(id)!;
    assert.ok(def, id);
    assert.ok(definitions.includes(def));
    assert.ok(def.parametric, id);
    assert.equal(def.params[0]!.kind, "t");
    assert.ok(factorsOf(def).length >= 1);
    // every family draws something on the default view and gives a finite point everywhere in its range
    const c = new Curve("c", id, def);
    const segs = sampleCurve(c, new View(800, 800, 40));
    assert.ok(segs.length >= 1 && segs.reduce((n, s) => n + s.length, 0) > 50, `${id} has points`);
    const a = c.areas[0]!;
    for (let i = 0; i <= 20; i++) {
      const p = c.pointAt(a.min + ((a.max - a.min) * i) / 20);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${id} finite`);
    }
  }
  const at = (id: string, t: number, set: Record<string, number> = {}) => {
    const c = new Curve("c", id, getDefinition(id)!);
    for (const [k, v] of Object.entries(set)) c.setParam(k, v);
    return c.pointAt(t);
  };
  const near = (p: { x: number; y: number }, x: number, y: number) => assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-9, `${p.x},${p.y} != ${x},${y}`);
  near(at("circle", 0), 4, 0);
  near(at("circle", Math.PI / 2, { r: 2, c: 1, d: -1 }), 1, 1);
  near(at("ellipse", Math.PI / 2), 0, 3);
  near(at("ellipse", Math.PI), -6, 0);
  near(at("lissajous", 0, { p: 0 }), 0, 0);
  near(at("spiral", 2 * Math.PI), 0.5 * 2 * Math.PI, 0); // r = 0.5 θ at θ = 2π, on the x axis
  near(at("cardioid", 0), 6, 0); // r = a(1+cos 0) = 2a
  near(at("cardioid", Math.PI), 0, 0);
  near(at("rose", 0), 5, 0);
  // polar helper: r = 2 gives a circle of radius 2
  const polar = polarDefinition({ id: "p", name: "P", description: "", formula: "r=2", factors: [], r: () => 2 });
  const pc = new Curve("c", "P", polar);
  for (let t = 0; t < 6; t += 0.7) assert.ok(Math.abs(Math.hypot(pc.pointAt(t).x, pc.pointAt(t).y) - 2) < 1e-12);
  assert.deepEqual(getDefinition("spiral")!.areas, [{ min: 0, max: 6 * Math.PI }]);
  assert.equal(new Curve("c", "C", getDefinition("circle")!).formula, "x=0.00+4.00cos(t); y=0.00+4.00sin(t)");
});
