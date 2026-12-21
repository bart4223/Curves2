import test from "node:test";
import assert from "node:assert/strict";
import {
  CurveManager, applyCurveSet, areasToText, checkCurveSet, curveSetFromManager, dataToAreas, emptySet,
  factorHint, getSample, parseAreasText, poly1, poly2, poly3, samples, stringifyCurveSet,
} from "../src/core/index.ts";

const base = (curves: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ format: "curves", version: 1, curves, ...extra });
const paths = (xs: { path: string }[]) => xs.map((x) => x.path);

test("a valid set passes and is normalized", () => {
  const r = checkCurveSet(base([{ definition: "poly2", name: " P ", color: "red", lineSize: 2, params: { a: 2 }, areas: [{ min: null, max: 5 }] }]));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.set?.curves[0], {
    definition: "poly2", name: "P", color: "red", lineSize: 2,
    params: { a: 2, b: 0, c: 0 }, areas: [{ min: null, max: 5 }],
  });
});

test("missing optional fields get defaults and a note", () => {
  const r = checkCurveSet(base([{ definition: "poly1" }, { definition: "poly1" }]));
  assert.deepEqual(r.errors, []);
  const c = r.set!.curves;
  assert.equal(c[0].name, "Curve1");
  assert.equal(c[1].name, "Curve2");
  assert.notEqual(c[0].color, c[1].color);
  assert.equal(c[0].lineSize, 1);
  assert.deepEqual(c[0].params, { a: 1, b: 0 });
  assert.deepEqual(c[0].areas, [{ min: null, max: null }]);
  assert.ok(paths(r.notes).includes("curves[0].name"));
  assert.ok(paths(r.notes).includes("curves[0].params"));
});

test("syntax errors and wrong top level", () => {
  assert.match(checkCurveSet("{ nope").errors[0].message, /not valid JSON/);
  assert.equal(checkCurveSet("[]").errors[0].path, "$");
  assert.equal(checkCurveSet("").set, null);
  const r = checkCurveSet(JSON.stringify({ format: "x", version: 2, curves: "no" }));
  assert.deepEqual(paths(r.errors).sort(), ["curves", "format", "version"]);
});

test("curve errors have precise paths", () => {
  const r = checkCurveSet(base([
    { definition: "poly9" },
    { definition: "poly1", name: "", color: "chartreuse", lineSize: 0, params: { z: 1, a: "x" } },
    { definition: "poly1", areas: [] },
    { definition: "poly1", areas: [{ min: 3, max: 1 }, { min: "a", max: 1 }, 5] },
    { definition: "poly1", params: 3 },
    7,
  ]));
  assert.equal(r.set, null);
  assert.deepEqual(paths(r.errors), [
    "curves[0].definition",
    "curves[1].name", "curves[1].color", "curves[1].lineSize", "curves[1].params.z", "curves[1].params.a",
    "curves[2].areas",
    "curves[3].areas[0]", "curves[3].areas[1]", "curves[3].areas[2]",
    "curves[4].params",
    "curves[5]",
  ]);
});

test("notes: out of range, duplicates, unknown keys, unknown current", () => {
  const r = checkCurveSet(base([
    { definition: "poly1", name: "A", params: { a: 99 }, extra: 1 },
    { definition: "poly1", name: "A" },
  ], { current: "Z", bogus: true }));
  assert.deepEqual(r.errors, []);
  assert.equal(r.set!.curves[0].params.a, 10);
  assert.ok(paths(r.notes).includes("curves[0].params.a"));
  assert.ok(paths(r.notes).includes("curves[0].extra"));
  assert.ok(paths(r.notes).includes("bogus"));
  assert.ok(paths(r.notes).includes("current"));
  assert.ok(r.notes.some((n) => /more than once/.test(n.message)));
  assert.equal(r.set!.current, undefined);
});

test("view is checked and limited", () => {
  assert.deepEqual(paths(checkCurveSet(base([], { view: { cx: 0, cy: "a", pxPerUnit: 0 } })).errors), ["view.cy", "view.pxPerUnit"]);
  const r = checkCurveSet(base([], { view: { cx: 1, cy: 2, pxPerUnit: 1e9 } }));
  assert.deepEqual(r.errors, []);
  assert.equal(r.set!.view!.pxPerUnit, 100000);
  assert.ok(paths(r.notes).includes("view.pxPerUnit"));
});

test("areas text: format and parse", () => {
  assert.equal(areasToText([{ min: -5, max: -1 }, { min: 1, max: 5 }]), "-5..-1; 1..5");
  assert.equal(areasToText([{ min: null, max: null }]), "..");
  assert.equal(areasToText([{ min: 0, max: null }]), "0..");
  assert.deepEqual(parseAreasText(".."), { areas: [{ min: null, max: null }] });
  assert.deepEqual(parseAreasText(" -5 .. -1 ;1..5; "), { areas: [{ min: -5, max: -1 }, { min: 1, max: 5 }] });
  assert.deepEqual(parseAreasText("-inf..3"), { areas: [{ min: null, max: 3 }] });
  assert.deepEqual(parseAreasText("..∞"), { areas: [{ min: null, max: null }] });
  assert.ok("error" in parseAreasText(""));
  assert.ok("error" in parseAreasText("1"));
  assert.ok("error" in parseAreasText("1..2..3"));
  assert.ok("error" in parseAreasText("a..2"));
  assert.match((parseAreasText("5..1") as { error: string }).error, /larger/);
  assert.deepEqual(dataToAreas([{ min: null, max: 2 }]), [{ min: -Infinity, max: 2 }]);
});

test("round trip: manager -> JSON -> check -> manager", () => {
  const m = new CurveManager();
  const a = m.addCurve(poly2, "Para", { a: 0.5, c: -2 }, "red");
  m.setCurveLineSize(a, 3);
  m.setCurveAreas(a, [{ min: -Infinity, max: 4 }, { min: 6, max: 9 }]);
  m.addCurve(poly3, "Cub", { d: 1.5 });
  m.setCurrentCurve(a);
  m.setView(2, -1, 25);
  const text = stringifyCurveSet(curveSetFromManager(m));
  const r = checkCurveSet(text);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.notes, []);
  const m2 = new CurveManager();
  applyCurveSet(m2, r.set!);
  assert.deepEqual(stringifyCurveSet(curveSetFromManager(m2)), text);
  assert.equal(m2.currentCurve?.name, "Para");
  assert.equal(m2.view.pxPerUnit, 25);
  assert.equal(m2.getByName("Para")!.lineSize, 3);
  assert.deepEqual(m2.getByName("Para")!.areas, [{ min: -Infinity, max: 4 }, { min: 6, max: 9 }]);
});

test("applyCurveSet replaces the curves and keeps listeners informed", () => {
  const m = new CurveManager();
  m.addCurve(poly1, "Old");
  const log: string[] = [];
  m.addListener({ curveAdded: (c) => log.push("+" + c.name), curveRemoved: (c) => log.push("-" + c.name), viewChanged: () => log.push("view") });
  applyCurveSet(m, getSample("lines")!.set);
  assert.deepEqual(log.slice(0, 5), ["-Old", "+Rising", "+Falling", "+Steep", "view"]);
  assert.equal(m.all.length, 3);
  assert.equal(m.currentCurve?.name, "Rising");
});

test("an empty set clears the curves", () => {
  const m = new CurveManager();
  m.addCurve(poly1);
  applyCurveSet(m, emptySet());
  assert.equal(m.all.length, 0);
  assert.equal(checkCurveSet(stringifyCurveSet(emptySet())).errors.length, 0);
});

test("setCurveAreas and setView validate", () => {
  const m = new CurveManager();
  const c = m.addCurve(poly1);
  assert.throws(() => m.setCurveAreas(c, []), /at least one/);
  assert.throws(() => m.setCurveAreas(c, [{ min: 3, max: 1 }]), /at least one/);
  assert.throws(() => m.setView(NaN, 0, 10), /invalid view/);
  assert.throws(() => m.setView(0, 0, 0), /invalid view/);
});

test("every sample is valid, has unique names and survives a round trip", () => {
  assert.equal(samples.length, 6);
  const ids = new Set<string>();
  for (const s of samples) {
    assert.ok(!ids.has(s.id));
    ids.add(s.id);
    const text = stringifyCurveSet(s.set);
    const r = checkCurveSet(text);
    assert.deepEqual(r.errors, [], s.id);
    assert.deepEqual(r.notes, [], `${s.id} notes`);
    assert.deepEqual(r.set, s.set, s.id);
    assert.equal(new Set(s.set.curves.map((c) => c.name)).size, s.set.curves.length, `${s.id} names`);
    assert.ok(s.description.length > 10 && s.name.startsWith("0"));
  }
});

test("samples draw something visible", async () => {
  const { sampleCurve, View } = await import("../src/core/index.ts");
  for (const s of samples) {
    const m = new CurveManager();
    applyCurveSet(m, s.set);
    for (const c of m.all) {
      const segs = sampleCurve(c, m.view);
      const visible = segs.some((seg) => seg.some((p) => p.y >= m.view.yMin && p.y <= m.view.yMax && p.x >= m.view.xMin && p.x <= m.view.xMax));
      assert.ok(visible, `${s.id}/${c.name} is not visible`);
    }
    void View;
  }
});

test("the roots sample really has its roots", () => {
  const m = new CurveManager();
  applyCurveSet(m, getSample("roots")!.set);
  const p = m.getByName("Roots -3 and 1")!;
  const q = m.getByName("Roots -2, 0, 2")!;
  assert.equal(p.valueAt(-3), 0);
  assert.equal(p.valueAt(1), 0);
  for (const x of [-2, 0, 2]) assert.equal(q.valueAt(x), 0);
});

test("factor hints name the range", () => {
  assert.match(factorHint(poly1, "a"), /-10 to 10, default 1/);
  assert.equal(factorHint(poly1, "z"), "");
});
