import test from "node:test";
import assert from "node:assert/strict";
import { CurveManager, defaultSettings, parseSettings, poly1 } from "../src/core/index.ts";

test("parseSettings keeps good values and drops broken ones", () => {
  const s = parseSettings({
    layout: { control: { x: 10.4, y: 20, open: true }, bad: { x: "a", y: 1 }, worse: 5, add: { x: 1, y: 2 } },
  });
  assert.deepEqual(s, {
    layout: { control: { x: 10, y: 20, open: true }, add: { x: 1, y: 2, open: false } },
    app: { theme: "auto", modern: false, restore: false },
    workspace: null,
  });
});

test("parseSettings: nothing usable gives null, empty object gives defaults", () => {
  assert.equal(parseSettings(null), null);
  assert.equal(parseSettings("x"), null);
  assert.equal(parseSettings([]), null);
  assert.deepEqual(parseSettings({}), defaultSettings());
});

test("nextColor of the manager matches the colour of the next curve", () => {
  const m = new CurveManager();
  const first = m.nextColor;
  assert.equal(m.addCurve(poly1).color, first);
  const second = m.nextColor;
  assert.notEqual(first, second);
  m.removeAll();
  assert.equal(m.addCurve(poly1).color, second);
});

test("app settings are read and default to off", () => {
  assert.deepEqual(parseSettings({ app: { modern: true, restore: "x" } })?.app, { theme: "auto", modern: true, restore: false });
  assert.deepEqual(parseSettings({})?.app, { theme: "auto", modern: false, restore: false });
});

test("theme setting accepts auto, light, dark only", () => {
  assert.equal(parseSettings({ app: { theme: "dark" } })?.app.theme, "dark");
  assert.equal(parseSettings({ app: { theme: "blue" } })?.app.theme, "auto");
});
