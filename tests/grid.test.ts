import test from "node:test";
import assert from "node:assert/strict";
import { axisTicks, formatTick, niceStep, positionDecimals } from "../src/core/index.ts";

test("niceStep picks 1, 2 or 5 times a power of ten with at least minPx", () => {
  assert.equal(niceStep(40), 1); // 25/40 = 0.625 -> 1 (40 px)
  assert.equal(niceStep(100), 0.5); // 0.25 -> 0.5
  assert.equal(niceStep(1000), 0.05); // 0.025 -> 0.05
  assert.equal(niceStep(1), 50); // 25 -> 50
  assert.equal(niceStep(0.01), 5000);
  assert.equal(niceStep(10), 5); // 2.5 -> 5
  assert.equal(niceStep(25), 1); // exactly 1 unit
  assert.equal(niceStep(12.5), 2); // exactly 2 units
});

test("niceStep always gives at least minPx and at most 2.5 times that", () => {
  for (let p = 0.01; p <= 100000; p *= 1.37) {
    const px = niceStep(p) * p;
    assert.ok(px >= 25 - 1e-6, `${p}: ${px}`);
    assert.ok(px <= 62.5 + 1e-6, `${p}: ${px}`);
  }
});

test("axisTicks covers the range, indices and long ticks", () => {
  const t = axisTicks(-10, 10, 40);
  assert.equal(t.step, 1);
  assert.equal(t.ticks.length, 21);
  assert.equal(t.ticks[0].value, -10);
  assert.equal(t.ticks[20].value, 10);
  const zero = t.ticks.find((k) => k.value === 0)!;
  assert.equal(zero.n, 0);
  assert.ok(zero.long);
  assert.ok(!t.ticks.find((k) => k.value === 1)!.long);
});

test("labels: every tick when there is room, every second otherwise", () => {
  const wide = axisTicks(-10, 10, 40); // 40 px apart -> long ticks only
  assert.ok(wide.ticks.filter((k) => k.labeled).every((k) => k.long));
  const roomy = axisTicks(-1, 1, 100); // step 0.5 = 50 px -> all labelled
  assert.ok(roomy.ticks.every((k) => k.labeled));
});

test("axisTicks handles offset ranges and avoids float noise", () => {
  const t = axisTicks(0.05, 0.45, 1000);
  assert.deepEqual(t.ticks.map((k) => k.value), [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45]);
});

test("axisTicks returns nothing for an empty or absurd range", () => {
  assert.deepEqual(axisTicks(0.2, 0.3, 1).ticks, []); // step 50, no multiple inside
  assert.deepEqual(axisTicks(-1e9, 1e9, 40).ticks, []);
});

test("formatTick: decimals follow the step, no negative zero", () => {
  assert.equal(formatTick(3, 1), "3");
  assert.equal(formatTick(0.5, 0.5), "0.5");
  assert.equal(formatTick(0.05, 0.05), "0.05");
  assert.equal(formatTick(1500, 500), "1500");
  assert.equal(formatTick(-0, 1), "0");
  assert.equal(formatTick(-0.0001, 1), "0");
  assert.equal(formatTick(-2, 1), "-2");
});

test("positionDecimals: one pixel stays visible", () => {
  assert.equal(positionDecimals(1), 0);
  assert.equal(positionDecimals(0.1), 0);
  assert.equal(positionDecimals(10), 1);
  assert.equal(positionDecimals(40), 2);
  assert.equal(positionDecimals(1000), 3);
  assert.equal(positionDecimals(1e5), 5);
});
