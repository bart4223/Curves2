import test from "node:test";
import assert from "node:assert/strict";
import { areasMax, areasMin, intersectAreas, normalizeAreas } from "../src/core/index.ts";

test("normalizeAreas sorts, merges and drops invalid areas", () => {
  const r = normalizeAreas([
    { min: 5, max: 8 },
    { min: -3, max: 1 },
    { min: 0, max: 2 },
    { min: 9, max: 7 },
    { min: NaN, max: 1 },
  ]);
  assert.deepEqual(r, [
    { min: -3, max: 2 },
    { min: 5, max: 8 },
  ]);
});

test("areasMin/areasMax also work for negative areas (old getMin never went below 0)", () => {
  const a = [
    { min: -400, max: -100 },
    { min: -50, max: 20 },
  ];
  assert.equal(areasMin(a), -400);
  assert.equal(areasMax(a), 20);
  assert.ok(Number.isNaN(areasMin([])));
});

test("intersectAreas cuts to a range", () => {
  const r = intersectAreas([{ min: -Infinity, max: Infinity }, ], -2, 3);
  assert.deepEqual(r, [{ min: -2, max: 3 }]);
  assert.deepEqual(intersectAreas([{ min: 10, max: 20 }], -2, 3), []);
});
