// Add panel: choose a family, name it, set the factors with sliders; a dashed preview shows on the stage.
import type { CurveDefinition, CurveManager, ParamValues } from "../core/index.ts";
import { compileFormula, Curve, defaultValues, definitions, factorHint, factorsOf } from "../core/index.ts";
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
  // "Own formula": the text decides the family; while it has an error nothing can be added
  let custom = false;
  let expr = "a*sin(b*x)+c";
  let valid = true;
  let factorsBox: HTMLElement;
  let formulaStatus: HTMLElement;
  let addBtn: HTMLButtonElement;
  let descEl: HTMLElement;

  function fillFactors(): void {
    clear(factorsBox);
    for (const p of factorsOf(def)) {
      factorsBox.appendChild(
        factorControl(p, values[p.name], (v) => {
          values[p.name] = v;
          updatePreview();
        }, factorHint(def, p.name)).el,
      );
    }
  }

  /** Reads the typed formula: shows the error with its position, or takes over the new family. */
  function checkExpr(): void {
    const r = compileFormula(expr);
    clear(formulaStatus);
    if (r.definition) {
      valid = true;
      const old = values;
      def = r.definition;
      descEl.textContent = def.description;
      values = defaultValues(def);
      for (const k of Object.keys(values)) if (k in old) values[k] = old[k];
      formulaStatus.className = "status ok";
      formulaStatus.append(h("span", {}, factorsOf(def).length ? `Factors: ${factorsOf(def).map((p) => p.name).join(", ")}` : "No factors, just x"));
      fillFactors();
    } else {
      valid = false;
      const pos = Math.min(r.error?.pos ?? 0, expr.length);
      formulaStatus.className = "status bad";
      formulaStatus.append(
        h("div", {}, `${r.error?.message} (position ${pos + 1})`),
        h("pre", { class: "caret" }, `${expr}\n${" ".repeat(pos)}^`),
      );
      stage.setPreview(null);
    }
    addBtn.disabled = !valid;
    if (valid) updatePreview();
  }

  function updatePreview(): void {
    if (!valid) return;
    const c = new Curve("preview", name || manager.nextName, def, manager.nextColor);
    for (const [k, v] of Object.entries(values)) c.setParam(k, v);
    formula.textContent = c.formula;
    stage.setPreview(c);
  }

  function build(): void {
    clear(panel.body);
    const family = h("select", { title: "Curve family" }, ...definitions.map((d) => h("option", { value: d.id }, d.name)), h("option", { value: "formula" }, "Own formula…"));
    family.value = custom ? "formula" : def.id;
    family.addEventListener("change", () => {
      custom = family.value === "formula";
      if (custom) {
        valid = true;
      } else {
        valid = true;
        def = definitions.find((d) => d.id === family.value) ?? definitions[0];
        values = defaultValues(def);
      }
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
    descEl = h("div", { class: "desc" }, def.description);
    factorsBox = h("div", { class: "factors" });
    formulaStatus = h("div", { class: "status ok" });
    addBtn = h("button", { class: "primary", onclick: add }, "Add");
    const exprInput = h("input", { type: "text", class: "expr", placeholder: "a*sin(b*x)+c", title: "Formula in x. Letters other than x and e become factors; sin cos tan exp ln sqrt abs pi ...", value: expr });
    exprInput.addEventListener("input", () => {
      expr = exprInput.value;
      checkExpr();
    });
    exprInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && valid) add();
    });
    panel.body.append(
      h("div", { class: "field" }, h("label", {}, "Family"), family),
      ...(custom ? [h("div", { class: "field" }, h("label", {}, "y ="), exprInput), formulaStatus] : []),
      h("div", { class: "field" }, h("label", {}, "Name"), nameInput),
      formula,
      descEl,
      factorsBox,
      h("div", { class: "buttons" }, addBtn),
    );
    if (custom) checkExpr();
    else fillFactors();
    updatePreview();
  }

  function add(): void {
    if (custom && !valid) return;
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
