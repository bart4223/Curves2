// Entry point: builds the workspace (graph windows) and the panels.
import { applyCurveSet, defaultSettings, safeFileName, startWorkspace, Workspace } from "./core/index.ts";
import { AppState } from "./ui/appstate.ts";
import { createEnv } from "./ui/appenv.ts";
import { setupConsole } from "./ui/console.ts";
import { setupDesktop } from "./ui/desktop.ts";
import { createFileActions } from "./ui/fileactions.ts";
import { createSettingsIo } from "./ui/settingsio.ts";
import { setupAnalysisPanel } from "./ui/analysispanel.ts";
import { AnimationUi, setupAnimationPanel } from "./ui/animation.ts";
import { setupAddPanel } from "./ui/add.ts";
import { createActive } from "./ui/active.ts";
import { describeStep, setupControl } from "./ui/control.ts";
import { setupCurvePanel } from "./ui/curveprops.ts";
import { setupEditor } from "./ui/editor.ts";
import { setupHelpPanel } from "./ui/help.ts";
import { setupManagerPanel } from "./ui/managerprops.ts";
import { PanelHost } from "./ui/panels.ts";
import { SettingsStore } from "./ui/storage.ts";
import { WindowsUi } from "./ui/windows.ts";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

const ws = new Workspace();
const windows = new WindowsUi($("windows"), ws);
// the panels always talk to the active window through these two
const active = createActive(ws, (w) => windows.of(w).stage);
const { manager, stage } = active;
const host = new PanelHost($("panels"));

host.add({ id: "control", title: "Curves", width: 0, anchor: "left", x: 0, y: 0, dock: "top" });
host.add({ id: "add", title: "Add curve", width: 300, anchor: "left", x: 12, y: 170 });
host.add({ id: "curve", title: "Curve", width: 300, anchor: "right", x: 12, y: 36 });
host.add({ id: "manager", title: "Properties", width: 280, anchor: "right", x: 12, y: 380 });
host.add({ id: "editor", title: "Editor", width: 560, anchor: "left", x: 330, y: 170 });
host.add({ id: "console", title: "Console", width: 0, anchor: "left", x: 0, y: 0, dock: "bottom", height: 260 });
host.add({ id: "animation", title: "Animation", width: 300, anchor: "left", x: 12, y: 330 });
host.add({ id: "analysis", title: "Analysis", width: 300, anchor: "left", x: 12, y: 330 });
host.add({ id: "help", title: "Help", width: 340, anchor: "left", x: 12, y: 170 });

const app = new AppState();
setupAddPanel(host.get("add"), manager, stage);
setupCurvePanel(host.get("curve"), manager);
setupHelpPanel(host.get("help"));
const editor = setupEditor(host.get("editor"), manager, () => safeFileName(ws.active.name, "Curves"));
const files = createFileActions(windows, manager, editor);
const cons = setupConsole(host.get("console"));
setupAnalysisPanel(host.get("analysis"), manager, stage, active.onSwitch);
const animUi = new AnimationUi(ws);
setupAnimationPanel(host.get("animation"), animUi, manager, app);
const settingsIo = createSettingsIo(windows, host, app, editor, () => save());
const env = createEnv(windows, host, app, cons, files, animUi.control, settingsIo);
cons.setEnv(env);
const resetAll = () => void cons.exec("reset.all");
windows.onMessage = setupControl(host, manager, windows, files);
setupManagerPanel(host.get("manager"), manager, stage, app, resetAll, settingsIo, (m) => windows.onMessage?.(m));

// switching the window: the open Add preview goes away, the editor shows the new window's curves
active.onSwitch(() => {
  host.get("add").hide();
  editor.refresh();
});

// settings: panel positions and the whole workspace, saved per viewer
const store = new SettingsStore();
const snapshot = () => ({ layout: host.layout(), app: app.snapshot(), workspace: windows.toData() });
// the snapshot is taken after the current change is complete (windows may be replaced in several steps)
let savePending = false;
const save = () => {
  if (savePending) return;
  savePending = true;
  queueMicrotask(() => {
    savePending = false;
    store.save(snapshot());
  });
};
host.onLayoutChange = save;
windows.onChange = save;
active.onAnyChange(save);
app.onChange(save);
addEventListener("pagehide", () => store.flush());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") store.flush();
});

// Ctrl/Cmd+Z takes back the last factor change, with Shift (or Ctrl+Y) it does it again; text fields keep their own undo
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  const k = e.key.toLowerCase();
  if (k !== "z" && k !== "y") return;
  e.preventDefault();
  const redo = k === "y" || e.shiftKey;
  const r = redo ? manager.redo() : manager.undo();
  windows.onMessage?.(describeStep(r, redo ? "redone" : "undone", redo ? "nothing to redo" : "nothing to undo"));
});

host.get("control").show();
void store.load().then((s) => {
  const settings = s ?? defaultSettings();
  app.load(settings.app.modern, settings.app.restore, settings.app.theme, settings.app.anim);
  host.applyLayout(settings.layout);
  host.get("control").show();
  // fresh start (one window, Parabola and Line) unless "Restore on start" is on
  if (settings.app.restore && settings.workspace) windows.applyWorkspace(settings.workspace);
  else applyCurveSet(manager, startWorkspace().windows[0].set); // the one window that already exists
  editor.refresh();
  document.documentElement.dataset.ready = "1";
  void setupDesktop(cons, app);
});

(window as unknown as Record<string, unknown>).__curves = { manager, stage, host, editor, store, ws, windows, active, app, cons, env, animUi };
