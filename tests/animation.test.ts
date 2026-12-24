import test from "node:test";
import assert from "node:assert/strict";
import { Animator, animFraction, checkAnimConfig, STEP_FRACTION } from "../src/core/index.ts";
import type { AnimConfig } from "../src/core/index.ts";

const cfg = (over: Partial<AnimConfig> = {}): AnimConfig => ({ factor: "a", from: -2, to: 2, seconds: 4, mode: "loop", ...over });
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test("fractions: loop wraps, ping-pong turns around, once stops", () => {
  close(animFraction("loop", 0.25), 0.25);
  close(animFraction("loop", 1.25), 0.25);
  close(animFraction("loop", 1), 0);
  close(animFraction("pingpong", 0.5), 0.5);
  close(animFraction("pingpong", 1.5), 0.5);
  close(animFraction("pingpong", 2), 0);
  close(animFraction("pingpong", 1), 1);
  close(animFraction("once", 3), 1);
  close(animFraction("once", -1), 0);
});

test("tick moves with the time that passed", () => {
  const a = new Animator(cfg());
  assert.equal(a.tick(1), null, "nothing happens while paused");
  a.play();
  close(a.tick(1)!, -1); // a quarter of 4 seconds
  close(a.tick(1)!, 0);
  close(a.tick(2)!, -2); // full pass, loops back to the start
  close(a.tick(0)!, -2);
});

test("ping-pong goes back after the end", () => {
  const a = new Animator(cfg({ mode: "pingpong" }));
  a.play();
  close(a.tick(4)!, 2);
  close(a.tick(1)!, 1);
  close(a.tick(3)!, -2);
});

test("once stops at the end and plays again from the start", () => {
  const a = new Animator(cfg({ mode: "once" }));
  a.play();
  close(a.tick(10)!, 2);
  assert.equal(a.playing, false);
  assert.equal(a.finished, true);
  a.play();
  assert.equal(a.playing, true);
  close(a.value, -2);
});

test("pause keeps the value, stop goes back, step moves and pauses", () => {
  const a = new Animator(cfg());
  a.play();
  a.tick(2);
  a.pause();
  close(a.value, 0);
  assert.equal(a.tick(5), null);
  close(a.value, 0);
  a.step(1);
  close(a.value, 0 + 4 * STEP_FRACTION);
  a.step(-2);
  close(a.value, -4 * STEP_FRACTION);
  assert.equal(a.playing, false);
  a.stop();
  close(a.value, -2);
  a.step(-1); // back from the start wraps to the end side
  assert.ok(a.value > 1.5 && a.value < 2);
  const o = new Animator(cfg({ mode: "once" }));
  o.step(-5);
  close(o.value, -2);
  o.step(100);
  close(o.value, 2);
});

test("settings are checked", () => {
  assert.equal(checkAnimConfig(cfg()), null);
  assert.match(checkAnimConfig(cfg({ factor: "ab" }))!, /one letter/);
  assert.match(checkAnimConfig(cfg({ from: 1, to: 1 }))!, /differ/);
  assert.match(checkAnimConfig(cfg({ seconds: 0 }))!, /seconds/);
  assert.match(checkAnimConfig(cfg({ seconds: NaN }))!, /seconds/);
  assert.match(checkAnimConfig(cfg({ from: NaN }))!, /numbers/);
  assert.throws(() => new Animator(cfg({ seconds: -1 })));
  const a = new Animator(cfg());
  a.play();
  a.tick(1);
  a.configure(cfg({ to: 10 }));
  close(a.progress, 0);
});

test("update keeps progress and play state, so changes apply at once", () => {
  const a = new Animator({ factor: "a", from: 0, to: 10, seconds: 10, mode: "loop" });
  a.play();
  a.tick(5); // half way
  assert.equal(a.value, 5);
  a.update({ factor: "a", from: 0, to: 20, seconds: 10, mode: "loop" });
  assert.equal(a.value, 10);
  assert.ok(a.playing);
  a.update({ factor: "a", from: 0, to: 20, seconds: 2, mode: "loop" }); // faster: same position, runs faster
  assert.equal(a.value, 10);
  a.tick(0.5);
  assert.equal(a.value, 15);
  assert.throws(() => a.update({ factor: "a", from: 1, to: 1, seconds: 2, mode: "loop" }));
  assert.equal(a.value, 15); // an invalid change changes nothing
  a.tick(1.5); // 1.5 passes
  a.update({ factor: "a", from: 0, to: 20, seconds: 2, mode: "once" });
  assert.ok(a.progress <= 1);
});
