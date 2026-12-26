// Analysis panel: switches for roots, extrema, derivative and tangent of the current curve, plus a list of the values.
import type { AnalysisKey, CurveManager } from "../core/index.ts";
import { ANALYSIS_KEYS, clean, describeIntegral, extremaOfCurve, intersectionsOf, rootsOfCurve } from "../core/index.ts";
import { h } from "./dom.ts";
import type { Panel } from "./panels.ts";
import type { Stage } from "./stage.ts";

const LABELS: Record<AnalysisKey, [string, string]> = {
  roots: ["Roots", "Rings on the x axis where the curve crosses or touches it"],
  extrema: ["Extrema", "Diamonds at the local minima and maxima"],
  derivative: ["Derivative", "The slope function of the curve, dashed"],
  tangent: ["Tangent at the mouse", "Tangent line and slope at the mouse position"],
  difference: ["Difference", "Current curve minus the compare curve, dotted"],
  intersections: ["Intersections", "Crosses where the current curve meets the compare curve"],
  integral: ["Area", "Hatches the area between the curve and the x axis (or the compare curve) from limit to limit and shows its value"],
};

const fmt = (n: number) => Number(clean(n).toPrecision(5)).toString();

export function setupAnalysisPanel(panel: Panel, manager: CurveManager, stage: Stage, onSwitch: (cb: () => void) => void): void {
  const boxes = new Map<AnalysisKey, HTMLInputElement>();
  const rows = ANALYSIS_KEYS.map((key) => {
    const box = h("input", { type: "checkbox", id: `ana_${key}` });
    box.addEventListener("change", () => stage.setAnalysis(key, box.checked));
    boxes.set(key, box);
    return h("div", { class: "field", title: LABELS[key][1] }, h("label", { for: `ana_${key}` }, LABELS[key][0]), box);
  });
  const cmpSel = h("select", { id: "ana_compare", title: "Curve to compare the current curve with" });
  cmpSel.addEventListener("change", () => stage.setCompare(cmpSel.value || null));
  const cmpRow = h("div", { class: "field", title: "Curve to compare the current curve with" }, h("label", { for: "ana_compare" }, "Compare with"), cmpSel);
  const limit = (id: string, label: string, key: "from" | "to") => {
    const input = h("input", { type: "text", id, class: "num", placeholder: "visible edge", title: `${label} limit of the area; empty means the edge of the window`, inputmode: "decimal" });
    input.addEventListener("change", () => {
      const t = input.value.trim().replace(",", ".");
      const v = t === "" ? null : Number(t);
      if (v !== null && !Number.isFinite(v)) {
        input.value = "";
        stage.setArea({ [key]: null });
        return;
      }
      stage.setArea({ [key]: v });
      if (v !== null) stage.setAnalysis("integral", true);
    });
    return { input, row: h("div", { class: "field", title: `${label} limit of the area` }, h("label", { for: id }, `Area ${label.toLowerCase()}`), input) };
  };
  const fromF = limit("ana_from", "From", "from");
  const toF = limit("ana_to", "To", "to");
  const betweenBox = h("input", { type: "checkbox", id: "ana_between" });
  betweenBox.addEventListener("change", () => {
    stage.setArea({ between: betweenBox.checked });
    if (betweenBox.checked) stage.setAnalysis("integral", true);
  });
  const betweenRow = h("div", { class: "field", title: "Area between the current curve and the compare curve" }, h("label", { for: "ana_between" }, "Area between curves"), betweenBox);
  const out = h("pre", { class: "analysis-out" });
  panel.body.append(...rows.slice(0, 4), cmpRow, ...rows.slice(4), fromF.row, toF.row, betweenRow, h("h4", {}, "Visible part"), out);

  // The select is rebuilt only when ids, names or the current curve change, so an open list is not closed by animation frames.
  let cmpSig = "";
  function syncCompare(): void {
    const cur = manager.currentCurve;
    const others = manager.all.filter((c) => c !== cur);
    const sig = `${cur?.id}|${others.map((c) => c.id + ":" + c.name).join(",")}`;
    if (sig !== cmpSig) {
      cmpSig = sig;
      cmpSel.textContent = "";
      cmpSel.appendChild(h("option", { value: "" }, "(none)"));
      for (const c of others) cmpSel.appendChild(h("option", { value: c.id }, c.name));
    }
    let id = stage.getCompare();
    if (id && !others.some((c) => c.id === id)) {
      stage.setCompare(null);
      id = null;
    }
    cmpSel.value = id ?? "";
  }

  let queued = false;
  function refresh(): void {
    if (queued || !panel.isOpen) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const a = stage.getAnalysis();
      for (const [k, b] of boxes) b.checked = a[k];
      syncCompare();
      const ar = stage.getArea();
      if (document.activeElement !== fromF.input) fromF.input.value = ar.from === null ? "" : String(ar.from);
      if (document.activeElement !== toF.input) toF.input.value = ar.to === null ? "" : String(ar.to);
      betweenBox.checked = ar.between;
      const c = manager.currentCurve;
      if (!c) {
        out.textContent = "No curve is selected.";
        return;
      }
      const v = manager.view;
      const roots = rootsOfCurve(c, v.xMin, v.xMax);
      const ext = extremaOfCurve(c, v.xMin, v.xMax);
      const lines = [`${c.name}: ${c.formula}`, "", roots.length ? `Roots (${roots.length})` : "Roots: none"];
      for (const r of roots.slice(0, 12)) lines.push(`  x = ${fmt(r)}`);
      if (roots.length > 12) lines.push(`  … ${roots.length - 12} more`);
      lines.push("", ext.length ? `Extrema (${ext.length})` : "Extrema: none");
      for (const e of ext.slice(0, 12)) lines.push(`  ${e.kind}  x = ${fmt(e.x)}, y = ${fmt(e.y)}`);
      if (ext.length > 12) lines.push(`  … ${ext.length - 12} more`);
      const other = manager.all.find((o) => o.id === stage.getCompare());
      if (other && other !== c) {
        const pts = intersectionsOf(c, other, v.xMin, v.xMax);
        lines.push("", pts.length ? `Intersections with ${other.name} (${pts.length})` : `Intersections with ${other.name}: none`);
        for (const q of pts.slice(0, 12)) lines.push(`  x = ${fmt(q.x)}, y = ${fmt(q.y)}`);
        if (pts.length > 12) lines.push(`  … ${pts.length - 12} more`);
      }
      if (a.integral) {
        const r = stage.areaResult();
        if (r) {
          lines.push("", `Area from x = ${fmt(r.from)} to ${fmt(r.to)}${r.other ? ` (${c.name} − ${r.other})` : ""}`);
          lines.push(r.result.value === null ? `  no value: ${r.result.problem}` : `  ${describeIntegral(r.result, r.between).replace(/; /g, "\n  ")}`);
          if (ar.between && !r.other) lines.push("  pick a compare curve to use this");
        }
      }
      out.textContent = lines.join("\n");
    });
  }
  manager.addListener({ curveChanged: refresh, curveAdded: refresh, curveRemoved: refresh, currentCurveChanged: refresh, viewChanged: refresh });
  stage.onAnalysisChange(refresh);
  onSwitch(refresh);
  panel.onShow = refresh;
}
