// Add panel: choose a family, name it, set the factors with sliders; a dashed preview shows on the stage.
import type { CurveDefinition, CurveManager, ParamValues } from "../core/index.ts";
import { Curve, defaultValues, definitions, factorHint, factorsOf } from "../core/index.ts";
import { clear, h } from "./dom.ts";
import { factorControl } from "./factor.ts";
import type { Panel } from "./panels.ts";
import type { Stage } from "./stage.ts";

export function setupAddPanel(panel: Panel, manager: CurveManager, stage: Stage): void {
  let def: CurveDefinition = definitions[0];
  let values: ParamValues = defaultValues(def);
  let name = "";
  let formula: HTMLElement;
  let nameInput: HTMLInputElement;

  function updatePreview(): void {
    const c = new Curve("preview", name || manager.nextName, def, manager.nextColor);
    for (const [k, v] of Object.entries(values)) c.setParam(k, v);
    formula.textContent = c.formula;
    stage.setPreview(c);
  }

  function build(): void {
    clear(panel.body);
    const family = h("select", { title: "Curve family" }, ...definitions.map((d) => h("option", { value: d.id }, d.name)));
    family.value = def.id;
    family.addEventListener("change", () => {
      def = definitions.find((d) => d.id === family.value) ?? definitions[0];
      values = defaultValues(def);
      build();
    });
    nameInput = h("input", { type: "text", placeholder: manager.nextName, title: "Name of the new curve", value: name });
    nameInput.addEventListener("input", () => {
      name = nameInput.value;
      updatePreview();
    });
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") add();
    });
    formula = h("div", { class: "formula", title: def.description });
    const factors = h("div", { class: "factors" });
    for (const p of factorsOf(def)) {
      factors.appendChild(
        factorControl(p, values[p.name], (v) => {
          values[p.name] = v;
          updatePreview();
        }, factorHint(def, p.name)).el,
      );
    }
    const addBtn = h("button", { class: "primary", onclick: add }, "Add");
    panel.body.append(
      h("div", { class: "field" }, h("label", {}, "Family"), family),
      h("div", { class: "field" }, h("label", {}, "Name"), nameInput),
      formula,
      h("div", { class: "desc" }, def.description),
      factors,
      h("div", { class: "buttons" }, addBtn),
    );
    updatePreview();
  }

  function add(): void {
    const label = name;
    const vals = { ...values };
    panel.hide();
    manager.addCurve(def, label, vals);
  }

  panel.onShow = () => {
    name = "";
    values = defaultValues(def);
    build();
    nameInput.focus();
  };
  panel.onHide = () => stage.setPreview(null);
}
