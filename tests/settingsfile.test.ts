import test from "node:test";
import assert from "node:assert/strict";
import { checkSettings, defaultSettings, isSettingsFile, mergeSettings, stringifySettings, startWorkspace, SETTINGS_FORMAT } from "../src/core/index.ts";
import type { Settings } from "../src/core/index.ts";

function sample(): Settings {
  const s = defaultSettings();
  s.app = { theme: "dark", modern: true, restore: true, anim: { from: -2, to: 3, seconds: 7, mode: "pingpong" } };
  s.layout = { control: { x: 10, y: 20, open: true }, console: { x: 0, y: 400, open: false } };
  s.workspace = startWorkspace();
  return s;
}

test("round trip keeps app, layout and workspace", () => {
  const text = stringifySettings(sample());
  assert.ok(isSettingsFile(text));
  const r = checkSettings(text);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.notes, []);
  assert.deepEqual(r.parts, ["app", "layout", "workspace"]);
  assert.deepEqual(r.settings?.app, sample().app);
  assert.deepEqual(r.settings?.layout, sample().layout);
  assert.equal(r.settings?.workspace?.windows.length, 1);
  assert.equal(stringifySettings(sample()), text, "the same settings give the same file");
});

test("a file without workspace is fine", () => {
  const s = sample();
  s.workspace = null;
  const r = checkSettings(stringifySettings(s));
  assert.deepEqual(r.parts, ["app", "layout"]);
  assert.equal(r.settings?.workspace, null);
});

test("wrong files are refused with a reason", () => {
  assert.match(checkSettings("{nope").errors[0].message, /not valid JSON/);
  assert.match(checkSettings("[]").errors[0].message, /must be an object/);
  assert.match(checkSettings('{"format":"curves-workspace","version":1}').errors[0].message, /curves-settings/);
  assert.match(checkSettings(`{"format":"${SETTINGS_FORMAT}"}`).errors[0].message, /whole number/);
  assert.match(checkSettings(`{"format":"${SETTINGS_FORMAT}","version":99,"app":{}}`).errors[0].message, /newer than this app/);
  const empty = checkSettings(`{"format":"${SETTINGS_FORMAT}","version":1}`);
  assert.match(empty.errors[0].message, /no usable settings/);
  assert.equal(empty.settings, null);
});

test("damaged parts are left out and reported, the rest stays usable", () => {
  const text = JSON.stringify({
    format: SETTINGS_FORMAT,
    version: 1,
    app: { theme: "purple", modern: "yes", restore: true, anim: { from: 1, to: 1, seconds: 3, mode: "loop" }, colour: 5 },
    layout: { control: { x: 1, y: 2, open: true }, broken: { x: "a", y: 2 } },
    workspace: { format: "curves-workspace", version: 1, windows: "none" },
  });
  const r = checkSettings(text);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.parts, ["app", "layout"]);
  assert.equal(r.settings?.workspace, null);
  assert.equal(r.settings?.app.theme, "auto");
  assert.equal(r.settings?.app.modern, false);
  assert.equal(r.settings?.app.restore, true);
  assert.equal(r.settings?.app.anim.from, -5, "from = to is refused, defaults stay");
  assert.deepEqual(Object.keys(r.settings?.layout ?? {}), ["control"]);
  const n = r.notes.join("\n");
  assert.match(n, /app\.colour: unknown/);
  assert.match(n, /app\.theme: "purple"/);
  assert.match(n, /app\.modern: must be true or false/);
  assert.match(n, /app\.anim: some values/);
  assert.match(n, /layout: 1 panel position/);
  assert.match(n, /workspace: .*left out/);
});

test("merge takes only the chosen parts", () => {
  const cur = defaultSettings();
  cur.layout = { control: { x: 5, y: 5, open: true } };
  const inc = sample();
  const onlyApp = mergeSettings(cur, inc, ["app"]);
  assert.equal(onlyApp.app.theme, "dark");
  assert.deepEqual(onlyApp.layout, cur.layout);
  assert.equal(onlyApp.workspace, null);
  const layoutAndWs = mergeSettings(cur, inc, ["layout", "workspace"]);
  assert.equal(layoutAndWs.app.theme, "auto");
  assert.deepEqual(layoutAndWs.layout, inc.layout);
  assert.equal(layoutAndWs.workspace?.windows.length, 1);
  assert.deepEqual(mergeSettings(cur, inc, []), cur);
  // the inputs are not changed
  assert.equal(cur.app.theme, "auto");
});

test("other json files are not settings files", () => {
  assert.equal(isSettingsFile('{"format":"curves-workspace"}'), false);
  assert.equal(isSettingsFile("garbage"), false);
});
