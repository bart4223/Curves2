import test from "node:test";
import assert from "node:assert/strict";
import { CurveManager, isValidColor, palette, poly1, poly2, resolveColor } from "../src/core/index.ts";
import type { Curve, CurveListener } from "../src/core/index.ts";

function recorder() {
  const log: string[] = [];
  const l: CurveListener = {
    curveAdded: (c) => log.push(`added:${c.name}`),
    curveChanged: (c) => log.push(`changed:${c.name}`),
    curveRemoved: (c) => log.push(`removed:${c.name}`),
    currentCurveChanged: (c) => log.push(`current:${c ? c.name : "-"}`),
    viewChanged: () => log.push("view"),
  };
  return { log, l };
}

test("addCurve: id per manager, default name, becomes current", () => {
  const m1 = new CurveManager();
  const m2 = new CurveManager();
  const a = m1.addCurve(poly1);
  const b = m2.addCurve(poly1);
  assert.equal(a.id, "c1");
  assert.equal(b.id, "c1");
  assert.equal(a.name, "Curve1");
  assert.equal(m1.currentCurve, a);
  const c = m1.addCurve(poly2, "  Parabola  ");
  assert.equal(c.name, "Parabola");
  assert.equal(c.id, "c2");
});

test("addCurve: events in order, initial params, colours differ", () => {
  const m = new CurveManager();
  const { log, l } = recorder();
  m.addListener(l);
  const a = m.addCurve(poly1, "A", { a: 2, b: 1 });
  const b = m.addCurve(poly1, "B");
  assert.deepEqual(log, ["added:A", "current:A", "added:B", "current:B"]);
  assert.deepEqual(a.params, { a: 2, b: 1 });
  assert.notEqual(a.color, b.color);
});

test("addCurve with unknown factor throws before anything is added", () => {
  const m = new CurveManager();
  assert.throws(() => m.addCurve(poly1, "A", { zz: 1 }), /unknown factor/);
  assert.equal(m.all.length, 0);
});

test("change events carry the changed curve, not the current one (old bug)", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1, "A");
  const b = m.addCurve(poly1, "B"); // B is current
  const { log, l } = recorder();
  m.addListener(l);
  m.renameCurve(a, "A2");
  m.setCurveColor(a, "red");
  m.setCurveParam(a, "a", 3);
  m.setCurveLineSize(a, 3);
  assert.deepEqual(log, ["changed:A2", "changed:A2", "changed:A2", "changed:A2"]);
  assert.equal(m.currentCurve, b);
});

test("rename/colour/line size are validated", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1);
  assert.throws(() => m.renameCurve(a, "  "), /empty/);
  assert.throws(() => m.setCurveColor(a, "chartreuse"), /unknown colour/);
  assert.throws(() => m.setCurveLineSize(a, 0), /line size/);
  assert.throws(() => m.setCurveLineSize(a, 2.5), /line size/);
  m.setCurveColor(a, "#12ab9f");
  assert.equal(a.color, "#12ab9f");
});

test("removeCurve: first remaining curve becomes current", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1, "A");
  const b = m.addCurve(poly1, "B");
  const c = m.addCurve(poly1, "C");
  const { log, l } = recorder();
  m.addListener(l);
  m.removeCurve(c);
  assert.deepEqual(log, ["removed:C", "current:A"]);
  assert.equal(m.currentCurve, a);
  log.length = 0;
  m.removeCurve(b); // not current: current stays
  assert.deepEqual(log, ["removed:B"]);
  m.removeCurrentCurve();
  assert.equal(m.currentCurve, null);
  assert.equal(m.all.length, 0);
});

test("removing a curve twice or a stranger does nothing", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1);
  const other = new CurveManager().addCurve(poly1);
  const { log, l } = recorder();
  m.addListener(l);
  m.removeCurve(other);
  m.removeCurve(null);
  m.removeCurve(a);
  m.removeCurve(a);
  assert.deepEqual(log, ["removed:Curve1", "current:-"]);
});

test("setCurrentCurve and by id/name", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1, "A");
  m.addCurve(poly1, "B");
  assert.equal(m.setCurrentCurveById(a.id), a);
  assert.equal(m.getByName("B")?.name, "B");
  assert.equal(m.setCurrentCurveById("zz"), null);
  assert.throws(() => m.setCurrentCurve(new CurveManager().addCurve(poly1)), /does not belong/);
});

test("line size for all curves, new curves inherit it", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly1);
  const { log, l } = recorder();
  m.addListener(l);
  m.setAllLineSize(3);
  assert.equal(a.lineSize, 3);
  assert.deepEqual(log, ["changed:Curve1"]);
  assert.equal(m.addCurve(poly1).lineSize, 3);
  assert.throws(() => m.setAllLineSize(99), /line size/);
});

test("view events: scale, zoom, pan, reset", () => {
  const m = new CurveManager();
  const { log, l } = recorder();
  m.addListener(l);
  m.setScale(0.1);
  assert.equal(m.view.pxPerUnit, 10);
  m.zoomAt(10, 10, 2);
  m.panBy(5, 5);
  m.resetView();
  assert.deepEqual(log, ["view", "view", "view", "view"]);
  assert.equal(m.view.pxPerUnit, 40);
});

test("removeListener and removeAll", () => {
  const m = new CurveManager();
  const { log, l } = recorder();
  m.addListener(l);
  m.removeListener(l);
  m.addCurve(poly1);
  assert.deepEqual(log, []);
  m.addCurve(poly1);
  m.removeAll();
  assert.equal(m.all.length, 0);
});

test("a listener may remove itself while an event runs", () => {
  const m = new CurveManager();
  const seen: string[] = [];
  const l1: CurveListener = { curveAdded: () => { seen.push("l1"); m.removeListener(l1); } };
  const l2: CurveListener = { curveAdded: () => seen.push("l2") };
  m.addListener(l1);
  m.addListener(l2);
  m.addCurve(poly1);
  assert.deepEqual(seen, ["l1", "l2"]);
});

test("palette: names, hex colours and dark/light variants", () => {
  assert.ok(isValidColor("blue"));
  assert.ok(isValidColor("#00ff00"));
  assert.ok(!isValidColor("#0f0"));
  assert.ok(!isValidColor("blau"));
  assert.notEqual(resolveColor("blue", true), resolveColor("blue", false));
  assert.equal(resolveColor("#00ff00", true), "#00ff00");
  assert.equal(resolveColor("garbage", false), palette[0].light);
});

test("a curve is sampled in the manager's view", async () => {
  const { sampleCurve } = await import("../src/core/index.ts");
  const m = new CurveManager();
  const c: Curve = m.addCurve(poly1, "L", { a: 1, b: 0 });
  m.setScale(0.1); // 10 px per unit: x from -40 to 40
  const s = sampleCurve(c, m.view)[0];
  assert.ok(s[0].x < -39.9 && s[s.length - 1].x > 39.9);
});

test("own formula curves can be edited, factors with the same letter keep their value", async () => {
  const { CurveManager, getDefinition, compileFormula } = await import("../src/core/index.ts");
  const m = new CurveManager();
  const def = compileFormula("a*x+b").definition!;
  const c = m.addCurve(def, "F", { a: 3, b: 2 });
  let changed = 0;
  m.addListener({ curveChanged: () => void changed++ });
  m.setCurveFormula(c, "a*x^2+c");
  assert.equal(changed, 1);
  assert.equal(c.getParam("a"), 3);
  assert.equal(c.getParam("c"), 1); // new factor: default
  assert.throws(() => c.getParam("b"));
  assert.equal(c.valueAt(2), 3 * 4 + 1);
  assert.equal(c.definition.id, "formula:a*x^2+c");
  assert.throws(() => m.setCurveFormula(c, "a*x+"), /position/);
  assert.equal(c.definition.id, "formula:a*x^2+c"); // unchanged after an error
  const p = m.addCurve(getDefinition("poly1")!, "L");
  assert.throws(() => m.setCurveFormula(p, "x"), /only own formulas/);
});
