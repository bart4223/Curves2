// Manager properties: line size for all curves, grid, scale presets and view reset.
import type { CurveManager } from "../core/index.ts";
import type { ThemeMode } from "../core/index.ts";
import { SCALE_PRESETS } from "../core/index.ts";
import { h } from "./dom.ts";
import type { Panel } from "./panels.ts";
import type { Stage } from "./stage.ts";
import type { AppState } from "./appstate.ts";
import type { SettingsIo } from "./settingsio.ts";

export function setupManagerPanel(panel: Panel, manager: CurveManager, stage: Stage, app: AppState, resetAll: () => void, settings: SettingsIo, say: (text: string) => void): void {
  const lineSize = h("select", { title: "Line size of all curves" }, ...[1, 2, 3, 4, 5].map((n) => h("option", { value: String(n) }, String(n))));
  lineSize.addEventListener("change", () => manager.setAllLineSize(Number(lineSize.value)));
  const grid = h("input", { type: "checkbox", id: "mgrGrid" });
  const alt = h("input", { type: "checkbox", id: "mgrAlt" });
  const onGrid = () => stage.setGrid(grid.checked, alt.checked);
  grid.addEventListener("change", onGrid);
  alt.addEventListener("change", onGrid);
  const scale = h(
    "select",
    { title: "Scale: units per pixel" },
    ...SCALE_PRESETS.map((s) => h("option", { value: String(s) }, `${s}  (${1 / s} px per unit)`)),
    h("option", { value: "custom", disabled: true }, "custom"),
  );
  scale.addEventListener("change", () => {
    if (scale.value !== "custom") manager.setScale(Number(scale.value));
  });

  function sync(): void {
    const g = stage.getGrid();
    grid.checked = g.show;
    alt.checked = g.alt;
    const v = manager.view;
    const preset = SCALE_PRESETS.find((s) => Math.abs(v.scale - s) < 1e-9 * s);
    scale.value = preset === undefined ? "custom" : String(preset);
    const size = String(manager.allLineSize);
    if (Array.from(lineSize.options).some((o) => o.value === size)) lineSize.value = size;
  }

  panel.body.append(
    h("div", { class: "field" }, h("label", {}, "Line size"), lineSize),
    h("div", { class: "field" }, h("label", { for: "mgrGrid" }, "Grid"), grid),
    h("div", { class: "field" }, h("label", { for: "mgrAlt" }, "Alternate grid colour"), alt),
    h("div", { class: "field" }, h("label", {}, "Scale"), scale),
    h("div", { class: "buttons" }, h("button", { onclick: () => manager.resetView(), title: "Back to the start view (also double click)" }, "Reset view")),
  );
  const theme = h("select", { title: "Colour scheme" }, ...[["auto", "Auto (system)"], ["light", "Light"], ["dark", "Dark"]].map(([v, t]) => h("option", { value: v }, t)));
  theme.addEventListener("change", () => app.setTheme(theme.value as ThemeMode));
  const modern = h("input", { type: "checkbox", id: "appModern" });
  const restore = h("input", { type: "checkbox", id: "appRestore" });
  modern.addEventListener("change", () => app.set("modern", modern.checked));
  restore.addEventListener("change", () => app.set("restore", restore.checked));
  const syncApp = () => {
    theme.value = app.theme;
    modern.checked = app.modern;
    restore.checked = app.restore;
  };
  app.onChange(syncApp);
  syncApp();
  panel.body.append(
    h("h4", {}, "App"),
    h("div", { class: "field" }, h("label", {}, "Colour scheme"), theme),
    h("div", { class: "field" }, h("label", { for: "appModern", title: "A softer look with rounded corners" }, "Modern look"), modern),
    h("div", { class: "field" }, h("label", { for: "appRestore", title: "Start with the windows and curves of the last session" }, "Restore on start"), restore),
    h("div", { class: "buttons" }, h("button", { onclick: resetAll, title: "Close all windows and start again with one window and two curves" }, "Reset all")),
    h("div", { class: "buttons" },
      h("button", { id: "settingsSave", title: "Save app switches, panel positions and all windows as a file (console: settings.save)", onclick: async () => say(await settings.save()) }, "Save settings…"),
      h("button", { id: "settingsOpen", title: "Take over parts of a settings file (console: settings.open [all|app|layout|workspace])", onclick: async () => { const m = await settings.open(null); if (m) say(m); } }, "Open settings…")),
  );
  manager.addListener({ viewChanged: sync, curveChanged: sync });
  stage.onGridChange(sync);
  panel.onShow = sync;
  sync();
}
