import test from "node:test";
import assert from "node:assert/strict";
import { Curve, defaultValues, definitions, getDefinition, poly1, poly2, poly3, renderFormula } from "../src/core/index.ts";

// Fixed cases computed by hand from the old Java formulas.
test("first degree: y = a*x + b", () => {
  assert.equal(poly1.evaluate({ x: 3, a: 2, b: -1 }), 5);
  assert.equal(poly1.evaluate({ x: -4, a: 0.5, b: 3 }), 1);
});

test("second degree: y = a*x^2 + b*x + c", () => {
  assert.equal(poly2.evaluate({ x: 3, a: 2, b: -1, c: 4 }), 19);
  assert.equal(poly2.evaluate({ x: -2, a: 1, b: 0, c: 0 }), 4);
});

test("third degree: y = a*x^3 + b*x^2 + c*x + d", () => {
  assert.equal(poly3.evaluate({ x: 2, a: 1, b: -2, c: 3, d: 5 }), 8 - 8 + 6 + 5);
  assert.equal(poly3.evaluate({ x: -1, a: 2, b: 0, c: 0, d: 1 }), -1);
});

test("registry and defaults", () => {
  assert.deepEqual(definitions.map((d) => d.id), ["poly1", "poly2", "poly3", "sin", "cos", "exp", "ln", "inv", "abs", "circle", "ellipse", "lissajous", "spiral", "cardioid", "rose"]);
  assert.equal(getDefinition("poly2"), poly2);
  assert.equal(getDefinition("nope"), undefined);
  assert.deepEqual(defaultValues(poly3), { a: 1, b: 0, c: 0, d: 0 });
});

test("formula template shows factor values with two decimals", () => {
  assert.equal(renderFormula(poly1, { a: 1.5, b: -2 }), "y=1.50x+-2.00");
  assert.equal(renderFormula(poly2, { a: 1, b: 0, c: 0.256 }), "y=1.00x^2+0.00x+0.26");
});

test("formula does not replace letters inside other text (old replaceAll bug)", () => {
  const def = { ...poly1, formula: "a-curve: y={a}x+{b}" };
  assert.equal(renderFormula(def, { a: 2, b: 1 }), "a-curve: y=2.00x+1.00");
});

test("curve: factors are clamped and checked", () => {
  const c = new Curve("c1", "Line", poly1);
  assert.equal(c.setParam("a", 99), 10);
  assert.equal(c.setParam("b", -99), -10);
  assert.throws(() => c.setParam("z", 1), /unknown factor/);
  assert.throws(() => c.setParam("a", NaN), /finite/);
  assert.throws(() => c.getParam("z"), /unknown factor/);
  assert.deepEqual(c.params, { a: 10, b: -10 });
});

test("curve: params getter returns a copy", () => {
  const c = new Curve("c1", "Line", poly1);
  const p = c.params;
  p.a = 5;
  assert.equal(c.getParam("a"), 1);
});

test("curve: valueAt uses the definition areas", () => {
  const c = new Curve("c1", "Line", poly1);
  c.setParam("a", 2);
  assert.equal(c.valueAt(3), 6);
  c.areas = [{ min: 0, max: 5 }];
  assert.ok(Number.isNaN(c.valueAt(-1)));
  assert.equal(c.valueAt(5), 10);
});

test("curve: formula and description", () => {
  const c = new Curve("c1", "P", poly2);
  c.setParam("c", 2.5);
  assert.equal(c.formula, "y=1.00x^2+0.00x+2.50");
  assert.match(c.description, /Second degree/);
});
