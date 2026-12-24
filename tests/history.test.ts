import test from "node:test";
import assert from "node:assert/strict";
import { CurveManager, FactorHistory, getDefinition } from "../src/core/index.ts";

test("record, undo and redo", () => {
  let t = 0;
  const h = new FactorHistory(() => t, 800);
  h.record({ curveId: "c1", factor: "a", from: 1, to: 2 });
  t = 5000;
  h.record({ curveId: "c1", factor: "b", from: 0, to: 3 });
  assert.equal(h.undoCount, 2);
  const u = h.undo()!;
  assert.deepEqual(u, { curveId: "c1", factor: "b", from: 0, to: 3 });
  assert.equal(h.canRedo, true);
  assert.deepEqual(h.redo(), { curveId: "c1", factor: "b", from: 0, to: 3 });
  assert.equal(h.canRedo, false);
  h.undo();
  h.record({ curveId: "c1", factor: "b", from: 0, to: 9 }); // a new change ends the redo line
  assert.equal(h.canRedo, false);
});

test("quick changes of one factor become one step, going back to the start leaves none", () => {
  let t = 0;
  const h = new FactorHistory(() => t, 800);
  h.record({ curveId: "c1", factor: "a", from: 1, to: 2 });
  t = 300;
  h.record({ curveId: "c1", factor: "a", from: 2, to: 3 });
  t = 600;
  h.record({ curveId: "c1", factor: "a", from: 3, to: 4 });
  assert.equal(h.undoCount, 1);
  assert.deepEqual(h.undo(), { curveId: "c1", factor: "a", from: 1, to: 4 });
  h.redo();
  t = 700;
  h.record({ curveId: "c1", factor: "a", from: 4, to: 1 }); // after a redo nothing merges... but it is a new step
  assert.equal(h.undoCount, 2);
  t = 2000;
  h.record({ curveId: "c1", factor: "b", from: 5, to: 6 });
  t = 2100;
  h.record({ curveId: "c1", factor: "b", from: 6, to: 5 });
  assert.equal(h.undoCount, 2); // 5 -> 6 -> 5 cancelled out
  t = 9000;
  h.record({ curveId: "c1", factor: "a", from: 1, to: 1 }); // no change
  assert.equal(h.undoCount, 2);
});

test("the history is limited", () => {
  let t = 0;
  const h = new FactorHistory(() => (t += 10000), 800, 3);
  for (let i = 0; i < 10; i++) h.record({ curveId: "c", factor: "a", from: i, to: i + 1 });
  assert.equal(h.undoCount, 3);
});

test("manager: undo and redo set the factor and select the curve", () => {
  const m = new CurveManager();
  const a = m.addCurve(getDefinition("poly1")!, "A", { a: 1, b: 0 });
  const b = m.addCurve(getDefinition("poly1")!, "B", { a: 2, b: 0 });
  m.setCurrentCurve(a);
  let events = 0;
  m.addListener({ historyChanged: () => void events++ });
  m.setCurveParam(a, "a", 5);
  m.setCurrentCurve(b);
  const r = m.undo()!;
  assert.equal(r.curve, a);
  assert.equal(a.getParam("a"), 1);
  assert.equal(m.currentCurve, a, "the curve of the step becomes current");
  assert.equal(m.undo(), null);
  m.redo();
  assert.equal(a.getParam("a"), 5);
  assert.ok(events >= 3);
});

test("manager: animation frames are not recorded, steps of removed curves are skipped", () => {
  const m = new CurveManager();
  const a = m.addCurve(getDefinition("poly1")!, "A", { a: 1, b: 0 });
  const b = m.addCurve(getDefinition("poly1")!, "B", { a: 1, b: 0 });
  m.setCurveParam(a, "a", 2, false);
  assert.equal(m.history.canUndo, false);
  m.setCurveParam(a, "a", 3);
  m.setCurveParam(b, "b", 4);
  m.removeCurve(b);
  const r = m.undo()!; // the step of B is skipped
  assert.equal(r.curve, a);
  assert.equal(a.getParam("a"), 2);
  assert.equal(m.undo(), null);
});
