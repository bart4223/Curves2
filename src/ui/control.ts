// Control panel: the main buttons. First row works on curves, second row on windows and files.
import type { CurveManager } from "../core/index.ts";
import { samples } from "../core/index.ts";
import { clear, h } from "./dom.ts";
import type { FileActions } from "./fileactions.ts";
import { getDownloads } from "./fileio.ts";
import type { PanelHost } from "./panels.ts";
import type { WindowsUi } from "./windows.ts";

/** Text for the message line after an undo or redo. */
export function describeStep(r: { curve: { name: string }; factor: string; value: number } | null, did: string, none: string): string {
  return r ? `${did}: ${r.curve.name} ${r.factor} = ${Number(r.value.toPrecision(6))}` : none;
}

export function setupControl(host: PanelHost, manager: CurveManager, windows: WindowsUi, files: FileActions): (text: string) => void {
  const panel = host.get("control");
  const ws = windows.ws;
  const combo = h("select", { class: "combo", title: "Current curve" });
  combo.addEventListener("change", () => manager.setCurrentCurveById(combo.value));
  const winCombo = h("select", { class: "combo", title: "Active window" });
  winCombo.addEventListener("change", () => ws.setActiveById(winCombo.value));
  const message = h("span", { class: "msg" });

  let timer: ReturnType<typeof setTimeout> | undefined;
  function say(t: string): void {
    message.textContent = t;
    clearTimeout(timer);
    timer = setTimeout(() => (message.textContent = ""), 6000);
  }

  const show = (id: string) => () => host.get(id).toggle();

  const saveBtn = h("button", { title: "Save the curves of the active window as a JSON file", onclick: async () => say(await files.save()) }, "Save");
  const pngBtn = h("button", { title: "Save the visible part of the active window as a PNG picture (console: file.png [scale] [colours])", onclick: async () => say(await files.exportImage("png", 1, "screen")) }, "PNG");
  const svgBtn = h("button", { title: "Save the visible part of the active window as an SVG picture (console: file.svg [colours])", onclick: async () => say(await files.exportImage("svg", 1, "screen")) }, "SVG");
  const saveAllBtn = h("button", { title: "Save all windows (curves, positions, grid) as one workspace file", onclick: async () => say(await files.saveAll()) }, "Save all");
  const openFile = async (asNew: boolean) => say(await files.open(asNew));
  void getDownloads().then((d) => {
    if (!d) saveBtn.style.display = saveAllBtn.style.display = pngBtn.style.display = svgBtn.style.display = "none";
  });

  const sampleSel = h("select", { title: "Ready-made curve sets" }, h("option", { value: "" }, "Samples…"), ...samples.map((s) => h("option", { value: s.id, title: s.description }, s.name)));
  const inNew = h("input", { type: "checkbox", id: "sampleNew" });
  sampleSel.addEventListener("change", () => {
    const id = sampleSel.value;
    sampleSel.value = "";
    if (id) say(files.openSample(id, inNew.checked));
  });

  const undoBtn = h("button", { title: "Take back the last factor change (Ctrl+Z / Cmd+Z)" }, "Undo");
  const redoBtn = h("button", { title: "Do the last undone factor change again (Ctrl+Shift+Z / Cmd+Shift+Z)" }, "Redo");
  undoBtn.addEventListener("click", () => say(describeStep(manager.undo(), "undone", "nothing to undo")));
  redoBtn.addEventListener("click", () => say(describeStep(manager.redo(), "redone", "nothing to redo")));
  const syncHistory = () => {
    undoBtn.disabled = !manager.history.canUndo;
    redoBtn.disabled = !manager.history.canRedo;
  };

  panel.body.append(
    h("div", { class: "buttons" },
      h("button", { class: "primary", onclick: show("add"), title: "Add a new curve to the active window" }, "Add"),
      h("button", { onclick: () => manager.removeCurrentCurve(), title: "Remove the current curve" }, "Remove"),
      undoBtn,
      redoBtn,
      combo,
      h("button", { onclick: show("curve"), title: "Properties of the current curve" }, "…"),
      h("button", { onclick: show("manager"), title: "Properties of the active window: line size, grid, scale" }, "Props"),
      h("button", { onclick: show("animation"), title: "Animate a factor of the current curve" }, "Animate"),
      h("button", { onclick: show("analysis"), title: "Roots, extrema, derivative and tangent of the current curve" }, "Analyze"),
      h("button", { onclick: show("editor"), title: "Edit the curve set as form or JSON" }, "Editor"),
      sampleSel,
      h("label", { for: "sampleNew", class: "inl", title: "Open samples in a new window" }, inNew, "new window"),
      h("button", { onclick: show("console"), title: "Console: type commands" }, "Console"),
      h("button", { onclick: show("help") }, "Help"),
    ),
    h("div", { class: "buttons" },
      h("span", { class: "lbl" }, "Window"),
      winCombo,
      h("button", { onclick: () => windows.newWindow(), title: "New empty window" }, "New"),
      h("button", { onclick: () => windows.close(ws.active), title: "Close the active window" }, "Close"),
      h("button", { onclick: () => windows.of(ws.active).startRename(), title: "Rename the active window (also double click on its title)" }, "Rename"),
      h("button", { onclick: () => windows.arrange(), title: "Tile all windows over the free area" }, "Arrange"),
      h("span", { class: "sep" }),
      h("button", { onclick: () => void openFile(false), title: "Open a curve set into the active window, or a workspace file for all windows" }, "Open…"),
      h("button", { onclick: () => void openFile(true), title: "Open a curve set in a new window" }, "Open as new…"),
      saveBtn,
      saveAllBtn,
      pngBtn,
      svgBtn,
    ),
    message,
  );

  let curvesSig = "";
  function syncCurves(): void {
    // curveChanged comes with every animation frame: rebuild the list only when it really changed,
    // otherwise an open drop-down closes again at once and cannot be used
    const sig = JSON.stringify([manager.all.map((c) => [c.id, c.name]), manager.currentCurve?.id ?? ""]);
    if (sig === curvesSig) return;
    curvesSig = sig;
    clear(combo);
    for (const c of manager.all) combo.appendChild(h("option", { value: c.id }, c.name));
    if (manager.all.length === 0) combo.appendChild(h("option", { value: "" }, "(no curves)"));
    combo.value = manager.currentCurve?.id ?? "";
    combo.disabled = manager.all.length === 0;
  }
  function syncWindows(): void {
    clear(winCombo);
    for (const w of ws.windows) winCombo.appendChild(h("option", { value: w.id }, w.name));
    winCombo.value = ws.active.id;
  }
  manager.addListener({ curveAdded: syncCurves, curveRemoved: syncCurves, curveChanged: syncCurves, currentCurveChanged: syncCurves, historyChanged: syncHistory });
  ws.addListener({ activeChanged: syncHistory });
  syncHistory();
  ws.addListener({ windowAdded: syncWindows, windowRemoved: syncWindows, windowRenamed: syncWindows, windowMoved: syncWindows, activeChanged: syncWindows });
  syncCurves();
  syncWindows();
  return say;
}
