// A factor control: label, slider and number box, kept in sync.
import type { ParamDef } from "../core/index.ts";
import { clamp } from "../core/index.ts";
import { h } from "./dom.ts";

export interface FactorControl {
  el: HTMLElement;
  /** Sets the shown value (skips a box the user is typing in). */
  set(v: number): void;
}

export function factorControl(param: ParamDef, value: number, onInput: (v: number) => void, hint = ""): FactorControl {
  const min = param.min ?? -10;
  const max = param.max ?? 10;
  const slider = h("input", { type: "range", min: String(min), max: String(max), step: "0.01", title: hint });
  const box = h("input", { type: "number", min: String(min), max: String(max), step: "0.01", class: "num", title: hint });
  slider.value = String(value);
  box.value = value.toFixed(2);
  slider.addEventListener("input", () => {
    const v = parseFloat(slider.value);
    box.value = v.toFixed(2);
    onInput(v);
  });
  box.addEventListener("change", () => {
    const parsed = parseFloat(box.value);
    if (!Number.isFinite(parsed)) {
      box.value = parseFloat(slider.value).toFixed(2);
      return;
    }
    const v = clamp(parsed, min, max);
    slider.value = String(v);
    box.value = v.toFixed(2);
    onInput(v);
  });
  const el = h("div", { class: "factor", title: hint }, h("label", {}, param.name), slider, box);
  return {
    el,
    set(v: number) {
      if (document.activeElement !== slider) slider.value = String(v);
      if (document.activeElement !== box) box.value = v.toFixed(2);
    },
  };
}
