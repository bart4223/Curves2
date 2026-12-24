// Analysis panel: switches for roots, extrema, derivative and tangent of the current curve, plus a list of the values.
import type { AnalysisKey, CurveManager } from "../core/index.ts";
import { ANALYSIS_KEYS, clean, extremaOfCurve, rootsOfCurve } from "../core/index.ts";
import { h } from "./dom.ts";
import type { Panel } from "./panels.ts";
import type { Stage } from "./stage.ts";

const LABELS: Record<AnalysisKey, [string, string]> = {
  roots: ["Roots", "Rings on the x axis where the curve crosses or touches it"],
  extrema: ["Extrema", "Diamonds at the local minima and maxima"],
  derivative: ["Derivative", "The slope function of the curve, dashed"],
  tangent: ["Tangent at the mouse", "Tangent line and slope at the mouse position"],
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
  const out = h("pre", { class: "analysis-out" });
  panel.body.append(...rows, h("h4", {}, "Visible part"), out);

  let queued = false;
  function refresh(): void {
    if (queued || !panel.isOpen) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const a = stage.getAnalysis();
      for (const [k, b] of boxes) b.checked = a[k];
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
      out.textContent = lines.join("\n");
    });
  }
  manager.addListener({ curveChanged: refresh, curveAdded: refresh, curveRemoved: refresh, currentCurveChanged: refresh, viewChanged: refresh });
  stage.onAnalysisChange(refresh);
  onSwitch(refresh);
  panel.onShow = refresh;
}
