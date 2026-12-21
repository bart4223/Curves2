// Control panel: the main buttons.
import type { CurveManager } from "../core/index.ts";
import { applyCurveSet, checkCurveSet, samples } from "../core/index.ts";
import { clear, h } from "./dom.ts";
import type { Editor } from "./editor.ts";
import { getDownloads, pickFile, saveText } from "./fileio.ts";
import type { PanelHost } from "./panels.ts";

export function setupControl(host: PanelHost, manager: CurveManager, editor: Editor): void {
  const panel = host.get("control");
  const combo = h("select", { class: "combo", title: "Current curve" });
  combo.addEventListener("change", () => manager.setCurrentCurveById(combo.value));
  const message = h("span", { class: "msg" });

  const show = (id: string) => () => host.get(id).toggle();
  const openFile = async () => {
    const f = await pickFile();
    if (!f) return;
    const r = checkCurveSet(f.text);
    if (r.set) {
      applyCurveSet(manager, r.set);
      editor.refresh();
      say(`Opened ${f.name}`);
    } else {
      editor.loadText(f.text);
      say(`${f.name} has errors, see the editor`);
    }
  };
  const saveBtn = h("button", { title: "Save all curves as a JSON file", onclick: async () => {
    const { curveSetFromManager, stringifyCurveSet } = await import("../core/index.ts");
    const err = await saveText("Curves.json", stringifyCurveSet(curveSetFromManager(manager)));
    say(err ?? "Saved Curves.json");
  } }, "Save");
  void getDownloads().then((d) => {
    if (!d) saveBtn.style.display = "none";
  });

  const sampleSel = h("select", { title: "Ready-made curve sets" }, h("option", { value: "" }, "Samples…"), ...samples.map((s) => h("option", { value: s.id, title: s.description }, s.name)));
  sampleSel.addEventListener("change", () => {
    const s = samples.find((x) => x.id === sampleSel.value);
    sampleSel.value = "";
    if (!s) return;
    applyCurveSet(manager, structuredClone(s.set));
    editor.refresh();
    say(s.description);
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  function say(t: string): void {
    message.textContent = t;
    clearTimeout(timer);
    timer = setTimeout(() => (message.textContent = ""), 5000);
  }

  panel.body.append(
    h("div", { class: "buttons" },
      h("button", { class: "primary", onclick: show("add"), title: "Add a new curve" }, "Add"),
      h("button", { onclick: () => manager.removeCurrentCurve(), title: "Remove the current curve" }, "Remove"),
      combo,
      h("button", { onclick: show("curve"), title: "Properties of the current curve" }, "…"),
      h("button", { onclick: show("manager"), title: "Properties of all curves, grid and scale" }, "Props"),
      h("button", { onclick: show("editor"), title: "Edit the curve set as form or JSON" }, "Editor"),
      h("button", { onclick: openFile, title: "Open a JSON curve set" }, "Open…"),
      saveBtn,
      sampleSel,
      h("button", { onclick: show("help") }, "Help"),
    ),
    message,
  );

  function sync(): void {
    clear(combo);
    for (const c of manager.all) combo.appendChild(h("option", { value: c.id }, c.name));
    if (manager.all.length === 0) combo.appendChild(h("option", { value: "" }, "(no curves)"));
    combo.value = manager.currentCurve?.id ?? "";
    combo.disabled = manager.all.length === 0;
  }
  manager.addListener({ curveAdded: sync, curveRemoved: sync, curveChanged: sync, currentCurveChanged: sync });
  sync();
}
