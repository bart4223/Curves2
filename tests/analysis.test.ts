import { test } from "node:test";
import assert from "node:assert/strict";
import { derivativeAt, derivativeCurve, extremaOfCurve, findExtrema, findRoots, rootsOfCurve, tangentAt, tangentEquation, Curve, getDefinition } from "../src/core/index.ts";

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

test("roots of a parabola and a line", () => {
  const r = findRoots((x) => x * x - 4, -10, 10);
  assert.equal(r.length, 2);
  near(r[0]!, -2);
  near(r[1]!, 2);
  const l = findRoots((x) => 0.5 * x + 1, -10, 10);
  assert.equal(l.length, 1);
  near(l[0]!, -2);
});

test("touching root of x² and a root exactly on a sample", () => {
  const r = findRoots((x) => x * x, -3, 3);
  assert.equal(r.length, 1);
  near(r[0]!, 0, 1e-4);
  assert.deepEqual(findRoots((x) => x, -1, 1).map((v) => Math.round(v * 1e6) / 1e6), [0]);
});

test("a pole is not a root", () => {
  assert.deepEqual(findRoots((x) => 1 / x, -5, 5), []);
  assert.deepEqual(findRoots(Math.tan, 1, 2), []);
});

test("sine has roots at multiples of pi", () => {
  const r = findRoots(Math.sin, -7, 7);
  assert.equal(r.length, 5);
  near(r[2]!, 0);
  near(r[4]!, 2 * Math.PI);
});

test("extrema of a cubic and the sine", () => {
  const e = findExtrema((x) => x * x * x - 3 * x, -5, 5);
  assert.equal(e.length, 2);
  assert.equal(e[0]!.kind, "max");
  near(e[0]!.x, -1, 1e-4);
  near(e[0]!.y, 2, 1e-6);
  assert.equal(e[1]!.kind, "min");
  near(e[1]!.x, 1, 1e-4);
  const s = findExtrema(Math.sin, 0, 7);
  assert.deepEqual(s.map((p) => p.kind), ["max", "min"]);
});

test("no extremum at a pole, a flat inflection or on a line", () => {
  assert.deepEqual(findExtrema((x) => 1 / x, -5, 5), []);
  assert.deepEqual(findExtrema((x) => x * x * x, -5, 5), []);
  assert.deepEqual(findExtrema((x) => 2 * x + 1, -5, 5), []);
});

test("the corner of |x| is a minimum", () => {
  const e = findExtrema(Math.abs, -3, 3);
  assert.equal(e.length, 1);
  assert.equal(e[0]!.kind, "min");
  near(e[0]!.x, 0, 1e-3);
});

test("derivative and tangent", () => {
  near(derivativeAt((x) => x * x, 3), 6, 1e-6);
  near(derivativeAt(Math.sin, 0), 1, 1e-6);
  near(derivativeAt((x) => x * x, 5000), 10000, 1e-3);
  const t = tangentAt((x) => x * x, 2)!;
  near(t.y, 4);
  near(t.slope, 4);
  assert.equal(tangentEquation(t), "y = 4·x − 4");
  assert.equal(tangentAt(Math.sqrt, -1), null);
});

test("on curves: areas are respected, the derivative curve follows the factors", () => {
  const c = new Curve("c1", "P", getDefinition("poly2")!);
  c.setParam("a", 1);
  c.setParam("b", 0);
  c.setParam("c", -4);
  assert.equal(rootsOfCurve(c, -10, 10).length, 2);
  c.areas = [{ min: 0, max: 10 }];
  assert.equal(rootsOfCurve(c, -10, 10).length, 1);
  c.areas = [{ min: -10, max: 10 }];
  const e = extremaOfCurve(c, -10, 10);
  assert.equal(e.length, 1);
  assert.equal(e[0]!.kind, "min");
  const d = derivativeCurve(c);
  near(d.valueAt(3), 6, 1e-5);
  assert.ok(Number.isNaN(d.valueAt(50)));
  c.setParam("a", 2);
  near(d.valueAt(3), 12, 1e-5);
});

test("compare two curves: difference and intersections", async () => {
  const { differenceCurve, intersectionsOf } = await import("../src/core/index.ts");
  const p = new Curve("c1", "P", getDefinition("poly2")!);
  p.setParam("a", 1); p.setParam("b", 0); p.setParam("c", 0); // x²
  const l = new Curve("c2", "L", getDefinition("poly1")!);
  l.setParam("a", 1); l.setParam("b", 2); // x + 2
  const pts = intersectionsOf(p, l, -10, 10);
  assert.equal(pts.length, 2);
  near(pts[0]!.x, -1, 1e-5); near(pts[0]!.y, 1, 1e-5);
  near(pts[1]!.x, 2, 1e-5); near(pts[1]!.y, 4, 1e-5);
  const d = differenceCurve(p, l);
  near(d.valueAt(3), 9 - 5);
  assert.ok(Number.isNaN(differenceCurve(p, l).valueAt(NaN)));
  l.areas = [{ min: 0, max: 10 }]; // L exists only for x >= 0
  assert.equal(intersectionsOf(p, l, -10, 10).length, 1);
  assert.ok(Number.isNaN(differenceCurve(p, l).valueAt(-3)));
  // parallel lines never meet, identical curves are not reported as a pile of points
  const m1 = new Curve("c3", "M", getDefinition("poly1")!); m1.setParam("a", 1); m1.setParam("b", 5);
  const m2 = new Curve("c4", "N", getDefinition("poly1")!); m2.setParam("a", 1); m2.setParam("b", 2);
  assert.deepEqual(intersectionsOf(m1, m2, -10, 10), []);
});
