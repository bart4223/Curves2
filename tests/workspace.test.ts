import test from "node:test";
import assert from "node:assert/strict";
import { MAX_WINDOWS, Workspace, poly1 } from "../src/core/index.ts";

test("a workspace starts with one active window", () => {
  const ws = new Workspace();
  assert.equal(ws.windows.length, 1);
  assert.equal(ws.active.name, "Window1");
  assert.equal(ws.active.id, "w1");
});

test("add makes the new window active, names are unique", () => {
  const ws = new Workspace();
  const w = ws.add();
  assert.equal(w.name, "Window2");
  assert.equal(ws.active, w);
  assert.throws(() => ws.add("Window1"), /already used/);
  assert.throws(() => ws.add("  "), /needs a name/);
  assert.equal(ws.uniqueName("Window1"), "Window1 2");
  assert.equal(ws.uniqueName("Free"), "Free");
});

test("windows have independent managers", () => {
  const ws = new Workspace();
  const a = ws.active;
  const b = ws.add();
  a.manager.addCurve(poly1);
  b.manager.zoomAt(0, 0, 2);
  assert.equal(a.manager.all.length, 1);
  assert.equal(b.manager.all.length, 0);
  assert.notEqual(a.manager.view.pxPerUnit, b.manager.view.pxPerUnit);
});

test("remove: neighbour becomes active, the last window stays", () => {
  const ws = new Workspace();
  const a = ws.active;
  const b = ws.add();
  const c = ws.add();
  ws.setActive(b);
  ws.remove(b);
  assert.equal(ws.active, c);
  ws.remove(c);
  assert.equal(ws.active, a);
  assert.throws(() => ws.remove(a), /last window/);
});

test("rename and move", () => {
  const ws = new Workspace();
  const a = ws.active;
  const b = ws.add("B");
  ws.rename(a, "First");
  assert.equal(ws.getByName("First"), a);
  assert.throws(() => ws.rename(a, "B"), /already used/);
  ws.rename(a, "First"); // same name is fine
  ws.move(b, 0);
  assert.deepEqual(ws.windows.map((w) => w.name), ["B", "First"]);
});

test("listeners get the events", () => {
  const ws = new Workspace();
  const log: string[] = [];
  ws.addListener({
    windowAdded: (w) => log.push(`add ${w.name}`),
    windowRemoved: (w) => log.push(`remove ${w.name}`),
    windowRenamed: (w) => log.push(`rename ${w.name}`),
    activeChanged: (w) => log.push(`active ${w.name}`),
  });
  const b = ws.add();
  ws.rename(b, "X");
  ws.remove(b);
  assert.deepEqual(log, ["add Window2", "active Window2", "rename X", "remove X", "active Window1"]);
});

test("limit of windows", () => {
  const ws = new Workspace();
  for (let i = 1; i < MAX_WINDOWS; i++) ws.add();
  assert.throws(() => ws.add(), /at most/);
});

test("replaceAll: new managers, new windows are announced before old ones go", () => {
  const ws = new Workspace();
  const old = ws.active;
  const log: string[] = [];
  ws.addListener({
    windowAdded: (w) => log.push(`add ${w.name}`),
    windowRemoved: (w) => log.push(`remove ${w.name}`),
    activeChanged: (w) => log.push(`active ${w.name}`),
  });
  const fresh = ws.replaceAll(["Window1", "Other"]);
  assert.equal(ws.windows.length, 2);
  assert.notEqual(fresh[0], old);
  assert.equal(ws.active, fresh[0]);
  assert.deepEqual(log, ["add Window1", "add Other", "remove Window1", "active Window1"]);
  assert.throws(() => ws.replaceAll([]), /1 to/);
  assert.throws(() => ws.replaceAll(["A", "A"]), /different/);
});
