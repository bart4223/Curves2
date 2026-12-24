// Control panel: the main buttons. First row works on curves, second row on windows and files.
import type { CurveManager } from "../core/index.ts";
import { samples } from "../core/index.ts";
import { clear, h } from "./dom.ts";
import type { FileActions } from "./fileactions.ts";
import { getDownloads } from "./fileio.ts";
import type { PanelHost } from "./panels.ts";
import type { WindowsUi } from "./windows.ts";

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
  const saveAllBtn = h("button", { title: "Save all windows (curves, positions, grid) as one workspace file", onclick: async () => say(await files.saveAll()) }, "Save all");
  const openFile = async (asNew: boolean) => say(await files.open(asNew));
  void getDownloads().then((d) => {
    if (!d) saveBtn.style.display = saveAllBtn.style.display = "none";
  });

  const sampleSel = h("select", { title: "Ready-made curve sets" }, h("option", { value: "" }, "Samples…"), ...samples.map((s) => h("option", { value: s.id, title: s.description }, s.name)));
  const inNew = h("input", { type: "checkbox", id: "sampleNew" });
  sampleSel.addEventListener("change", () => {
    const id = sampleSel.value;
    sampleSel.value = "";
    if (id) say(files.openSample(id, inNew.checked));
  });

  panel.body.append(
    h("div", { class: "buttons" },
      h("button", { class: "primary", onclick: show("add"), title: "Add a new curve to the active window" }, "Add"),
      h("button", { onclick: () => manager.removeCurrentCurve(), title: "Remove the current curve" }, "Remove"),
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
  manager.addListener({ curveAdded: syncCurves, curveRemoved: syncCurves, curveChanged: syncCurves, currentCurveChanged: syncCurves });
  ws.addListener({ windowAdded: syncWindows, windowRemoved: syncWindows, windowRenamed: syncWindows, windowMoved: syncWindows, activeChanged: syncWindows });
  syncCurves();
  syncWindows();
  return say;
}
