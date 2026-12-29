import test from "node:test";
import assert from "node:assert/strict";
import { defaultAnalysis, defaultArea, menuEntries, startWorkspace, checkWorkspaceValue, Workspace, applyTab, commands, complete, findCommand, helpText, parseLine, runLine, runScript, scan, suggestion, usage } from "../src/core/index.ts";
import type { AnalysisOptions, AreaOptions, CommandEnv, GridData } from "../src/core/index.ts";

function makeEnv(): CommandEnv & { grids: Map<string, GridData>; calls: string[]; app: Record<string, boolean>; seq: number[]; animLog: string[]; theme: { mode: "auto" | "light" | "dark"; system: boolean } } {
  const ws = new Workspace();
  const grids = new Map<string, GridData>();
  const calls: string[] = [];
  const app: Record<string, boolean> = { modern: false, restore: false };
  const seq = [0.5];
  const animLog: string[] = [];
  const analysisState = new Map<string, AnalysisOptions>();
  const compareState = new Map<string, string | null>();
  const areaState = new Map<string, AreaOptions>();
  const theme = { mode: "auto" as "auto" | "light" | "dark", system: false };
  return {
    animLog,
    getAnalysis: (w) => analysisState.get(w.id) ?? defaultAnalysis(),
    getArea: (w) => areaState.get(w.id) ?? defaultArea(),
    setArea: (w, a) => void areaState.set(w.id, { ...(areaState.get(w.id) ?? defaultArea()), ...a }),
    getCompare: (w) => compareState.get(w.id) ?? null,
    setCompare: (w, id) => void compareState.set(w.id, id),
    setAnalysis: (w, k, on) => void analysisState.set(w.id, { ...(analysisState.get(w.id) ?? defaultAnalysis()), [k]: on }),
    anim: {
      start: (f, a, b, sec, m) => (animLog.push(`start ${f} ${a} ${b} ${sec} ${m}`), "started"),
      play: (f) => (animLog.push(f ? `play ${f}` : "play"), "playing"),
      pause: (f) => (animLog.push(f ? `pause ${f}` : "pause"), "paused"),
      stop: (f) => (animLog.push(f ? `stop ${f}` : "stop"), "stopped"),
      step: (n, f) => (animLog.push(f ? `step ${n} ${f}` : `step ${n}`), "stepped"),
      remove: (f) => (animLog.push(f ? `remove ${f}` : "remove"), "removed"),
      status: () => "idle",
    },
    theme,
    workspace: ws,
    grids,
    calls,
    app,
    seq,
    getGrid: (w) => grids.get(w.id) ?? { show: true, alt: false },
    setGrid: (w, g) => void grids.set(w.id, g),
    resetAll: () => void calls.push("reset"),
    arrangeWindows: () => void calls.push("arrange"),
    panelNames: () => ["add", "curve", "manager", "editor", "console", "help"],
    setPanel: (n, m) => void calls.push(`panel ${n} ${m}`),
    getTheme: () => theme.mode,
    isDark: () => (theme.mode === "auto" ? theme.system : theme.mode === "dark"),
    setTheme: (m) => void (theme.mode = m),
    getApp: (k) => app[k],
    setApp: (k, v) => void (app[k] = v),
    clearLog: () => void calls.push("clear"),
    saveLog: async () => "saved log",
    openFile: async () => "opened",
    saveFile: async () => "saved",
    saveAll: async () => "saved all",
    saveSettings: async () => "saved settings",
    openSettings: async (parts) => `opened settings ${parts === null ? "ask" : parts === "all" ? "all" : parts.join("+")}`,
    exportImage: async (format, scale, scheme) => `exported ${format} ${scale} ${scheme}`,
    openSample: (id, asNew) => `sample ${id}${asNew ? " new" : ""}`,
    random: () => seq[0],
  };
}

test("scan: quotes keep spaces, // starts a comment", () => {
  assert.deepEqual(scan('curve.add poly1 "My curve" // x').tokens.map((t) => t.text), ["curve.add", "poly1", "My curve"]);
  assert.equal(scan("// only a comment").tokens.length, 0);
  assert.equal(scan('a "open').unclosed, true);
});

test("every command has a unique name, usage and description", () => {
  const names = commands.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
  for (const c of commands) {
    assert.match(c.name, /^[a-z]+(\.[a-z]+)?$/);
    assert.ok(c.description.length > 5, c.name);
    assert.ok(usage(c).startsWith(c.name));
  }
  const accels = commands.filter((c) => c.menu?.accel).map((c) => c.menu!.accel);
  for (const a of accels) assert.match(a!, /^[1-9]$/);
  assert.ok(helpText().includes("curve.add"));
  assert.ok(helpText("curve.param").includes("factor"));
});

test("parseLine: arity, kinds and helpful errors", () => {
  assert.equal(parseLine("   "), null);
  assert.equal(parseLine("// c"), null);
  assert.equal(parseLine("curve.add poly1")?.command.name, "curve.add");
  assert.throws(() => parseLine("curve.add"), /needs family/);
  assert.throws(() => parseLine("curve.add poly9"), /unknown curve family/);
  assert.throws(() => parseLine("curve.add poly1 a b"), /too many/);
  assert.throws(() => parseLine("view.zoom abc"), /must be a number/);
  assert.throws(() => parseLine("curve.color c1 notacolor"), /not a colour/);
  assert.throws(() => parseLine("grid.toggle maybe"), /not on or off/);
  assert.throws(() => parseLine("curv.add poly1"), /unknown command/);
  assert.throws(() => parseLine("curve.add poly1 \"x"), /quote/);
  assert.throws(() => parseLine("curve.areas c1 5..1"), /./);
  assert.ok(findCommand("CURVE.ADD"));
});

test("curve commands work on the active window", async () => {
  const env = makeEnv();
  assert.match(await runLine(env, "curve.add poly2 Parabola"), /added/);
  assert.match(await runLine(env, 'curve.add poly1 "My Line"'), /added/);
  const m = env.workspace.active.manager;
  assert.deepEqual(m.all.map((c) => c.name), ["Parabola", "My Line"]);
  assert.match(await runLine(env, "curve.param Parabola a 2.5"), /2\.50/);
  assert.equal(m.getByName("Parabola")!.getParam("a"), 2.5);
  await assert.rejects(runLine(env, "curve.param Parabola z 1"), /no factor/);
  await assert.rejects(runLine(env, "curve.param Parabola a 99"), /between/);
  await runLine(env, 'curve.color "my line" green');
  assert.equal(m.getByName("My Line")!.color, "green");
  await runLine(env, "curve.color Parabola #112233");
  assert.equal(m.getByName("Parabola")!.color, "#112233");
  await runLine(env, "curve.size Parabola 4");
  assert.equal(m.getByName("Parabola")!.lineSize, 4);
  await assert.rejects(runLine(env, "curve.size Parabola 99"), /between 1 and 20/);
  await runLine(env, "curve.areas Parabola -5..-1; 1..5");
  assert.equal(m.getByName("Parabola")!.areas.length, 2);
  await runLine(env, 'curve.rename Parabola "Wide one"');
  assert.ok(m.getByName("Wide one"));
  await runLine(env, 'curve.select "My Line"');
  assert.equal(m.currentCurve!.name, "My Line");
  await runLine(env, "curve.remove");
  assert.deepEqual(m.all.map((c) => c.name), ["Wide one"]);
  await assert.rejects(runLine(env, "curve.remove nope"), /no curve named/);
  assert.match(await runLine(env, "curve.list"), /Wide one/);
});

test("curve.random is repeatable with a fixed random source and stays in range", async () => {
  const env = makeEnv();
  env.seq[0] = 0.9;
  await runLine(env, "curve.random poly3 R");
  const c = env.workspace.active.manager.getByName("R")!;
  for (const k of ["a", "b", "c", "d"]) assert.ok(Math.abs(c.getParam(k)) <= 10);
});

test("window commands", async () => {
  const env = makeEnv();
  await runLine(env, "window.add Second");
  assert.equal(env.workspace.active.name, "Second");
  await runLine(env, "curve.add poly1 L");
  await runLine(env, "window.select Window1");
  assert.equal(env.workspace.active.manager.all.length, 0);
  await runLine(env, "window.rename Window1 First");
  assert.equal(env.workspace.getByName("First")!.id, "w1");
  await assert.rejects(runLine(env, "window.rename First Second"), /already used/);
  assert.match(await runLine(env, "window.list"), /Second/);
  await runLine(env, "window.remove Second");
  assert.equal(env.workspace.windows.length, 1);
  await assert.rejects(runLine(env, "window.remove"), /last window/);
  await assert.rejects(runLine(env, "window.select Nope"), /no window named/);
});

test("view and grid commands", async () => {
  const env = makeEnv();
  const m = env.workspace.active.manager;
  m.view.resize(800, 600);
  const before = m.view.pxPerUnit;
  await runLine(env, "view.zoom 2");
  assert.ok(Math.abs(m.view.pxPerUnit - before * 2) < 1e-9);
  await runLine(env, "view.scale 0.1");
  assert.ok(Math.abs(m.view.pxPerUnit - 10) < 1e-9);
  await runLine(env, "view.center 3 4");
  assert.deepEqual([m.view.cx, m.view.cy], [3, 4]);
  await runLine(env, "view.reset");
  assert.deepEqual([m.view.cx, m.view.cy], [0, 0]);
  await assert.rejects(runLine(env, "view.zoom -1"), /greater than 0/);
  await runLine(env, "grid.toggle");
  assert.equal(env.grids.get("w1")!.show, false);
  await runLine(env, "grid.toggle on");
  assert.equal(env.grids.get("w1")!.show, true);
  await runLine(env, "grid.alt");
  assert.equal(env.grids.get("w1")!.alt, true);
});

test("app, panel, log, file and sample commands go through the env", async () => {
  const env = makeEnv();
  await runLine(env, "app.modern");
  assert.equal(env.app.modern, true);
  await runLine(env, "app.restore on");
  assert.equal(env.app.restore, true);
  await runLine(env, "panel.show console");
  await assert.rejects(runLine(env, "panel.show nope"), /unknown panel/);
  await runLine(env, "log.clear");
  await runLine(env, "reset.all");
  assert.deepEqual(env.calls, ["panel console show", "clear", "reset"]);
  assert.equal(await runLine(env, "log.save"), "saved log");
  assert.equal(await runLine(env, "file.open"), "opened");
  assert.equal(await runLine(env, 'sample.open "01 Lines" new'), "sample 01 Lines new");
  await assert.rejects(runLine(env, "sample.open x later"), /write new/);
});

test("runScript checks everything first, then stops at the first error with its line", async () => {
  const env = makeEnv();
  const bad = await runScript(env, "curve.add poly1 A\n// c\ncurve.add poly9\ncurve.add poly1 B");
  assert.equal(bad.error?.line, 3);
  assert.equal(bad.executed, 0, "nothing ran because the check failed first");
  assert.equal(env.workspace.active.manager.all.length, 0);

  const mid = await runScript(env, "curve.add poly1 A\ncurve.remove Nope\ncurve.add poly1 B");
  assert.equal(mid.error?.line, 2);
  assert.match(mid.error!.message, /no curve named/);
  assert.equal(mid.executed, 1);
  assert.deepEqual(env.workspace.active.manager.all.map((c) => c.name), ["A"]);

  const good = await runScript(env, "  curve.add poly2 P // parabola\n\nview.zoom 2\n");
  assert.equal(good.error, undefined);
  assert.equal(good.executed, 2);
});

test("completion: command names, parameters, quoting, Tab and grey suggestion", async () => {
  const env = makeEnv();
  await runLine(env, 'curve.add poly1 "My Line"');
  await runLine(env, "curve.add poly2 Parabola");

  let c = complete(env, "cu");
  assert.ok(c.candidates.every((s) => s.startsWith("curve.")));
  assert.equal(applyTab("cu", c), "curve.");
  assert.equal(suggestion("cu", c), c.candidates[0].slice(2));

  c = complete(env, "curve.ad");
  assert.deepEqual(c.candidates, ["curve.add"]);
  assert.equal(applyTab("curve.ad", c), "curve.add ");

  c = complete(env, "curve.add ");
  assert.deepEqual(c.candidates, ["poly1", "poly2", "poly3", "sin", "cos", "exp", "ln", "inv", "abs", "circle", "ellipse", "lissajous", "spiral", "cardioid", "rose"]);
  c = complete(env, "curve.add poly");
  assert.equal(applyTab("curve.add poly", c), null, "nothing more in common");

  c = complete(env, "curve.color M");
  assert.deepEqual(c.candidates, ['"My Line"']);
  assert.equal(applyTab("curve.color M", c), 'curve.color "My Line" ');

  c = complete(env, "curve.color Parabola g");
  assert.deepEqual(c.candidates, ["green", "gray"]);
  c = complete(env, "curve.param Parabola ");
  assert.deepEqual(c.candidates, ["a", "b", "c"]);
  c = complete(env, "grid.toggle o");
  assert.deepEqual(c.candidates, ["on", "off"]);
  c = complete(env, "window.select W");
  assert.deepEqual(c.candidates, ["Window1"]);
  assert.deepEqual(complete(env, "view.zoom ").candidates, []);
  assert.deepEqual(complete(env, "nothing.here ").candidates, []);
  assert.deepEqual(complete(env, "curve.add poly1 a b c ").candidates, []);
  assert.deepEqual(complete(env, "// comment").candidates, []);
});

test("menu entries come from the table: valid lines, unique Cmd+1..9", () => {
  const entries = menuEntries();
  const accels = entries.filter((e) => e.accel).map((e) => e.accel);
  assert.equal(new Set(accels).size, accels.length);
  for (const a of accels) assert.match(a!, /^[1-9]$/);
  for (const e of entries) assert.ok(parseLine(e.line), e.line);
  assert.deepEqual(new Set(entries.map((e) => e.group)), new Set(["File", "View", "Window"]));
});

test("startWorkspace is a valid workspace with the two start curves", () => {
  const w = startWorkspace();
  assert.deepEqual(checkWorkspaceValue(w).errors, []);
  assert.deepEqual(w.windows[0].set.curves.map((c) => c.name), ["Parabola", "Line"]);
});

test("app.dark: dark, light, auto, toggle flips what is shown", async () => {
  const env = makeEnv();
  await runLine(env, "app.dark dark");
  assert.equal(env.theme.mode, "dark");
  await runLine(env, "app.dark toggle");
  assert.equal(env.theme.mode, "light");
  await runLine(env, "app.dark");
  assert.equal(env.theme.mode, "dark");
  await runLine(env, "app.dark off");
  assert.equal(env.theme.mode, "light");
  await runLine(env, "app.dark auto");
  assert.equal(env.theme.mode, "auto");
  env.theme.system = true; // auto and the system is dark: toggle goes to light
  await runLine(env, "app.dark toggle");
  assert.equal(env.theme.mode, "light");
  await assert.rejects(runLine(env, "app.dark blue"), /not dark, light, auto or toggle/);
  assert.deepEqual(complete(env, "app.dark ").candidates, ["dark", "light", "auto", "toggle"]);
});

test("window.arrange tiles the windows", async () => {
  const env = makeEnv();
  assert.match(await runLine(env, "window.arrange"), /arranged/);
  assert.deepEqual(env.calls.slice(-1), ["arrange"]);
});

test("curve.add takes an own formula in quotes", async () => {
  const env = makeEnv();
  assert.match(await runLine(env, 'curve.add "formula:a*sin(b*x)" Wave'), /Wave/);
  assert.equal(env.workspace.active.manager.all[0].definition.id, "formula:a*sin(b*x)");
  await assert.rejects(runLine(env, 'curve.add "formula:2+"'), /own formula is wrong/);
  await runLine(env, "curve.param Wave b 3");
});

test("anim commands pass numbers and modes on, and check them", async () => {
  const env = makeEnv();
  await runLine(env, "anim.start a -2 2");
  await runLine(env, "anim.start b 0 5 2.5 pingpong");
  await runLine(env, "anim.step");
  await runLine(env, "anim.step -3");
  await runLine(env, "anim.play");
  await runLine(env, "anim.pause");
  await runLine(env, "anim.stop");
  await runLine(env, "anim.play b");
  await runLine(env, "anim.stop a");
  await runLine(env, "anim.step 2 b");
  await runLine(env, "anim.remove");
  await runLine(env, "anim.remove c");
  assert.deepEqual(env.animLog, ["start a -2 2 4 loop", "start b 0 5 2.5 pingpong", "step 1", "step -3", "play", "pause", "stop", "play b", "stop a", "step 2 b", "remove", "remove c"]);
  await assert.rejects(runLine(env, "anim.play 12"), /not a factor name/);
  await assert.rejects(runLine(env, "anim.start a -2 2 4 sideways"), /not loop, pingpong, once/);
  await assert.rejects(runLine(env, "anim.start a x 2"), /number/);
  assert.deepEqual(complete(env, "anim.start a 0 1 2 ").candidates, ["loop", "pingpong", "once"]);
  assert.ok(commands.some((c) => c.name === "anim.start"));
});

test("analysis commands", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  assert.match(String(await run("curve.add poly2 P")), /./);
  const m = env.workspace.active.manager;
  m.setCurveParam(m.currentCurve!, "a", 1);
  m.setCurveParam(m.currentCurve!, "b", 0);
  m.setCurveParam(m.currentCurve!, "c", -4);
  assert.equal(await run("analysis.roots on"), "roots on");
  assert.equal(await run("analysis.roots"), "roots off");
  assert.equal(await run("analysis.tangent on"), "tangent on");
  assert.equal(env.getAnalysis(env.workspace.active).tangent, true);
  const list = String(await run("analysis.list"));
  assert.match(list, /roots: -2, 2/);
  assert.match(list, /min at 0 \/ -4/);
  assert.match(String(await run("analysis.at 3")), /y = 5, slope 6, tangent y = 6·x − 13/);
  await assert.rejects(() => run("analysis.at x"), /must be a number/);
  assert.ok(findCommand("analysis.derivative"));
});

test("analysis.area gives the integral, poles give no number, between needs a compare curve", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  await run("curve.add poly2 P");
  const m = env.workspace.active.manager;
  m.setCurveParam(m.currentCurve!, "a", 1);
  m.setCurveParam(m.currentCurve!, "b", 0);
  m.setCurveParam(m.currentCurve!, "c", 0);
  const out = String(await run("analysis.area 0 3"));
  assert.match(out, /x from 0 to 3: integral 9, area 9 \(above 9, below 0\)/);
  assert.equal(env.getAnalysis(env.workspace.active).integral, true);
  assert.deepEqual(env.getArea(env.workspace.active), { from: 0, to: 3, between: false });
  assert.match(String(await run("analysis.area 3 0")), /integral -9/);
  await assert.rejects(() => run("analysis.area 1"), /both limits/);
  assert.match(String(await run("analysis.area")), /x from -?[\d.]+ to [\d.]+: integral/);
  assert.equal(env.getArea(env.workspace.active).from, null);
  assert.match(String(await run("analysis.between on")), /pick a compare curve/);
  assert.equal(env.getArea(env.workspace.active).between, true);
  assert.equal(await run("analysis.integral off"), "integral off");
  await run("curve.add inv R");
  await run("curve.select R");
  assert.match(String(await run("analysis.between off")), /off/);
  assert.match(String(await run("analysis.area -1 1")), /no value: /);
});

test("curve.formula edits an own formula and refuses families", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  await run('curve.add "formula:a*x+b" F');
  assert.match(await run("curve.formula F a*sin(x) + c"), /F/);
  assert.equal(env.workspace.active.manager.currentCurve!.definition.id, "formula:a*sin(x) + c");
  await assert.rejects(() => run("curve.formula F a*"), /position/);
  await run("curve.add poly1 L");
  await assert.rejects(() => run("curve.formula L x"), /only own formulas/);
});

test("history and compare commands", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  await run("curve.add poly1 A");
  await run("curve.add poly2 B");
  await run("curve.param B a 1");
  await run("curve.param B b 0");
  await run("curve.param B c 0");
  await run("curve.param A a 1");
  await run("curve.param A b 0");
  await run("curve.param A a 3");
  await run("curve.param A b 2");
  assert.match(await run("history.undo"), /undone 1 step: A b = 0/);
  assert.match(await run("history.redo"), /redone 1 step: A b = 2/);
  assert.match(await run("history.undo 2"), /undone 2 steps: A a = 1/);
  assert.equal(await run("history.undo 0").catch((e: Error) => e.message), "count must be from 1 to 100");
  await run("history.redo 100");
  assert.equal(await run("history.redo"), "nothing to redo");
  // compare: 3x + 2 against x²
  await run("curve.select A");
  const msg = await run("analysis.compare B");
  assert.match(msg, /x = -0\.561553 .*x = 3\.56155/);
  assert.match(await run("analysis.list"), /with B: -0\.561553 \/ 0\.315342; 3\.56155 \/ 12\.6847/);
  assert.equal(await run("analysis.difference on"), "difference on");
  assert.equal(await run("analysis.compare"), "comparison off");
  await assert.rejects(() => run("analysis.compare A"), /another curve/);
});

test("export commands", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  assert.equal(await run("file.png"), "exported png 1 screen");
  assert.equal(await run("file.png 2 dark"), "exported png 2 dark");
  assert.equal(await run("file.svg light"), "exported svg 1 light");
  await assert.rejects(() => run("file.png 5"), /scale must be from 1 to 4/);
  await assert.rejects(() => run("file.png 2 blue"), /not screen, light, dark/);
  await assert.rejects(() => run("file.svg 2"), /not screen, light, dark/);
});

test("settings commands", async () => {
  const env = makeEnv();
  const run = (l: string) => runLine(env, l);
  assert.equal(await run("settings.save"), "saved settings");
  assert.equal(await run("settings.open"), "opened settings ask");
  assert.equal(await run("settings.open all"), "opened settings all");
  assert.equal(await run("settings.open app"), "opened settings app");
  assert.equal(await run("settings.open APP,layout"), "opened settings app+layout");
  assert.equal(await run("settings.open app,app"), "opened settings app");
  await assert.rejects(() => run("settings.open colours"), /"colours" is not all, app, layout, workspace/);
});
