import test from "node:test";
import assert from "node:assert/strict";
import { Curve, View, poly1, poly2, sampleCurve } from "../src/core/index.ts";
import type { CurveDefinition } from "../src/core/index.ts";

const recip: CurveDefinition = {
  id: "recip",
  name: "Reciprocal",
  description: "y=1/x",
  formula: "y=1/x",
  params: [],
  areas: [{ min: -Infinity, max: Infinity }],
  evaluate: (v) => 1 / v.x,
};

test("a line gives one segment with a point per pixel column", () => {
  const view = new View(800, 800, 40); // x from -10 to 10
  const c = new Curve("c1", "L", poly1);
  const segs = sampleCurve(c, view);
  assert.equal(segs.length, 1);
  const s = segs[0];
  // visible 20 units + one pixel margin each side -> about 802 steps
  assert.ok(s.length >= 802 && s.length <= 805, `points ${s.length}`);
  for (const p of s) assert.ok(Math.abs(p.y - p.x) < 1e-9);
  assert.ok(s[0].x < view.xMin && s[s.length - 1].x > view.xMax);
});

test("float coordinates, not whole pixels", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "P", poly2);
  const s = sampleCurve(c, view)[0];
  assert.ok(s.some((p) => !Number.isInteger(p.x)));
});

test("areas limit the samples", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "L", poly1);
  c.areas = [{ min: 0, max: 2 }];
  const segs = sampleCurve(c, view);
  assert.equal(segs.length, 1);
  assert.equal(segs[0][0].x, 0);
  assert.equal(segs[0][segs[0].length - 1].x, 2);
  assert.equal(segs[0].length, 81); // 2 units * 40 px + 1
});

test("several areas give several segments", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "L", poly1);
  c.areas = [
    { min: -5, max: -1 },
    { min: 1, max: 5 },
  ];
  assert.equal(sampleCurve(c, view).length, 2);
});

test("an area outside the view gives nothing", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "L", poly1);
  c.areas = [{ min: 100, max: 200 }];
  assert.deepEqual(sampleCurve(c, view), []);
});

test("infinity breaks the line (1/x at 0)", () => {
  const view = new View(801, 800, 40); // an odd width puts a sample exactly on x = 0
  const c = new Curve("c1", "R", recip);
  c.areas = [{ min: -5, max: 5 }];
  const segs = sampleCurve(c, view, { samplesPerPixel: 1 });
  assert.equal(segs.length, 2);
  assert.ok(segs[0].every((p) => p.x < 0));
  assert.ok(segs[1].every((p) => p.x > 0));
});

test("NaN breaks the line", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "S", { ...poly1, evaluate: (v) => (v.x > 0 && v.x < 1 ? NaN : v.x) });
  c.areas = [{ min: -2, max: 3 }];
  assert.equal(sampleCurve(c, view).length, 2);
});

test("huge values end a run, the limit is in pixels", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "Steep", poly1);
  c.setParam("a", 10);
  // y = 10x, x up to 10.025 -> about 4000 px: inside the default limit
  assert.equal(sampleCurve(c, view).length, 1);
  // with a limit of 100 px only |y| <= 2.5 units are kept
  const s = sampleCurve(c, view, { limitPx: 100 });
  assert.equal(s.length, 1);
  assert.ok(s[0].every((p) => Math.abs(p.y) <= 2.5 + 1e-9));
});

test("maxSamples caps the work", () => {
  const view = new View(800, 800, 100000);
  const c = new Curve("c1", "L", poly1);
  const segs = sampleCurve(c, view, { maxSamples: 500 });
  assert.equal(segs[0].length, 501);
});

test("the sampled part follows the view (pan)", () => {
  const view = new View(800, 800, 40);
  const c = new Curve("c1", "L", poly1);
  view.cx = 100;
  const s = sampleCurve(c, view)[0];
  assert.ok(s[0].x > 85 && s[s.length - 1].x < 115);
});
