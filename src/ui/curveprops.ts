// Curve properties panel: the current curve's name, colour, line size, factors and areas.
import { isDark } from "./theme.ts";
import type { Curve, CurveManager } from "../core/index.ts";
import { compileFormula, isFormulaId } from "../core/index.ts";
import { areasToData, areasToText, dataToAreas, FIELD_HINTS, factorHint, factorsOf, isValidColor, palette, parseAreasText, resolveColor } from "../core/index.ts";
import { clear, h } from "./dom.ts";
import type { FactorControl } from "./factor.ts";
import { factorControl } from "./factor.ts";
import type { Panel } from "./panels.ts";

export function setupCurvePanel(panel: Panel, manager: CurveManager): void {
  let shown: Curve | null = null;
  let shownDef: unknown = null;
  let nameInput: HTMLInputElement;
  let formula: HTMLElement;
  let sizeSelect: HTMLSelectElement;
  let hexInput: HTMLInputElement;
  let areasInput: HTMLInputElement;
  let areasNote: HTMLElement;
  let swatches: HTMLButtonElement[] = [];
  let factors = new Map<string, FactorControl>();

  const dark = isDark;

  function rebuild(): void {
    clear(panel.body);
    factors = new Map();
    swatches = [];
    const curve = manager.currentCurve;
    shown = curve;
    shownDef = curve?.definition ?? null;
    if (!curve) {
      panel.body.append(h("p", { class: "empty" }, "No curve is selected. Add one with Add, or pick one in the list."));
      return;
    }
    nameInput = h("input", { type: "text", title: FIELD_HINTS.name, value: curve.name });
    nameInput.addEventListener("change", () => {
      try {
        manager.renameCurve(curve, nameInput.value);
        nameInput.classList.remove("invalid");
      } catch (e) {
        nameInput.classList.add("invalid");
        nameInput.title = (e as Error).message;
        nameInput.value = curve.name;
      }
    });
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") nameInput.blur();
    });
    formula = h("div", { class: "formula" });
    const desc = h("div", { class: "desc" }, curve.description);

    const sw = h("div", { class: "swatches" });
    for (const p of palette) {
      const b = h("button", { class: "swatch", title: p.name, onclick: () => manager.setCurveColor(curve, p.name) });
      b.style.setProperty("--l", p.light);
      b.style.setProperty("--d", p.dark);
      b.dataset.color = p.name;
      swatches.push(b);
      sw.appendChild(b);
    }
    hexInput = h("input", { type: "text", class: "hex", placeholder: "#rrggbb", maxLength: 7, title: "Other colour as #rrggbb" });
    const setHex = () => {
      const v = hexInput.value.trim();
      if (isValidColor(v) && v.startsWith("#")) {
        hexInput.classList.remove("invalid");
        manager.setCurveColor(curve, v);
      } else hexInput.classList.add("invalid");
    };
    hexInput.addEventListener("change", setHex);
    hexInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") setHex();
    });

    sizeSelect = h("select", { title: FIELD_HINTS.lineSize }, ...[1, 2, 3, 4, 5, 6, 8].map((n) => h("option", { value: String(n) }, String(n))));
    sizeSelect.addEventListener("change", () => manager.setCurveLineSize(curve, Number(sizeSelect.value)));

    areasInput = h("input", { type: "text", title: FIELD_HINTS.areas });
    areasNote = h("div", { class: "note" });
    areasInput.addEventListener("change", () => {
      const r = parseAreasText(areasInput.value);
      if ("error" in r) {
        areasInput.classList.add("invalid");
        areasNote.textContent = r.error;
        return;
      }
      areasInput.classList.remove("invalid");
      areasNote.textContent = "";
      manager.setCurveAreas(curve, dataToAreas(r.areas));
    });

    // own formulas can be edited after they were created
    let exprRow: HTMLElement | null = null;
    if (isFormulaId(curve.definition.id)) {
      const expr = h("input", { type: "text", class: "expr", title: "The expression: x, constants pi and e, letters for factors", value: curve.definition.id.slice("formula:".length) });
      const note = h("div", { class: "note" });
      expr.addEventListener("input", () => {
        const r = compileFormula(expr.value);
        expr.classList.toggle("invalid", !r.definition);
        note.textContent = r.definition ? "" : `${r.error!.message} (position ${r.error!.pos + 1})`;
      });
      const apply = () => {
        if (expr.value === curve.definition.id.slice("formula:".length)) return;
        try {
          manager.setCurveFormula(curve, expr.value);
        } catch (e) {
          expr.classList.add("invalid");
          note.textContent = (e as Error).message;
        }
      };
      expr.addEventListener("change", apply);
      expr.addEventListener("keydown", (e) => {
        if (e.key === "Enter") expr.blur();
      });
      exprRow = h("div", {}, h("div", { class: "field" }, h("label", {}, "y ="), expr), note);
    }
    const fbox = h("div", { class: "factors" });
    for (const p of factorsOf(curve.definition)) {
      const fc = factorControl(p, curve.getParam(p.name), (v) => manager.setCurveParam(curve, p.name, v), factorHint(curve.definition, p.name));
      factors.set(p.name, fc);
      fbox.appendChild(fc.el);
    }

    panel.body.append(
      h("div", { class: "field" }, h("label", {}, "Name"), nameInput),
      ...(exprRow ? [exprRow] : []),
      formula,
      desc,
      h("div", { class: "field" }, h("label", {}, "Colour"), sw),
      h("div", { class: "field" }, h("label", {}, "Other"), hexInput),
      h("div", { class: "field" }, h("label", {}, "Line size"), sizeSelect),
      fbox,
      h("div", { class: "field" }, h("label", { title: curve.parametric ? "Range of the parameter t (θ for polar curves): min..max, several separated by \";\"" : FIELD_HINTS.areas }, curve.parametric ? "t range" : "x areas"), areasInput),
      areasNote,
    );
    patch(curve);
  }

  /** Updates the shown values in place (does not rebuild, so a slider being dragged keeps working). */
  function patch(curve: Curve): void {
    if (document.activeElement !== nameInput) nameInput.value = curve.name;
    formula.textContent = curve.formula;
    formula.style.color = resolveColor(curve.color, dark());
    sizeSelect.value = String(curve.lineSize);
    if (!Array.from(sizeSelect.options).some((o) => o.value === sizeSelect.value)) {
      sizeSelect.appendChild(h("option", { value: sizeSelect.value }, sizeSelect.value));
      sizeSelect.value = String(curve.lineSize);
    }
    for (const b of swatches) b.classList.toggle("sel", b.dataset.color === curve.color);
    if (document.activeElement !== hexInput) hexInput.value = curve.color.startsWith("#") ? curve.color : "";
    for (const [name, fc] of factors) fc.set(curve.getParam(name));
    if (document.activeElement !== areasInput) {
      areasInput.value = areasToText(areasToData(curve.areas));
      areasInput.classList.remove("invalid");
      areasNote.textContent = "";
    }
  }

  manager.addListener({
    currentCurveChanged: () => {
      if (panel.isOpen) rebuild();
    },
    curveChanged: (c) => {
      if (!panel.isOpen || c !== shown || c !== manager.currentCurve) return;
      if (c.definition !== shownDef) rebuild();
      else patch(c);
    },
  });
  panel.onShow = rebuild;
}
