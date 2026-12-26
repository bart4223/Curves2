// A small dialog that asks which parts of a settings file to take over.
import type { SettingsCheck, SettingsPart } from "../core/index.ts";
import { h } from "./dom.ts";

const TITLES: Record<SettingsPart, [string, string]> = {
  app: ["App settings", "colour scheme, Modern look, Restore on start, animation values"],
  layout: ["Panel positions", "where the panels were and which were open"],
  workspace: ["Windows and curves", "replaces all windows with the ones in the file"],
};

/** Resolves with the chosen parts, or null when cancelled. */
export function askSettingsParts(fileName: string, check: SettingsCheck): Promise<SettingsPart[] | null> {
  return new Promise((resolve) => {
    const boxes = new Map<SettingsPart, HTMLInputElement>();
    const rows = check.parts.map((part) => {
      const box = h("input", { type: "checkbox", id: `sd_${part}` });
      box.checked = true;
      boxes.set(part, box);
      const detail = part === "workspace" ? `${check.settings?.workspace?.windows.length ?? 0} window(s), ${TITLES[part][1]}` : TITLES[part][1];
      return h("label", { class: "sd-row", for: `sd_${part}` }, box, h("span", {}, h("b", {}, TITLES[part][0]), h("br"), h("small", {}, detail)));
    });
    const finish = (v: SettingsPart[] | null) => {
      overlay.remove();
      removeEventListener("keydown", onKey, true);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(null);
      }
    };
    const ok = h("button", { class: "primary", id: "sd_ok", onclick: () => finish(check.parts.filter((p) => boxes.get(p)?.checked)) }, "Import");
    const cancel = h("button", { id: "sd_cancel", onclick: () => finish(null) }, "Cancel");
    const notes = check.notes.length ? h("div", { class: "sd-notes" }, h("b", {}, "Left out:"), ...check.notes.map((n) => h("div", {}, n))) : null;
    const box = h("div", { class: "panel sd-box", role: "dialog", "aria-label": "Import settings" },
      h("div", { class: "panel-title" }, `Import settings from ${fileName}`),
      h("div", { class: "panel-body" }, h("div", {}, "What should be taken over?"), ...rows, notes, h("div", { class: "buttons" }, ok, cancel)));
    const overlay = h("div", { class: "sd-overlay", onclick: (e: Event) => { if (e.target === overlay) finish(null); } }, box);
    document.body.appendChild(overlay);
    addEventListener("keydown", onKey, true);
    ok.focus();
  });
}
