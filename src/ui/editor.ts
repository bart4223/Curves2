// Editor panel: the whole curve set as a form and as JSON text, with live checking.
import type { CheckResult, CurveData, CurveManager, CurveSetData } from "../core/index.ts";
import {
  areasToText, applyCurveSet, checkCurveSet, curveSetFromManager, defaultValues, definitions, FIELD_HINTS, factorHint, factorsOf, getDefinition, palette, parseAreasText, stringifyCurveSet,
} from "../core/index.ts";
import { clear, h } from "./dom.ts";
import { getDownloads, pickFile, saveText } from "./fileio.ts";
import type { Panel } from "./panels.ts";

export interface Editor {
  /** Loads the current app state into the editor (drops unapplied edits). */
  refresh(): void;
  /** Puts text into the editor as if typed (used for files that did not check out). */
  loadText(text: string): void;
}

export function setupEditor(panel: Panel, manager: CurveManager, fileName: () => string): Editor {
  let dirty = false;
  let working: CurveSetData | null = null;
  let check: CheckResult = { errors: [], notes: [], set: null };

  const status = h("div", { class: "status" });
  const hint = h("div", { class: "hint" }, "Click into a field to see what it means.");
  const form = h("div", { class: "eform" });
  const text = h("textarea", { class: "etext", spellcheck: false, wrap: "off" });
  const applyBtn = h("button", { class: "primary", title: "Use this curve set in the app", onclick: apply }, "Apply");
  const saveBtn = h("button", { title: "Save the text as a JSON file", onclick: save }, "Save");
  const toggleBtn = h("button", { onclick: toggleText, title: "Hide or show the JSON text" }, "Hide text");

  panel.body.append(
    h("div", { class: "buttons" },
      h("button", { onclick: () => refresh(), title: "Take the current state of the app" }, "Get from app"),
      applyBtn,
      h("button", { onclick: open, title: "Load a JSON file into the editor" }, "Open…"),
      saveBtn,
      h("button", { onclick: addRow, title: "Add a curve to the set" }, "New row"),
      toggleBtn,
    ),
    status,
    form,
    hint,
    text,
  );
  void getDownloads().then((d) => {
    if (!d) saveBtn.style.display = "none";
  });

  panel.body.addEventListener("focusin", (e) => {
    const t = (e.target as HTMLElement).closest("[data-hint]") as HTMLElement | null;
    if (t) hint.textContent = t.dataset.hint ?? "";
  });

  function toggleText(): void {
    const hidden = text.style.display === "none";
    text.style.display = hidden ? "" : "none";
    toggleBtn.textContent = hidden ? "Hide text" : "Show text";
  }

  function render(): void {
    clear(status);
    if (check.errors.length === 0) {
      status.className = "status ok";
      status.append(h("div", {}, `OK: ${check.set?.curves.length ?? 0} curve(s).${dirty ? " Not applied yet." : ""}`));
    } else {
      status.className = "status bad";
      status.append(h("div", {}, `${check.errors.length} error(s), nothing can be applied or saved:`));
    }
    const list = (items: CheckResult["errors"], cls: string) => {
      if (!items.length) return;
      const ul = h("ul", { class: cls });
      for (const i of items.slice(0, 8)) ul.appendChild(h("li", {}, h("code", {}, i.path), ` ${i.message}`));
      if (items.length > 8) ul.appendChild(h("li", {}, `… and ${items.length - 8} more`));
      status.appendChild(ul);
    };
    list(check.errors, "errs");
    list(check.notes, "notes");
    (applyBtn as HTMLButtonElement).disabled = check.errors.length > 0;
    (saveBtn as HTMLButtonElement).disabled = check.errors.length > 0;
  }

  /** Runs the check on the text; rebuilds the form unless the change came from the form itself. */
  function recheck(rebuildForm: boolean): void {
    check = checkCurveSet(text.value);
    if (check.set) working = structuredClone(check.set);
    render();
    if (rebuildForm) buildForm();
  }

  function setText(s: string, fromForm: boolean): void {
    text.value = s;
    recheck(!fromForm);
  }

  function refresh(): void {
    dirty = false;
    setText(stringifyCurveSet(curveSetFromManager(manager)), false);
  }

  function commit(): void {
    if (!working) return;
    dirty = true;
    setText(stringifyCurveSet(working), true);
  }

  text.addEventListener("input", () => {
    dirty = true;
    recheck(true);
  });

  function apply(): void {
    if (!check.set) return;
    applyCurveSet(manager, check.set);
    refresh();
  }

  async function save(): Promise<void> {
    if (check.errors.length) return;
    const err = await saveText(`${fileName()}.json`, text.value);
    if (err) status.appendChild(h("div", { class: "errs" }, err));
  }

  async function open(): Promise<void> {
    const f = await pickFile();
    if (!f) return;
    loadText(f.text);
  }

  function loadText(s: string): void {
    dirty = true;
    text.value = s;
    recheck(true);
    panel.show();
  }

  function addRow(): void {
    if (!working) return;
    const def = definitions[0];
    working.curves.push({ definition: def.id, name: `Curve${working.curves.length + 1}`, color: palette[working.curves.length % palette.length].name, lineSize: 2, params: defaultValues(def), areas: [{ min: null, max: null }] });
    commit();
  }

  // ---- form ----
  function field(label: string, hintKey: string | null, input: HTMLElement, hintText?: string): HTMLElement {
    input.dataset.hint = hintText ?? (hintKey ? FIELD_HINTS[hintKey] : "");
    return h("label", { class: "ef" }, h("span", {}, label), input);
  }

  function buildForm(): void {
    clear(form);
    if (!check.set || !working) {
      form.append(h("p", { class: "dim" }, "The form is available when the text has no errors."));
      return;
    }
    const w = working;
    const view = w.view;
    if (view) {
      const num = (k: "cx" | "cy" | "pxPerUnit") => {
        const i = h("input", { type: "number", step: "any", value: String(view[k]), class: "num" });
        i.addEventListener("change", () => {
          const v = parseFloat(i.value);
          if (Number.isFinite(v)) {
            view[k] = v;
            commit();
          }
        });
        return field(k, `view.${k}`, i);
      };
      form.append(h("div", { class: "erow view" }, h("b", {}, "View"), num("cx"), num("cy"), num("pxPerUnit")));
    }
    w.curves.forEach((c, idx) => form.appendChild(row(w, c, idx)));
  }

  function row(w: CurveSetData, c: CurveData, idx: number): HTMLElement {
    const def = getDefinition(c.definition);
    const defSel = h("select", {}, ...definitions.map((d) => h("option", { value: d.id }, d.name)));
    defSel.value = c.definition;
    defSel.addEventListener("change", () => {
      c.definition = defSel.value;
      const d = getDefinition(c.definition);
      if (d) c.params = defaultValues(d);
      commit();
      buildForm();
    });
    const name = h("input", { type: "text", value: c.name });
    name.addEventListener("change", () => {
      c.name = name.value;
      if (w.current === undefined && idx === 0) w.current = c.name;
      commit();
    });
    const color = h("input", { type: "text", value: c.color, class: "col", list: "paletteNames" });
    color.addEventListener("change", () => {
      c.color = color.value.trim();
      commit();
    });
    const size = h("input", { type: "number", min: "1", max: "20", step: "1", value: String(c.lineSize), class: "num" });
    size.addEventListener("change", () => {
      c.lineSize = Math.round(parseFloat(size.value));
      commit();
    });
    const areas = h("input", { type: "text", value: areasToText(c.areas), class: "areas" });
    areas.addEventListener("change", () => {
      const r = parseAreasText(areas.value);
      if ("error" in r) {
        areas.classList.add("invalid");
        areas.title = r.error;
        hint.textContent = r.error;
        return;
      }
      areas.classList.remove("invalid");
      c.areas = r.areas;
      commit();
    });
    const factors = h("span", { class: "efactors" });
    if (def) {
      for (const p of factorsOf(def)) {
        const i = h("input", { type: "number", step: "any", value: String(c.params[p.name] ?? p.default), class: "num" });
        i.addEventListener("change", () => {
          const v = parseFloat(i.value);
          if (Number.isFinite(v)) {
            c.params[p.name] = v;
            commit();
          }
        });
        factors.appendChild(field(p.name, null, i, factorHint(def, p.name)));
      }
    }
    const move = (d: number) => {
      const j = idx + d;
      if (j < 0 || j >= w.curves.length) return;
      [w.curves[idx], w.curves[j]] = [w.curves[j], w.curves[idx]];
      commit();
    };
    const tools = h("span", { class: "etools" },
      h("button", { title: "Move up", onclick: () => move(-1) }, "▲"),
      h("button", { title: "Move down", onclick: () => move(1) }, "▼"),
      h("button", { title: "Copy this row", onclick: () => {
        w.curves.splice(idx + 1, 0, structuredClone(c));
        commit();
      } }, "copy"),
      h("button", { title: "Remove this row", onclick: () => {
        w.curves.splice(idx, 1);
        commit();
      } }, "✕"),
    );
    return h("div", { class: "erow" },
      h("div", { class: "eline" }, field("definition", "definition", defSel), field("name", "name", name), tools),
      h("div", { class: "eline" }, field("colour", "color", color), field("line", "lineSize", size), field("x areas", "areas", areas)),
      h("div", { class: "eline" }, factors),
    );
  }

  const dl = h("datalist", { id: "paletteNames" }, ...palette.map((p) => h("option", { value: p.name })));
  panel.body.appendChild(dl);

  // follow the app while nothing was edited here
  let timer: ReturnType<typeof setTimeout> | undefined;
  const follow = () => {
    if (!panel.isOpen || dirty) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (panel.isOpen && !dirty) refresh();
    }, 150);
  };
  manager.addListener({ curveAdded: follow, curveChanged: follow, curveRemoved: follow, currentCurveChanged: follow, viewChanged: follow });
  panel.onShow = () => {
    if (!dirty) refresh();
  };
  refresh();
  return { refresh, loadText };
}
