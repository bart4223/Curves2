import test from "node:test";
import assert from "node:assert/strict";
import { checkCurveSet, compileFormula, CurveManager, curveSetFromManager, getDefinition, applyCurveSet, definitions, factorsOf, resolveDefinition, sampleCurve, View, defaultValues, Curve, renderFormula } from "../src/core/index.ts";

function y(expr: string, v: Record<string, number> = {}): number {
  const r = compileFormula(expr);
  assert.ok(r.definition, `${expr}: ${r.error?.message}`);
  return r.definition.evaluate({ x: 0, ...v });
}

test("precedence, unary minus, right associative power", () => {
  assert.equal(y("1+2*3"), 7);
  assert.equal(y("(1+2)*3"), 9);
  assert.equal(y("-x^2", { x: 3 }), -9);
  assert.equal(y("2^3^2"), 512);
  assert.equal(y("2^-1"), 0.5);
  assert.equal(y("10-4-3"), 3);
  assert.equal(y("8/4/2"), 1);
});

test("implicit multiplication and constants", () => {
  assert.equal(y("2x", { x: 4 }), 8);
  assert.equal(y("3(x+1)", { x: 1 }), 6);
  assert.equal(y("ax+b", { a: 2, x: 3, b: 1 }), 7);
  assert.ok(Math.abs(y("2pi") - 2 * Math.PI) < 1e-12);
  assert.ok(Math.abs(y("e") - Math.E) < 1e-12);
  assert.equal(y("2 sin(0)"), 0);
  assert.equal(y("1.5e1"), 15);
});

test("functions", () => {
  assert.equal(y("sqrt(16)"), 4);
  assert.equal(y("abs(-3)"), 3);
  assert.equal(y("max(2,5)"), 5);
  assert.equal(y("pow(2,10)"), 1024);
  assert.ok(Math.abs(y("ln(e)") - 1) < 1e-12);
  assert.equal(y("log(1000)"), 3);
  assert.ok(Number.isNaN(y("sqrt(-1)")));
  assert.equal(y("atan2(0,1)"), 0);
});

test("factors are the letters other than x and e, sorted", () => {
  const d = compileFormula("c*x+a*sin(b*x)").definition!;
  assert.deepEqual(factorsOf(d).map((p) => p.name), ["a", "b", "c"]);
  assert.equal(d.formula, "y={c}*x+{a}*sin({b}*x)");
  assert.equal(d.id, "formula:c*x+a*sin(b*x)");
  assert.equal(renderFormula(d, { a: 1, b: 2, c: 3 }), "y=3.00*x+1.00*sin(2.00*x)");
  assert.equal(compileFormula("y = 2x").definition!.id, "formula:2x");
});

test("errors name the position and never throw", () => {
  const cases: Array<[string, number, RegExp]> = [
    ["", 0, /empty/],
    ["2+", 2, /ends too early/],
    ["(1+2", 0, /not closed/],
    ["1+2)", 3, /no \(/],
    ["sin x", 0, /needs \(/],
    ["2 $ 3", 2, /unexpected character/],
    ["sin(1,2)", 0, /takes 1 value/],
    ["max(1)", 0, /takes 2 values/],
    ["y+1", 0, /result/],
    ["1 2 +", 5, /ends too early/],
  ];
  for (const [text, pos, re] of cases) {
    const r = compileFormula(text);
    assert.ok(r.error, text);
    assert.match(r.error.message, re, text);
    assert.equal(r.error.pos, pos, `${text} position`);
  }
  assert.ok(compileFormula("a+b+c+d+f+g+h+i+j").error, "too many factors");
  assert.ok(compileFormula("1+".repeat(150) + "1").error, "too long");
  assert.ok(compileFormula("(".repeat(60) + "1" + ")".repeat(60)).error, "too deep");
});

test("nothing from the outside is reachable: names are letters, not code", () => {
  for (const bad of ["constructor", "__proto__", "process.exit(1)", "alert(1)", "x['a']", "this", "x;1", "`1`"]) {
    const r = compileFormula(bad);
    // either an error, or only letters turned into factors (never executed as code)
    if (r.definition) assert.ok(factorsOf(r.definition).length <= 8);
  }
  assert.ok(compileFormula("process.exit(1)").error);
});

test("new families compute", () => {
  const at = (id: string, v: Record<string, number>) => getDefinition(id)!.evaluate(v);
  assert.ok(Math.abs(at("sin", { a: 2, b: 1, c: 0, d: 1, x: Math.PI / 2 }) - 3) < 1e-12);
  assert.ok(Math.abs(at("cos", { a: 1, b: 1, c: 0, d: 0, x: 0 }) - 1) < 1e-12);
  assert.ok(Math.abs(at("exp", { a: 1, b: 1, c: 0, x: 1 }) - Math.E) < 1e-12);
  assert.ok(Math.abs(at("ln", { a: 1, b: 0, c: 0, x: Math.E }) - 1) < 1e-12);
  assert.ok(Number.isNaN(at("ln", { a: 1, b: 0, c: 0, x: -1 })));
  assert.equal(at("inv", { a: 2, b: 0, c: 1, x: 2 }), 2);
  assert.equal(at("abs", { a: 1, b: 1, c: 0, x: -3 }), 2);
  assert.equal(new Set(definitions.map((d) => d.id)).size, definitions.length);
});

test("a pole does not draw a line across the jump", () => {
  const view = new View(800, 600, 40);
  const c = new Curve("c1", "inv", getDefinition("inv")!);
  const segs = sampleCurve(c, view);
  assert.equal(segs.length, 2, "two branches");
  assert.ok(segs[0].every((p) => p.x < 0) && segs[1].every((p) => p.x > 0));
  const lin = new Curve("c2", "lin", getDefinition("poly1")!);
  assert.equal(sampleCurve(lin, view).length, 1);
  const t = new Curve("c3", "tan", getDefinition("formula:tan(x)")!);
  assert.ok(sampleCurve(t, view).length > 3, "tan has several branches");
});

test("formula curves go through files", () => {
  const m = new CurveManager();
  m.addCurve(getDefinition("formula:a*sin(b*x)+c")!, "Wave", { a: 2, b: 3 });
  const set = curveSetFromManager(m);
  assert.equal(set.curves[0].definition, "formula:a*sin(b*x)+c");
  const text = JSON.stringify(set);
  const r = checkCurveSet(text);
  assert.ok(r.set, JSON.stringify(r.errors));
  const m2 = new CurveManager();
  applyCurveSet(m2, r.set);
  assert.equal(m2.all[0].getParam("a"), 2);
  assert.equal(m2.all[0].getParam("c"), 1);
  const bad = checkCurveSet(JSON.stringify({ ...set, curves: [{ ...set.curves[0], definition: "formula:2+" }] }));
  assert.ok(!bad.set);
  assert.match(bad.errors[0].message, /own formula is wrong.*position 3/);
  assert.equal(resolveDefinition("nope").definition, undefined);
  assert.deepEqual(defaultValues(getDefinition("formula:a*x+b")!), { a: 1, b: 1 });
});
