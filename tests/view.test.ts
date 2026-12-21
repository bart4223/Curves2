import test from "node:test";
import assert from "node:assert/strict";
import { View, SCALE_PRESETS } from "../src/core/index.ts";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("toUnit/toPixel are inverse, y points up", () => {
  const v = new View(800, 600, 40);
  const p = v.toUnit(400, 300);
  close(p.x, 0);
  close(p.y, 0);
  const u = v.toUnit(440, 260);
  close(u.x, 1);
  close(u.y, 1);
  const back = v.toPixel(1, 1);
  close(back.x, 440);
  close(back.y, 260);
});

test("visible range", () => {
  const v = new View(800, 400, 40);
  close(v.xMin, -10);
  close(v.xMax, 10);
  close(v.yMin, -5);
  close(v.yMax, 5);
});

test("old scale presets: scale s means 1/s pixels per unit", () => {
  const v = new View();
  v.setScale(0.1);
  close(v.pxPerUnit, 10);
  v.setScale(10);
  close(v.pxPerUnit, 0.1);
  close(v.scale, 10);
  assert.deepEqual(SCALE_PRESETS, [0.1, 1, 10]);
  assert.throws(() => v.setScale(0), /positive/);
  assert.throws(() => v.setScale(NaN), /positive/);
});

test("zoomAt keeps the unit under the cursor", () => {
  const v = new View(800, 600, 40);
  v.cx = 3;
  v.cy = -2;
  const before = v.toUnit(123, 456);
  v.zoomAt(123, 456, 2.5);
  const after = v.toUnit(123, 456);
  close(before.x, after.x);
  close(before.y, after.y);
  close(v.pxPerUnit, 100);
});

test("zoom is limited and ignores bad factors", () => {
  const v = new View(800, 600, 40);
  v.zoomAt(0, 0, 1e12);
  assert.equal(v.pxPerUnit, 100000);
  v.zoomAt(0, 0, 1e-30);
  assert.equal(v.pxPerUnit, 0.01);
  v.zoomAt(0, 0, -1);
  v.zoomAt(0, 0, NaN);
  assert.equal(v.pxPerUnit, 0.01);
});

test("panBy: content follows the mouse", () => {
  const v = new View(800, 600, 40);
  const u = v.toUnit(100, 100);
  v.panBy(30, -20);
  const p = v.toPixel(u.x, u.y);
  close(p.x, 130);
  close(p.y, 80);
});

test("reset and clone", () => {
  const v = new View(800, 600, 40);
  v.panBy(50, 50);
  v.zoomAt(10, 10, 3);
  const c = v.clone();
  v.reset();
  assert.equal(v.cx, 0);
  assert.equal(v.pxPerUnit, 40);
  assert.notEqual(c.pxPerUnit, 40);
  c.cx += 1;
  assert.equal(v.cx, 0);
});
