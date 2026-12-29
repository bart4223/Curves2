// Curve sets as JSON: serialize, check (with errors and notes), apply to a manager.
// The old project had an empty CurveComposition ("ToDo load from curve composition"); this is that file.
import { defaultValues, definitions, factorsOf, getDefinition, resolveDefinition } from "./definition.ts";
import type { CurveDefinition } from "./definition.ts";
import type { CurveManager } from "./manager.ts";
import { isValidColor, nextColor, palette } from "./palette.ts";
import type { Area } from "./params.ts";
import { MAX_PX_PER_UNIT, MIN_PX_PER_UNIT } from "./view.ts";

export const FORMAT = "curves";
export const VERSION = 1;
export const MIN_LINE_SIZE = 1;
export const MAX_LINE_SIZE = 20;

/** null means unbounded (JSON has no Infinity). */
export interface AreaData {
  min: number | null;
  max: number | null;
}

export interface CurveData {
  definition: string;
  name: string;
  color: string;
  lineSize: number;
  params: Record<string, number>;
  areas: AreaData[];
}

export interface ViewData {
  cx: number;
  cy: number;
  pxPerUnit: number;
}

export interface CurveSetData {
  format: typeof FORMAT;
  version: typeof VERSION;
  view?: ViewData;
  /** Name of the current curve. */
  current?: string;
  curves: CurveData[];
}

export interface Issue {
  path: string;
  message: string;
}

export interface CheckResult {
  /** Errors block load and save. */
  errors: Issue[];
  /** Notes only inform (a value is limited, a name is used twice, ...). */
  notes: Issue[];
  /** The normalized set, only when there are no errors. */
  set: CurveSetData | null;
}

// ---- areas as data and as text ----

export function areasToData(areas: Area[]): AreaData[] {
  return areas.map((a) => ({
    min: Number.isFinite(a.min) ? a.min : null,
    max: Number.isFinite(a.max) ? a.max : null,
  }));
}

export function dataToAreas(areas: AreaData[]): Area[] {
  return areas.map((a) => ({ min: a.min ?? -Infinity, max: a.max ?? Infinity }));
}

/** "-5..-1; 1..5"; an empty bound is unbounded, ".." is the whole axis. */
export function areasToText(areas: AreaData[]): string {
  const n = (v: number | null) => (v === null ? "" : String(Number(v.toPrecision(10))));
  return areas.map((a) => `${n(a.min)}..${n(a.max)}`).join("; ");
}

export function parseAreasText(text: string): { areas: AreaData[] } | { error: string } {
  const parts = text.split(";").map((p) => p.trim()).filter((p) => p !== "");
  if (parts.length === 0) return { error: "enter at least one area, for example -5..5 or .. for everything" };
  const areas: AreaData[] = [];
  for (const part of parts) {
    const bounds = part.split("..");
    if (bounds.length !== 2) return { error: `"${part}" needs the form min..max` };
    const nums: Array<number | null> = [];
    for (const raw of bounds) {
      const t = raw.trim();
      if (t === "" || /^[+-]?(inf|infinity|∞)$/i.test(t)) {
        nums.push(null);
        continue;
      }
      const n = Number(t);
      if (!Number.isFinite(n)) return { error: `"${t}" is not a number` };
      nums.push(n);
    }
    const [min, max] = nums;
    if (min !== null && max !== null && min > max) return { error: `${min}..${max}: min must not be larger than max` };
    areas.push({ min, max });
  }
  return { areas };
}

// ---- manager <-> data ----

export function curveSetFromManager(m: CurveManager): CurveSetData {
  const set: CurveSetData = {
    format: FORMAT,
    version: VERSION,
    view: { cx: m.view.cx, cy: m.view.cy, pxPerUnit: m.view.pxPerUnit },
    curves: m.all.map((c) => ({
      definition: c.definition.id,
      name: c.name,
      color: c.color,
      lineSize: c.lineSize,
      params: c.params,
      areas: areasToData(c.areas),
    })),
  };
  if (m.currentCurve) set.current = m.currentCurve.name;
  return set;
}

export function stringifyCurveSet(set: CurveSetData): string {
  return JSON.stringify(set, null, 2);
}

/** Replaces all curves of the manager by the (checked) set. */
export function applyCurveSet(m: CurveManager, set: CurveSetData): void {
  m.removeAll();
  for (const c of set.curves) {
    const def = getDefinition(c.definition);
    if (!def) throw new Error(`unknown definition "${c.definition}"`);
    const curve = m.addCurve(def, c.name, c.params, c.color);
    m.setCurveLineSize(curve, c.lineSize);
    m.setCurveAreas(curve, dataToAreas(c.areas));
  }
  if (set.view) m.setView(set.view.cx, set.view.cy, set.view.pxPerUnit);
  const cur = set.current !== undefined ? m.getByName(set.current) : undefined;
  if (cur) m.setCurrentCurve(cur);
}

// ---- checking ----

const TOP_KEYS = ["format", "version", "view", "current", "curves"];
const CURVE_KEYS = ["definition", "name", "color", "lineSize", "params", "areas"];

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Hints per field for the editor (shown when a field has focus). */
export const FIELD_HINTS: Record<string, string> = {
  format: `Always "${FORMAT}".`,
  version: `File format version, currently ${VERSION}.`,
  "view.cx": "x of the view centre in units.",
  "view.cy": "y of the view centre in units.",
  "view.pxPerUnit": `Zoom in pixels per unit, ${MIN_PX_PER_UNIT} to ${MAX_PX_PER_UNIT}. The old Scale is 1 divided by this (Scale 0.1 = 10).`,
  current: "Name of the current curve (optional).",
  definition: `Curve family: ${definitions.map((d) => d.id).join(", ")}, or an own formula like formula:a*sin(b*x)+c.`,
  name: "Name of the curve, must not be empty. Names may repeat, but unique names are easier to use in the console.",
  color: `A palette name (${palette.map((p) => p.name).join(", ")}) or #rrggbb.`,
  lineSize: `Line width in pixels, whole number ${MIN_LINE_SIZE} to ${MAX_LINE_SIZE}.`,
  areas: 'Where x is defined: min..max, several separated by ";". An empty bound is unbounded, ".." is everything. Example: -5..-1; 1..5',
};

export function factorHint(def: CurveDefinition, name: string): string {
  const p = factorsOf(def).find((f) => f.name === name);
  if (!p) return "";
  return `Factor ${name}: ${p.min} to ${p.max}, default ${p.default}. Values outside are limited.`;
}

export function checkCurveSet(text: string): CheckResult {
  const errors: Issue[] = [];
  const notes: Issue[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const note = (path: string, message: string) => notes.push({ path, message });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    err("$", `not valid JSON: ${(e as Error).message}`);
    return { errors, notes, set: null };
  }
  if (!isObject(raw)) {
    err("$", "the file must contain one JSON object");
    return { errors, notes, set: null };
  }
  for (const k of Object.keys(raw)) if (!TOP_KEYS.includes(k)) note(k, "unknown key, ignored");
  if (raw.format !== FORMAT) err("format", `must be "${FORMAT}"`);
  if (raw.version !== VERSION) err("version", `must be ${VERSION}`);

  let view: ViewData | undefined;
  if (raw.view !== undefined) {
    if (!isObject(raw.view)) err("view", "must be an object with cx, cy and pxPerUnit");
    else {
      const v = raw.view;
      for (const k of ["cx", "cy", "pxPerUnit"]) {
        if (typeof v[k] !== "number" || !Number.isFinite(v[k])) err(`view.${k}`, "must be a finite number");
      }
      if (typeof v.pxPerUnit === "number" && v.pxPerUnit <= 0) err("view.pxPerUnit", "must be larger than 0");
      if (errors.every((e) => !e.path.startsWith("view"))) {
        let ppu = v.pxPerUnit as number;
        if (ppu < MIN_PX_PER_UNIT || ppu > MAX_PX_PER_UNIT) {
          note("view.pxPerUnit", `will be limited to ${MIN_PX_PER_UNIT}..${MAX_PX_PER_UNIT}`);
          ppu = Math.min(MAX_PX_PER_UNIT, Math.max(MIN_PX_PER_UNIT, ppu));
        }
        view = { cx: v.cx as number, cy: v.cy as number, pxPerUnit: ppu };
      }
    }
  }

  if (raw.current !== undefined && typeof raw.current !== "string") err("current", "must be a text");

  const curves: CurveData[] = [];
  if (!Array.isArray(raw.curves)) err("curves", "must be a list");
  else {
    if (raw.curves.length === 0) note("curves", "no curves");
    raw.curves.forEach((item, i) => {
      const at = `curves[${i}]`;
      if (!isObject(item)) return err(at, "must be an object");
      for (const k of Object.keys(item)) if (!CURVE_KEYS.includes(k)) note(`${at}.${k}`, "unknown key, ignored");
      const before = errors.length;

      const def = typeof item.definition === "string" ? getDefinition(item.definition) : undefined;
      if (!def) {
        const why = typeof item.definition === "string" ? resolveDefinition(item.definition).error : undefined;
        err(`${at}.definition`, why ? `the own formula is wrong: ${why}` : `unknown curve family ${JSON.stringify(item.definition)}; use ${definitions.map((d) => d.id).join(", ")} or formula:<expression>`);
      }

      let name = `Curve${i + 1}`;
      if (item.name === undefined) note(`${at}.name`, `missing, will be called ${name}`);
      else if (typeof item.name !== "string" || item.name.trim() === "") err(`${at}.name`, "must be a text that is not empty");
      else name = item.name.trim();

      let color = nextColor(i);
      if (item.color === undefined) note(`${at}.color`, `missing, will be ${color}`);
      else if (typeof item.color !== "string" || !isValidColor(item.color)) err(`${at}.color`, `must be a palette name (${palette.map((p) => p.name).join(", ")}) or #rrggbb`);
      else color = item.color;

      let lineSize = 1;
      if (item.lineSize === undefined) note(`${at}.lineSize`, "missing, will be 1");
      else if (typeof item.lineSize !== "number" || !Number.isInteger(item.lineSize) || item.lineSize < MIN_LINE_SIZE || item.lineSize > MAX_LINE_SIZE)
        err(`${at}.lineSize`, `must be a whole number from ${MIN_LINE_SIZE} to ${MAX_LINE_SIZE}`);
      else lineSize = item.lineSize;

      const params: Record<string, number> = def ? defaultValues(def) : {};
      if (item.params !== undefined) {
        if (!isObject(item.params)) err(`${at}.params`, "must be an object like {\"a\": 1}");
        else if (def) {
          const factors = factorsOf(def);
          for (const [k, v] of Object.entries(item.params)) {
            const f = factors.find((p) => p.name === k);
            if (!f) err(`${at}.params.${k}`, `unknown factor; ${def.name} has ${factors.map((p) => p.name).join(", ")}`);
            else if (typeof v !== "number" || !Number.isFinite(v)) err(`${at}.params.${k}`, "must be a finite number");
            else {
              if (v < (f.min ?? -Infinity) || v > (f.max ?? Infinity)) note(`${at}.params.${k}`, `will be limited to ${f.min}..${f.max}`);
              params[k] = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, v));
            }
          }
        }
      } else note(`${at}.params`, "missing, the default values are used");

      let areas: AreaData[] = def ? areasToData(def.areas) : [{ min: null, max: null }];
      if (item.areas !== undefined) {
        if (!Array.isArray(item.areas) || item.areas.length === 0) err(`${at}.areas`, "must be a list with at least one area");
        else {
          const out: AreaData[] = [];
          item.areas.forEach((a, j) => {
            const ap = `${at}.areas[${j}]`;
            if (!isObject(a)) return err(ap, "must be an object like {\"min\": -5, \"max\": 5}");
            const ok = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v));
            if (!ok(a.min) || !ok(a.max)) return err(ap, "min and max must be a finite number or null (unbounded)");
            const min = a.min as number | null;
            const max = a.max as number | null;
            if (min !== null && max !== null && min > max) return err(ap, "min must not be larger than max");
            out.push({ min, max });
          });
          areas = out;
        }
      }

      if (errors.length === before && def) curves.push({ definition: def.id, name, color, lineSize, params, areas });
    });
  }

  const names = new Set<string>();
  for (const c of curves) {
    if (names.has(c.name)) note("curves", `the name "${c.name}" is used more than once`);
    names.add(c.name);
  }
  if (typeof raw.current === "string" && errors.length === 0 && !names.has(raw.current)) note("current", `no curve is called "${raw.current}"`);

  if (errors.length) return { errors, notes, set: null };
  const set: CurveSetData = { format: FORMAT, version: VERSION, curves };
  if (view) set.view = view;
  if (typeof raw.current === "string" && names.has(raw.current)) set.current = raw.current;
  return { errors, notes, set };
}
