// Entry point: builds the manager, the graph window and the panels.
import { CurveManager, defaultSettings, poly1, poly2 } from "./core/index.ts";
import { setupAddPanel } from "./ui/add.ts";
import { setupControl } from "./ui/control.ts";
import { setupCurvePanel } from "./ui/curveprops.ts";
import { setupEditor } from "./ui/editor.ts";
import { setupHelpPanel } from "./ui/help.ts";
import { setupManagerPanel } from "./ui/managerprops.ts";
import { PanelHost } from "./ui/panels.ts";
import { SettingsStore } from "./ui/storage.ts";
import { createStage } from "./ui/stage.ts";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

const manager = new CurveManager();
const stage = createStage(manager, $("stage"), $<HTMLCanvasElement>("layerGrid"), $<HTMLCanvasElement>("layerCurves"), $<HTMLCanvasElement>("layerTop"));
const host = new PanelHost($("panels"));

host.add({ id: "control", title: "Curves", width: 830, anchor: "left", x: 12, y: 12 });
host.add({ id: "add", title: "Add curve", width: 300, anchor: "left", x: 12, y: 120 });
host.add({ id: "curve", title: "Curve", width: 300, anchor: "right", x: 12, y: 12 });
host.add({ id: "manager", title: "Properties", width: 280, anchor: "right", x: 12, y: 360 });
host.add({ id: "editor", title: "Editor", width: 560, anchor: "left", x: 330, y: 120 });
host.add({ id: "help", title: "Help", width: 340, anchor: "left", x: 12, y: 120 });

setupAddPanel(host.get("add"), manager, stage);
setupCurvePanel(host.get("curve"), manager);
setupManagerPanel(host.get("manager"), manager, stage);
setupHelpPanel(host.get("help"));
const editor = setupEditor(host.get("editor"), manager);
setupControl(host, manager, editor);

// settings: panel positions and grid options, saved per viewer
const store = new SettingsStore();
const snapshot = () => ({ layout: host.layout(), grid: stage.getGrid() });
host.onLayoutChange = () => store.save(snapshot());
stage.onGridChange(() => store.save(snapshot()));
addEventListener("pagehide", () => store.flush());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") store.flush();
});

host.get("control").show();
void store.load().then((s) => {
  const settings = s ?? defaultSettings();
  stage.setGrid(settings.grid.show, settings.grid.alt);
  host.applyLayout(settings.layout);
  host.get("control").show();
  if (manager.all.length === 0 && !s) {
    manager.addCurve(poly2, "Parabola");
    manager.addCurve(poly1, "Line", { a: 0.5, b: 1 });
  }
  document.documentElement.dataset.ready = "1";
});

(window as unknown as Record<string, unknown>).__curves = { manager, stage, host, editor, store };
