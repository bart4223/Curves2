import test from "node:test";
import assert from "node:assert/strict";
import { checkWorkspace, checkWorkspaceValue, defaultSettings, fileKind, parseSettings, safeFileName, samples, stringifyWorkspace, MAX_WINDOWS } from "../src/core/index.ts";
import type { WorkspaceData } from "../src/core/index.ts";

const set = samples[0].set;
function ws(extra: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    format: "curves-workspace",
    version: 1,
    active: "Two",
    windows: [
      { name: "One", bounds: { x: 0, y: 0, w: 400, h: 300 }, grid: { show: true, alt: false }, set },
      { name: "Two", set: samples[1].set },
    ],
    ...extra,
  };
}

test("a valid workspace round trips", () => {
  const r = checkWorkspace(stringifyWorkspace(ws()));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.notes, []);
  assert.equal(r.workspace?.windows.length, 2);
  assert.equal(r.workspace?.active, "Two");
  assert.deepEqual(r.workspace?.windows[0].bounds, { x: 0, y: 0, w: 400, h: 300 });
});

test("errors have precise paths", () => {
  const bad = ws();
  bad.windows[1].name = "One";
  const r = checkWorkspace(JSON.stringify(bad));
  assert.ok(r.errors.some((e) => e.path === "windows[1].name" && /different/.test(e.message)));
  assert.equal(r.workspace, null);

  const noWin = checkWorkspace(JSON.stringify({ format: "curves-workspace", version: 1, windows: [] }));
  assert.ok(noWin.errors.some((e) => e.path === "windows"));

  const badSet = JSON.parse(stringifyWorkspace(ws()));
  badSet.windows[0].set.curves[0].lineSize = "x";
  const r2 = checkWorkspace(JSON.stringify(badSet));
  assert.ok(r2.errors.some((e) => e.path.startsWith("windows[0].set.curves[0]")), JSON.stringify(r2.errors));

  assert.ok(checkWorkspace("{nope").errors[0].message.includes("not valid JSON"));
  assert.ok(checkWorkspace("[]").errors.length > 0);
});

test("too many windows, small bounds, unknown active", () => {
  const many = ws();
  many.windows = Array.from({ length: MAX_WINDOWS + 1 }, (_, i) => ({ name: `W${i}`, set }));
  assert.ok(checkWorkspace(JSON.stringify(many)).errors.some((e) => e.path === "windows"));

  const small = ws({ active: "Nope" });
  small.windows[0].bounds = { x: 5, y: 6, w: 10, h: 20 };
  const r = checkWorkspace(JSON.stringify(small));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.workspace?.windows[0].bounds, { x: 5, y: 6, w: 160, h: 160 });
  assert.equal(r.workspace?.active, undefined);
  assert.ok(r.notes.some((n) => n.path === "active"));
  assert.ok(r.notes.some((n) => n.path === "windows[0].bounds"));
});

test("fileKind tells workspace from curve set", () => {
  assert.equal(fileKind(stringifyWorkspace(ws())), "workspace");
  assert.equal(fileKind(JSON.stringify(set)), "curves");
  assert.equal(fileKind("garbage"), "curves");
});

test("safeFileName keeps only safe characters", () => {
  assert.equal(safeFileName("My Curves: 1/2 & more", "x"), "My Curves 12  more");
  assert.equal(safeFileName("../..", "Fallback"), "Fallback");
  assert.equal(safeFileName("Größe é", "x"), "Größe é");
});

test("settings carry the workspace; broken workspaces are dropped", () => {
  const s = parseSettings({ layout: { control: { x: 1, y: 2, open: true } }, workspace: ws() });
  assert.equal(s?.workspace?.windows.length, 2);
  assert.equal(parseSettings({ workspace: { format: "x" } })?.workspace, null);
  assert.equal(parseSettings({})?.workspace, null);
  assert.deepEqual(checkWorkspaceValue(ws()).errors, []);
  assert.equal(defaultSettings().workspace, null);
});
