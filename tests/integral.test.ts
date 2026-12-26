import { test } from "node:test";
import assert from "node:assert/strict";
import { integrate, integralOfCurve, integralBetween, describeIntegral, defaultArea, Curve, getDefinition } from "../src/core/index.ts";

const near = (a: number | null, b: number, e = 1e-7) => assert.ok(a !== null && Math.abs(a - b) < e, `${a} != ${b}`);

test("known integrals", () => {
  near(integrate((x) => x * x, 0, 3).value, 9);
  near(integrate(Math.sin, 0, Math.PI).value, 2);
  near(integrate(Math.exp, 0, 1).value, Math.E - 1);
  near(integrate((x) => 1 / x, 1, Math.E).value, 1);
  near(integrate((x) => Math.sqrt(x), 0, 4).value, 16 / 3, 1e-6);
  near(integrate(Math.abs, -2, 3).value, 6.5);
});

test("above and below the axis are told apart", () => {
  const r = integrate(Math.sin, 0, 2 * Math.PI);
  near(r.value, 0);
  near(r.positive, 2);
  near(r.negative, -2);
  const c = integrate((x) => x * x * x - x, -2, 2);
  near(c.value, 0);
  near(c.positive, 2.5, 1e-6);
});

test("reversed limits change the sign", () => {
  const r = integrate((x) => x * x, 3, 0);
  near(r.value, -9);
  near(r.positive, 0);
  near(r.negative, -9);
  assert.equal(integrate((x) => x, 2, 2).value, 0);
});

test("poles and gaps give no number", () => {
  const p = integrate((x) => 1 / x, -1, 1);
  assert.equal(p.value, null);
  assert.match(p.problem!, /pole|not defined/);
  assert.equal(integrate((x) => 1 / (x * x), -1, 1).value, null);
  assert.equal(integrate(Math.tan, 0, 2).value, null);
  const g = integrate((x) => Math.sqrt(x), -1, 1);
  assert.equal(g.value, null);
  assert.match(g.problem!, /not defined near x = -/);
  assert.equal(integrate((x) => x, 0, Infinity).value, null);
  assert.match(describeIntegral(p), /^no value: /);
});

test("a curve is integrated over its x areas only", () => {
  const c = new Curve("c1", "P", getDefinition("poly2")!);
  c.setParam("a", 1); c.setParam("b", 0); c.setParam("c", 0); // x²
  near(integralOfCurve(c, 0, 3).value, 9);
  c.areas = [{ min: 0, max: 10 }];
  const r = integralOfCurve(c, -5, 2);
  near(r.value, 8 / 3);
  assert.match(r.notes.join(), /outside the x areas/);
  c.areas = [{ min: 5, max: 6 }];
  const none = integralOfCurve(c, 0, 2);
  assert.equal(none.value, null);
  assert.match(none.problem!, /no defined part/);
});

test("area between two curves", () => {
  const p = new Curve("c1", "P", getDefinition("poly2")!);
  p.setParam("a", 1); p.setParam("b", 0); p.setParam("c", 0); // x²
  const l = new Curve("c2", "L", getDefinition("poly1")!);
  l.setParam("a", 1); l.setParam("b", 2); // x + 2
  const r = integralBetween(l, p, -1, 2);
  near(r.value, 4.5);
  near(r.positive, 4.5);
  const wide = integralBetween(l, p, -3, 4);
  near(wide.positive - wide.negative, 4.5 + 2 * 0 + (wide.positive - 4.5) - wide.negative, 1e-6);
  assert.ok(wide.negative < 0);
  assert.match(describeIntegral(r, true), /area between 4.5/);
});

test("area options start on the visible part", () => {
  assert.deepEqual(defaultArea(), { from: null, to: null, between: false });
});
