// The command table: one source for the console, the Mac menu, the help and the tab completion.
// A line is `Object.Method params`, `//` starts a comment.
import type { Curve } from "./curve.ts";
import type { CurveDefinition } from "./definition.ts";
import { definitions, factorsOf, getDefinition, resolveDefinition } from "./definition.ts";
import { isFormulaId } from "./formula.ts";
import { dataToAreas, parseAreasText } from "./files.ts";
import type { CurveManager } from "./manager.ts";
import { isValidColor, palette } from "./palette.ts";
import { SCALE_PRESETS } from "./view.ts";
import type { AnalysisKey, AnalysisOptions } from "./analysis.ts";
import type { AreaOptions } from "./integral.ts";
import { describeIntegral, integralBetween, integralOfCurve } from "./integral.ts";
import { ANALYSIS_KEYS, clean, extremaOfCurve, intersectionsOf, rootsOfCurve, tangentAt, tangentEquation } from "./analysis.ts";
import type { AnimMode } from "./animation.ts";
import { ANIM_MODES } from "./animation.ts";
import type { WindowEntry, Workspace } from "./workspace.ts";
import type { GridData } from "./workspacefile.ts";
import { samples } from "./samples.ts";
import type { ThemeMode } from "./settings.ts";
import type { SettingsPart } from "./settingsfile.ts";
import { SETTINGS_PARTS } from "./settingsfile.ts";
import type { ExportScheme } from "./svgcontext.ts";
import { EXPORT_SCHEMES } from "./svgcontext.ts";

export class CommandError extends Error {}

/** What the commands need from the app beyond the workspace. The UI implements it. */
/** What the animation commands need from the app. Each call works on the active window's current curve. */
export interface AnimControl {
  start(factor: string, from: number, to: number, seconds: number, mode: AnimMode): string;
  /** Without a factor: all animations of the active window; with one: that factor of the current curve. */
  play(factor?: string): string;
  pause(factor?: string): string;
  stop(factor?: string): string;
  step(n: number, factor?: string): string;
  /** Ends the animation(s) for good; the factors keep their values. */
  remove(factor?: string): string;
  status(): string;
}

export interface CommandEnv {
  anim: AnimControl;
  workspace: Workspace;
  getGrid(w: WindowEntry): GridData;
  setGrid(w: WindowEntry, g: GridData): void;
  getAnalysis(w: WindowEntry): AnalysisOptions;
  /** The curve the current one is compared with (id), or null. */
  getCompare(w: WindowEntry): string | null;
  setCompare(w: WindowEntry, curveId: string | null): void;
  setAnalysis(w: WindowEntry, key: AnalysisKey, on: boolean): void;
  getArea(w: WindowEntry): AreaOptions;
  setArea(w: WindowEntry, a: Partial<AreaOptions>): void;
  resetAll(): void;
  arrangeWindows(): void;
  panelNames(): string[];
  setPanel(name: string, mode: "toggle" | "show" | "hide"): void;
  getTheme(): ThemeMode;
  /** What is shown now (auto follows the system). */
  isDark(): boolean;
  setTheme(mode: ThemeMode): void;
  getApp(key: "modern" | "restore"): boolean;
  setApp(key: "modern" | "restore", value: boolean): void;
  clearLog(): void;
  saveLog(): Promise<string>;
  openFile(): Promise<string>;
  saveFile(): Promise<string>;
  saveAll(): Promise<string>;
  saveSettings(): Promise<string>;
  /** null: ask which parts, "all": everything the file holds. */
  openSettings(parts: SettingsPart[] | "all" | null): Promise<string>;
  exportImage(format: "png" | "svg", scale: number, scheme: ExportScheme): Promise<string>;
  openSample(id: string, asNew: boolean): string;
  random(): number;
}

export type CmdParamKind = "text" | "number" | "family" | "curve" | "window" | "color" | "factor" | "onoff" | "theme" | "animmode" | "scheme" | "panel" | "command" | "sample" | "new" | "rest";

export interface CmdParam {
  name: string;
  kind: CmdParamKind;
  optional?: boolean;
  description: string;
}

export interface Command {
  name: string;
  params: CmdParam[];
  description: string;
  /** Entry of the Mac menu (command line to run, label, shortcut Cmd+1..9). */
  menu?: { group: string; label: string; line?: string; accel?: string };
  run(env: CommandEnv, args: string[]): void | string | Promise<void | string>;
}

// ---------- scanning a line ----------

export interface Token {
  text: string;
  start: number;
  end: number;
  quoted: boolean;
}

export interface Scan {
  tokens: Token[];
  /** The line ended inside a quote. */
  unclosed: boolean;
}

/** Splits a line at spaces; "double quotes" keep spaces together; `//` outside quotes ends the line. */
export function scan(line: string): Scan {
  const tokens: Token[] = [];
  let i = 0;
  let unclosed = false;
  while (i < line.length) {
    const c = line[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "/" && line[i + 1] === "/") break;
    const start = i;
    let text = "";
    let quoted = false;
    while (i < line.length && line[i] !== " " && line[i] !== "\t") {
      if (line[i] === '"') {
        quoted = true;
        i++;
        const close = line.indexOf('"', i);
        if (close < 0) {
          text += line.slice(i);
          i = line.length;
          unclosed = true;
        } else {
          text += line.slice(i, close);
          i = close + 1;
        }
      } else if (line[i] === "/" && line[i + 1] === "/" && !text && i === start) {
        break;
      } else {
        text += line[i++];
      }
    }
    tokens.push({ text, start, end: i, quoted });
  }
  return { tokens, unclosed };
}

export function quoteIfNeeded(s: string): string {
  return /[\s"]|^\/\//.test(s) || s === "" ? `"${s.replace(/"/g, "")}"` : s;
}

// ---------- helpers for the commands ----------

function onoff(v: string | undefined, current: boolean): boolean {
  if (v === undefined || v.toLowerCase() === "toggle") return !current;
  const s = v.toLowerCase();
  if (["on", "true", "yes", "1"].includes(s)) return true;
  if (["off", "false", "no", "0"].includes(s)) return false;
  throw new CommandError(`"${v}" is not on or off`);
}

/** dark/on, light/off, auto (system), toggle (or nothing) flips what is shown now. */
function themeMode(v: string | undefined, isDark: boolean): ThemeMode {
  if (v === undefined || v.toLowerCase() === "toggle") return isDark ? "light" : "dark";
  const s = v.toLowerCase();
  if (s === "auto" || s === "system") return "auto";
  if (["dark", "on", "true", "yes", "1"].includes(s)) return "dark";
  if (["light", "off", "false", "no", "0"].includes(s)) return "light";
  throw new CommandError(`"${v}" is not dark, light, auto or toggle`);
}

function num(v: string, what: string): number {
  const n = Number(v.replace(",", "."));
  if (v.trim() === "" || !Number.isFinite(n)) throw new CommandError(`${what} must be a number, got "${v}"`);
  return n;
}

export function findFamily(v: string): CurveDefinition {
  if (isFormulaId(v)) {
    const r = resolveDefinition(v);
    if (!r.definition) throw new CommandError(`the own formula is wrong: ${r.error}`);
    return r.definition;
  }
  const s = v.toLowerCase();
  const d = definitions.find((x) => x.id.toLowerCase() === s || x.name.toLowerCase() === s);
  if (!d) throw new CommandError(`unknown curve family "${v}", use ${definitions.map((x) => x.id).join(", ")} or "formula:<expression>"`);
  return d;
}

function find<T extends { id: string; name: string }>(list: readonly T[], v: string, what: string): T {
  let hits = list.filter((x) => x.name === v);
  if (hits.length === 0) hits = list.filter((x) => x.name.toLowerCase() === v.toLowerCase());
  if (hits.length === 0) hits = list.filter((x) => x.id === v);
  if (hits.length === 0) throw new CommandError(`no ${what} named "${v}"`);
  if (hits.length > 1) throw new CommandError(`more than one ${what} is named "${v}", use its id (${hits.map((h) => h.id).join(", ")})`);
  return hits[0];
}

function mgr(env: CommandEnv): CurveManager {
  return env.workspace.active.manager;
}

function curveArg(env: CommandEnv, v: string | undefined): Curve {
  if (v === undefined) {
    const c = mgr(env).currentCurve;
    if (!c) throw new CommandError("there is no current curve");
    return c;
  }
  return find(mgr(env).all, v, "curve");
}

function windowArg(env: CommandEnv, v: string | undefined): WindowEntry {
  return v === undefined ? env.workspace.active : find(env.workspace.windows, v, "window");
}

function fmt(n: number): string {
  return Number(n.toPrecision(6)).toString();
}

// ---------- the table ----------

function schemeOf(v: string | undefined): ExportScheme {
  const m = (v ?? "screen").toLowerCase();
  if (!EXPORT_SCHEMES.includes(m as ExportScheme)) throw new CommandError(`"${v}" is not ${EXPORT_SCHEMES.join(", ")}`);
  return m as ExportScheme;
}

const P = {
  family: { name: "family", kind: "family", description: "poly1, poly2 or poly3 (line, parabola, cubic)" } as CmdParam,
  curveOpt: { name: "curve", kind: "curve", optional: true, description: "curve name or id, default: the current curve" } as CmdParam,
  curve: { name: "curve", kind: "curve", description: "curve name or id" } as CmdParam,
  windowOpt: { name: "window", kind: "window", optional: true, description: "window name or id, default: the active window" } as CmdParam,
  window: { name: "window", kind: "window", description: "window name or id" } as CmdParam,
  theme: { name: "mode", kind: "theme", optional: true, description: "dark (on), light (off), auto (follow the system) or toggle (default)" } as CmdParam,
  scheme: { name: "colours", kind: "scheme", optional: true, description: "screen (as shown, default), light or dark" } as CmdParam,
  animmode: { name: "mode", kind: "animmode", optional: true, description: "loop (default), pingpong or once" } as CmdParam,
  animfactor: { name: "factor", kind: "factor", optional: true, description: "a factor of the current curve; without it all animations of the window" } as CmdParam,
  onoff: { name: "state", kind: "onoff", optional: true, description: "on, off or toggle (default)" } as CmdParam,
};

export const commands: Command[] = [
  {
    name: "help",
    params: [{ name: "command", kind: "command", optional: true, description: "a command name" }],
    description: "List all commands, or show one command with its parameters.",
    run: (_env, a) => helpText(a[0]),
  },
  // ----- windows -----
  {
    name: "window.list",
    params: [],
    description: "List the windows. The active one is marked with *.",
    run: (env) => env.workspace.windows.map((w) => `${w === env.workspace.active ? "*" : " "} ${w.id}  ${w.name}  (${w.manager.all.length} curves)`).join("\n"),
  },
  {
    name: "window.add",
    params: [{ name: "name", kind: "new", optional: true, description: "name of the new window, default: Window2, Window3…" }],
    description: "Open a new empty window and make it active.",
    menu: { group: "Window", label: "New Window", accel: "7" },
    run: (env, a) => {
      try {
        return `window "${env.workspace.add(a[0]).name}" added`;
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
    },
  },
  {
    name: "window.arrange",
    params: [],
    description: "Tile all windows over the free area.",
    menu: { group: "Window", label: "Arrange Windows", accel: "9" },
    run: (env) => {
      env.arrangeWindows();
      return `${env.workspace.windows.length} window(s) arranged`;
    },
  },
  {
    name: "window.remove",
    params: [P.windowOpt],
    description: "Close a window (the last one stays).",
    menu: { group: "Window", label: "Close Window", accel: "8" },
    run: (env, a) => {
      const w = windowArg(env, a[0]);
      try {
        env.workspace.remove(w);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      return `window "${w.name}" closed`;
    },
  },
  {
    name: "window.select",
    params: [P.window],
    description: "Make a window the active one. The other commands act on the active window.",
    run: (env, a) => {
      const w = windowArg(env, a[0]);
      env.workspace.setActive(w);
      return `window "${w.name}" is active`;
    },
  },
  {
    name: "window.rename",
    params: [P.window, { name: "name", kind: "new", description: "the new name" }],
    description: "Rename a window.",
    run: (env, a) => {
      const w = windowArg(env, a[0]);
      try {
        env.workspace.rename(w, a[1]);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      return `window renamed to "${w.name}"`;
    },
  },
  // ----- curves -----
  {
    name: "curve.list",
    params: [],
    description: "List the curves of the active window. The current one is marked with *.",
    run: (env) => {
      const m = mgr(env);
      if (m.all.length === 0) return "no curves";
      return m.all.map((c) => `${c === m.currentCurve ? "*" : " "} ${c.id}  ${c.name}  ${c.formula}  ${c.color}`).join("\n");
    },
  },
  {
    name: "curve.add",
    params: [P.family, { name: "name", kind: "new", optional: true, description: "name of the curve, default: Curve1, Curve2…" }],
    description: "Add a curve with the default factors of its family.",
    run: (env, a) => {
      const c = mgr(env).addCurve(findFamily(a[0]), a[1]);
      return `curve "${c.name}" added: ${c.formula}`;
    },
  },
  {
    name: "curve.random",
    params: [{ ...P.family, optional: true }, { name: "name", kind: "new", optional: true, description: "name of the curve" }],
    description: "Add a curve with random factors (family: random if omitted).",
    run: (env, a) => {
      const def = a[0] ? findFamily(a[0]) : definitions[Math.floor(env.random() * definitions.length)];
      const params: Record<string, number> = {};
      for (const p of factorsOf(def)) {
        const lo = Math.max(p.min ?? -10, -10);
        const hi = Math.min(p.max ?? 10, 10);
        // factors of the higher powers stay small so the curve is still visible
        const span = (hi - lo) * (p.name === "a" ? 0.3 : 0.15);
        params[p.name] = Math.round((env.random() * span - span / 2) * 100) / 100;
      }
      const c = mgr(env).addCurve(def, a[1], params);
      return `curve "${c.name}" added: ${c.formula}`;
    },
  },
  {
    name: "curve.remove",
    params: [P.curveOpt],
    description: "Remove a curve.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      mgr(env).removeCurve(c);
      return `curve "${c.name}" removed`;
    },
  },
  {
    name: "curve.select",
    params: [P.curve],
    description: "Make a curve the current one.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      mgr(env).setCurrentCurve(c);
      return `curve "${c.name}" is current`;
    },
  },
  {
    name: "curve.rename",
    params: [P.curve, { name: "name", kind: "new", description: "the new name" }],
    description: "Rename a curve.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      try {
        mgr(env).renameCurve(c, a[1]);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      return `curve renamed to "${c.name}"`;
    },
  },
  {
    name: "curve.formula",
    params: [P.curve, { name: "formula", kind: "rest", description: "new expression, e.g. a*sin(b*x)+c (only for own formula curves)" }],
    description: "Change the expression of an own formula curve. Factors with the same letter keep their value.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      try {
        mgr(env).setCurveFormula(c, a[1]);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      return `curve "${c.name}": ${c.formula}`;
    },
  },
  {
    name: "curve.color",
    params: [P.curve, { name: "color", kind: "color", description: `palette name (${palette.map((p) => p.name).join(", ")}) or #rrggbb` }],
    description: "Set the colour of a curve.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      mgr(env).setCurveColor(c, a[1].toLowerCase().startsWith("#") ? a[1] : a[1].toLowerCase());
      return `curve "${c.name}" is ${c.color}`;
    },
  },
  {
    name: "curve.param",
    params: [P.curve, { name: "factor", kind: "factor", description: "factor name: a, b, c or d" }, { name: "value", kind: "number", description: "new value, the range of the factor applies" }],
    description: "Set a factor of a curve.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      const def = c.definition;
      const p = factorsOf(def).find((x) => x.name === a[1]);
      if (!p) throw new CommandError(`${def.id} has no factor "${a[1]}", use ${factorsOf(def).map((x) => x.name).join(", ")}`);
      const v = num(a[2], "value");
      if ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max)) throw new CommandError(`${p.name} must be between ${p.min} and ${p.max}`);
      mgr(env).setCurveParam(c, p.name, v);
      return `${c.name}: ${c.formula}`;
    },
  },
  {
    name: "curve.size",
    params: [P.curve, { name: "size", kind: "number", description: "line size in pixels, 1 to 20" }],
    description: "Set the line size of a curve.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      const v = num(a[1], "size");
      if (v < 1 || v > 20) throw new CommandError("the line size must be between 1 and 20");
      mgr(env).setCurveLineSize(c, v);
      return `curve "${c.name}" has line size ${c.lineSize}`;
    },
  },
  {
    name: "curve.areas",
    params: [P.curve, { name: "areas", kind: "rest", description: 'x areas like -5..-1; 1..5 (".." means everything)' }],
    description: "Set the x areas where a curve is defined.",
    run: (env, a) => {
      const c = curveArg(env, a[0]);
      const r = parseAreasText(a[1]);
      if ("error" in r) throw new CommandError(r.error);
      mgr(env).setCurveAreas(c, dataToAreas(r.areas));
      return `curve "${c.name}" is defined on ${a[1]}`;
    },
  },
  // ----- view and grid -----
  {
    name: "view.zoom",
    params: [{ name: "factor", kind: "number", description: "2 zooms in, 0.5 zooms out (around the centre)" }],
    description: "Zoom the view of the active window.",
    run: (env, a) => {
      const f = num(a[0], "factor");
      if (f <= 0) throw new CommandError("the factor must be greater than 0");
      const m = mgr(env);
      m.zoomAt(m.view.width / 2, m.view.height / 2, f);
      return `scale ${fmt(m.view.scale)} (${fmt(m.view.pxPerUnit)} px per unit)`;
    },
  },
  {
    name: "view.scale",
    params: [{ name: "scale", kind: "number", description: `units per pixel, like the old presets ${SCALE_PRESETS.join(", ")}` }],
    description: "Set the scale of the active window (old behaviour: 0.1, 1 or 10).",
    run: (env, a) => {
      const s = num(a[0], "scale");
      if (s <= 0) throw new CommandError("the scale must be greater than 0");
      const m = mgr(env);
      try {
        m.setScale(s);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      return `scale ${fmt(m.view.scale)} (${fmt(m.view.pxPerUnit)} px per unit)`;
    },
  },
  {
    name: "view.center",
    params: [{ name: "x", kind: "number", description: "x of the new centre" }, { name: "y", kind: "number", description: "y of the new centre" }],
    description: "Move the centre of the view to a point.",
    run: (env, a) => {
      const m = mgr(env);
      m.setView(num(a[0], "x"), num(a[1], "y"), m.view.pxPerUnit);
      return `centre is ${fmt(m.view.cx)} / ${fmt(m.view.cy)}`;
    },
  },
  {
    name: "view.reset",
    params: [],
    description: "Back to the start view (also double click in the window).",
    run: (env) => mgr(env).resetView(),
  },
  {
    name: "grid.toggle",
    params: [P.onoff],
    description: "Show or hide the grid of the active window.",
    run: (env, a) => {
      const w = env.workspace.active;
      const g = env.getGrid(w);
      const show = onoff(a[0], g.show);
      env.setGrid(w, { show, alt: g.alt });
      return `grid ${show ? "on" : "off"}`;
    },
  },
  {
    name: "grid.alt",
    params: [P.onoff],
    description: "Alternate grid colour (every second line) in the active window.",
    run: (env, a) => {
      const w = env.workspace.active;
      const g = env.getGrid(w);
      const alt = onoff(a[0], g.alt);
      env.setGrid(w, { show: g.show, alt });
      return `alternate grid colour ${alt ? "on" : "off"}`;
    },
  },
  // ----- analysis -----
  ...ANALYSIS_KEYS.map((key): Command => ({
    name: `analysis.${key}`,
    params: [P.onoff],
    description: {
      roots: "Mark the roots of the current curve in the active window.",
      extrema: "Mark the minima and maxima of the current curve in the active window.",
      derivative: "Draw the derivative of the current curve (dashed).",
      tangent: "Draw the tangent of the current curve at the mouse position.",
      difference: "Draw the difference current curve − compare curve (dotted). See analysis.compare.",
      intersections: "Mark where the current curve meets the compare curve. See analysis.compare.",
      integral: "Hatch the area between the current curve and the x axis (or the compare curve) and show its value. See analysis.area.",
    }[key],
    run: (env, a) => {
      const w = env.workspace.active;
      const on = onoff(a[0], env.getAnalysis(w)[key]);
      env.setAnalysis(w, key, on);
      return `${key} ${on ? "on" : "off"}`;
    },
  })),
  {
    name: "analysis.area",
    params: [{ name: "from", kind: "number", optional: true, description: "left limit, default the left edge of the window" }, { name: "to", kind: "number", optional: true, description: "right limit, default the right edge of the window" }],
    description: "Area under the current curve between two limits (hatched and listed). Without limits the visible part is used. Poles and gaps give no number.",
    run: (env, a) => {
      const w = env.workspace.active;
      const m = w.manager;
      const c = m.currentCurve;
      if (!c) throw new CommandError("there is no current curve");
      if ((a[0] === undefined) !== (a[1] === undefined)) throw new CommandError("give both limits, or none for the visible part");
      const from = a[0] === undefined ? null : num(a[0], "from");
      const to = a[1] === undefined ? null : num(a[1], "to");
      env.setArea(w, { from, to });
      env.setAnalysis(w, "integral", true);
      const area = env.getArea(w);
      const lo = area.from ?? m.view.xMin;
      const hi = area.to ?? m.view.xMax;
      const other = area.between ? m.getById(env.getCompare(w) ?? "") : undefined;
      const second = other && other !== c ? other : undefined;
      const r = second ? integralBetween(c, second, lo, hi) : integralOfCurve(c, lo, hi);
      return `${second ? `${c.name} − ${second.name}` : c.name}, x from ${fmt(lo)} to ${fmt(hi)}: ${describeIntegral(r, !!second)}`;
    },
  },
  {
    name: "analysis.between",
    params: [P.onoff],
    description: "Area between the current curve and the compare curve instead of the x axis (see analysis.compare).",
    run: (env, a) => {
      const w = env.workspace.active;
      const on = onoff(a[0], env.getArea(w).between);
      env.setArea(w, { between: on });
      if (on) env.setAnalysis(w, "integral", true);
      const hasOther = !!env.getCompare(w);
      return `area between curves ${on ? "on" : "off"}${on && !hasOther ? " (pick a compare curve with analysis.compare)" : ""}`;
    },
  },
  {
    name: "analysis.list",
    params: [],
    description: "List roots and extrema of the current curve in the visible part.",
    run: (env) => {
      const m = mgr(env);
      const c = m.currentCurve;
      if (!c) throw new CommandError("there is no current curve");
      const roots = rootsOfCurve(c, m.view.xMin, m.view.xMax);
      const ext = extremaOfCurve(c, m.view.xMin, m.view.xMax);
      const lines = [`${c.name}, x from ${fmt(m.view.xMin)} to ${fmt(m.view.xMax)}`];
      lines.push(roots.length ? `roots: ${roots.map((r) => fmt(clean(r))).join(", ")}` : "roots: none");
      lines.push(ext.length ? `extrema: ${ext.map((e) => `${e.kind} at ${fmt(clean(e.x))} / ${fmt(clean(e.y))}`).join("; ")}` : "extrema: none");
      const other = m.getById(env.getCompare(env.workspace.active) ?? "");
      if (other && other !== c) {
        const hits = intersectionsOf(c, other, m.view.xMin, m.view.xMax);
        lines.push(hits.length ? `with ${other.name}: ${hits.map((p) => `${fmt(clean(p.x))} / ${fmt(clean(p.y))}`).join("; ")}` : `with ${other.name}: no intersections`);
      }
      return lines.join("\n");
    },
  },
  {
    name: "analysis.compare",
    params: [P.curveOpt],
    description: "Compare the current curve with another one (difference, intersections). Without a curve the comparison ends.",
    run: (env, a) => {
      const w = env.workspace.active;
      const m = w.manager;
      const c = m.currentCurve;
      if (a[0] === undefined) {
        env.setCompare(w, null);
        return "comparison off";
      }
      if (!c) throw new CommandError("there is no current curve");
      const other = curveArg(env, a[0]);
      if (other === c) throw new CommandError("pick another curve than the current one");
      env.setCompare(w, other.id);
      const hits = intersectionsOf(c, other, m.view.xMin, m.view.xMax);
      return hits.length
        ? `${c.name} and ${other.name} meet at ${hits.map((p) => `x = ${fmt(clean(p.x))} (y = ${fmt(clean(p.y))})`).join(", ")}`
        : `${c.name} and ${other.name} do not meet in the visible part`;
    },
  },
  {
    name: "analysis.at",
    params: [{ name: "x", kind: "number", description: "position on the x axis" }],
    description: "Value, slope and tangent of the current curve at x.",
    run: (env, a) => {
      const c = mgr(env).currentCurve;
      if (!c) throw new CommandError("there is no current curve");
      const x = num(a[0], "x");
      const t = tangentAt((v) => c.valueAt(v), x);
      if (!t) throw new CommandError(`${c.name} has no value or slope at x = ${fmt(x)}`);
      return `${c.name} at x = ${fmt(x)}: y = ${fmt(t.y)}, slope ${fmt(t.slope)}, tangent ${tangentEquation(t)}`;
    },
  },
  // ----- history of factor changes -----
  ...(["undo", "redo"] as const).map((name): Command => ({
    name: `history.${name}`,
    params: [{ name: "count", kind: "number", optional: true, description: "how many steps, default 1" }],
    description: name === "undo" ? "Take back the last factor change (also Ctrl+Z / Cmd+Z)." : "Do the last undone factor change again (also Ctrl+Shift+Z / Cmd+Shift+Z).",
    menu: { group: "Window", label: name === "undo" ? "Undo Factor Change" : "Redo Factor Change" },
    run: (env, a) => {
      const n = a[0] === undefined ? 1 : Math.floor(num(a[0], "count"));
      if (n < 1 || n > 100) throw new CommandError("count must be from 1 to 100");
      const m = mgr(env);
      let last: { curve: Curve; factor: string; value: number } | null = null;
      let done = 0;
      for (let i = 0; i < n; i++) {
        const r = name === "undo" ? m.undo() : m.redo();
        if (!r) break;
        last = r;
        done++;
      }
      if (!last) return name === "undo" ? "nothing to undo" : "nothing to redo";
      return `${name === "undo" ? "undone" : "redone"} ${done} step${done === 1 ? "" : "s"}: ${last.curve.name} ${last.factor} = ${fmt(last.value)}`;
    },
  })),
  // ----- files, samples, panels, app -----
  {
    name: "file.open",
    params: [],
    description: "Open a curve set or a workspace file.",
    menu: { group: "File", label: "Open…" },
    run: (env) => env.openFile(),
  },
  {
    name: "file.save",
    params: [],
    description: "Save the curves of the active window as a JSON file.",
    menu: { group: "File", label: "Save Window…" },
    run: (env) => env.saveFile(),
  },
  {
    name: "file.saveall",
    params: [],
    description: "Save all windows as one workspace file.",
    menu: { group: "File", label: "Save All…" },
    run: (env) => env.saveAll(),
  },
  {
    name: "file.png",
    params: [{ name: "scale", kind: "number", optional: true, description: "1 to 4 times the window size, default 1" }, P.scheme],
    description: "Save the visible part of the active window as a PNG picture.",
    menu: { group: "File", label: "Export PNG…" },
    run: (env, a) => {
      const scale = a[0] === undefined ? 1 : num(a[0], "scale");
      if (scale < 1 || scale > 4) throw new CommandError("scale must be from 1 to 4");
      return env.exportImage("png", scale, schemeOf(a[1]));
    },
  },
  {
    name: "file.svg",
    params: [P.scheme],
    description: "Save the visible part of the active window as an SVG picture.",
    menu: { group: "File", label: "Export SVG…" },
    run: (env, a) => env.exportImage("svg", 1, schemeOf(a[0])),
  },
  {
    name: "settings.save",
    params: [],
    description: "Save the settings (app switches, panel positions, all windows) as a file, to carry them to the browser page or the Mac app.",
    menu: { group: "File", label: "Save Settings…" },
    run: (env) => env.saveSettings(),
  },
  {
    name: "settings.open",
    params: [{ name: "what", kind: "text", optional: true, description: "all, app, layout or workspace (several with commas); without it a dialog asks" }],
    description: "Take over the settings of a settings file.",
    menu: { group: "File", label: "Open Settings…" },
    run: (env, a) => {
      if (a[0] === undefined) return env.openSettings(null);
      const words = a[0].toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
      if (words.length === 1 && words[0] === "all") return env.openSettings("all");
      const bad = words.find((w) => !SETTINGS_PARTS.includes(w as SettingsPart));
      if (bad || words.length === 0) throw new CommandError(`"${bad ?? a[0]}" is not all, ${SETTINGS_PARTS.join(", ")}`);
      return env.openSettings([...new Set(words)] as SettingsPart[]);
    },
  },
  {
    name: "sample.open",
    params: [{ name: "sample", kind: "sample", description: "sample id or name, e.g. 01 Lines" }, { name: "new", kind: "text", optional: true, description: '"new" opens it in a new window' }],
    description: "Open a ready-made curve set.",
    run: (env, a) => {
      if (a[1] !== undefined && a[1].toLowerCase() !== "new") throw new CommandError(`"${a[1]}": write new, or nothing`);
      return env.openSample(a[0], a[1] !== undefined);
    },
  },
  {
    name: "panel.toggle",
    params: [{ name: "panel", kind: "panel", description: "add, curve, manager, editor, console or help" }],
    description: "Show or hide a panel.",
    run: (env, a) => panelCommand(env, a[0], "toggle"),
  },
  {
    name: "panel.show",
    params: [{ name: "panel", kind: "panel", description: "add, curve, manager, editor, console or help" }],
    description: "Show a panel.",
    run: (env, a) => panelCommand(env, a[0], "show"),
  },
  {
    name: "panel.hide",
    params: [{ name: "panel", kind: "panel", description: "add, curve, manager, editor, console or help" }],
    description: "Hide a panel.",
    run: (env, a) => panelCommand(env, a[0], "hide"),
  },
  {
    name: "anim.start",
    params: [
      { name: "factor", kind: "factor", description: "the factor of the current curve to animate" },
      { name: "from", kind: "number", description: "start value" },
      { name: "to", kind: "number", description: "end value" },
      { name: "seconds", kind: "number", optional: true, description: "seconds for one pass, default 4" },
      P.animmode,
    ],
    description: "Animate a factor of the current curve and start playing. Call it again for other factors or curves; they run side by side.",
    run: (env, a) => {
      const mode = (a[4] ?? "loop").toLowerCase() as AnimMode;
      return env.anim.start(a[0], num(a[1], "from"), num(a[2], "to"), a[3] === undefined ? 4 : num(a[3], "seconds"), mode);
    },
  },
  { name: "anim.play", params: [P.animfactor], description: "Play or resume the animations of the active window, or only one factor of the current curve.", run: (env, a) => env.anim.play(a[0]) },
  { name: "anim.pause", params: [P.animfactor], description: "Pause the animations of the active window, or only one factor of the current curve.", run: (env, a) => env.anim.pause(a[0]) },
  { name: "anim.stop", params: [P.animfactor], description: "Stop the animations and go back to the start values (all of the window, or one factor of the current curve).", run: (env, a) => env.anim.stop(a[0]) },
  { name: "anim.remove", params: [P.animfactor], description: "End the animations for good (all of the window, or one factor of the current curve); the factors keep their values.", run: (env, a) => env.anim.remove(a[0]) },
  {
    name: "anim.step",
    params: [{ name: "steps", kind: "number", optional: true, description: "number of steps (a twentieth of a pass each), negative goes back, default 1" }, P.animfactor],
    description: "Pause and move the animations by steps (all of the window, or one factor of the current curve).",
    run: (env, a) => env.anim.step(a[0] === undefined ? 1 : num(a[0], "steps"), a[1]),
  },
  { name: "anim.status", params: [], description: "List everything that is animated in the active window.", run: (env) => env.anim.status() },
  {
    name: "app.dark",
    params: [P.theme],
    description: "Dark mode: dark, light, auto (follow the system) or toggle (remembered).",
    run: (env, a) => {
      const m = themeMode(a[0], env.isDark());
      env.setTheme(m);
      return m === "auto" ? "colour scheme follows the system" : `${m} mode`;
    },
  },
  {
    name: "app.modern",
    params: [P.onoff],
    description: "Modern look on or off (remembered).",
    run: (env, a) => {
      const v = onoff(a[0], env.getApp("modern"));
      env.setApp("modern", v);
      return `modern look ${v ? "on" : "off"}`;
    },
  },
  {
    name: "app.restore",
    params: [P.onoff],
    description: "Restore the windows and their curves at the next start (remembered).",
    run: (env, a) => {
      const v = onoff(a[0], env.getApp("restore"));
      env.setApp("restore", v);
      return `restore on start ${v ? "on" : "off"}`;
    },
  },
  {
    name: "log.clear",
    params: [],
    description: "Clear the console log.",
    run: (env) => env.clearLog(),
  },
  {
    name: "log.save",
    params: [],
    description: "Save the console log as Curves-log.txt.",
    run: (env) => env.saveLog(),
  },
  {
    name: "reset.all",
    params: [],
    description: "Close all windows and start over with one window and the two start curves. Saved settings stay.",
    menu: { group: "Window", label: "Reset All" },
    run: (env) => {
      env.resetAll();
      return "all windows reset";
    },
  },
];

function panelCommand(env: CommandEnv, name: string, mode: "toggle" | "show" | "hide"): string {
  const names = env.panelNames();
  const n = names.find((x) => x === name.toLowerCase());
  if (!n) throw new CommandError(`unknown panel "${name}", use ${names.join(", ")}`);
  env.setPanel(n, mode);
  return "";
}

export function findCommand(name: string): Command | undefined {
  const s = name.toLowerCase();
  return commands.find((c) => c.name === s);
}

export function usage(c: Command): string {
  return [c.name, ...c.params.map((p) => (p.optional ? `[${p.name}]` : `<${p.name}>`))].join(" ");
}

export function helpText(name?: string): string {
  if (name) {
    const c = findCommand(name);
    if (!c) throw new CommandError(`unknown command "${name}"`);
    return [usage(c), `  ${c.description}`, ...c.params.map((p) => `  ${p.name}: ${p.description}`)].join("\n");
  }
  const width = Math.max(...commands.map((c) => usage(c).length));
  return [
    "Commands (type help <command> for details, Tab completes):",
    ...commands.map((c) => `  ${usage(c).padEnd(width)}  ${c.description}`),
    "A line is Object.Method params. Use \"quotes\" for names with spaces. // starts a comment.",
    "You can paste several lines: they run in order and stop at the first error.",
  ].join("\n");
}

// ---------- checking and running ----------

export interface ParsedLine {
  command: Command;
  args: string[];
}

/** Checks one line without touching any state. Returns null for an empty line or a comment. */
export function parseLine(line: string): ParsedLine | null {
  const { tokens, unclosed } = scan(line);
  if (tokens.length === 0) return null;
  if (unclosed) throw new CommandError("a quote is not closed");
  const command = findCommand(tokens[0].text);
  if (!command) {
    const near = commands.filter((c) => c.name.startsWith(tokens[0].text.toLowerCase().split(".")[0])).slice(0, 5);
    throw new CommandError(`unknown command "${tokens[0].text}"${near.length ? `, did you mean ${near.map((c) => c.name).join(", ")}?` : ", type help"}`);
  }
  let args = tokens.slice(1).map((t) => t.text);
  const last = command.params[command.params.length - 1];
  if (last?.kind === "rest" && args.length > command.params.length) {
    // the rest of the line (areas contain spaces)
    const restStart = tokens[command.params.length].start;
    const rest = line.slice(restStart).replace(/\s*\/\/.*$/, "").trim();
    args = [...args.slice(0, command.params.length - 1), rest];
  }
  const required = command.params.filter((p) => !p.optional).length;
  if (args.length < required) throw new CommandError(`${command.name} needs ${command.params[args.length].name}: ${usage(command)}`);
  if (args.length > command.params.length) throw new CommandError(`${command.name} has too many parameters: ${usage(command)}`);
  command.params.forEach((p, i) => {
    const v = args[i];
    if (v === undefined) return;
    if (p.kind === "number") num(v, p.name);
    else if (p.kind === "family") findFamily(v);
    else if (p.kind === "color" && !isValidColor(v.startsWith("#") ? v : v.toLowerCase())) throw new CommandError(`"${v}" is not a colour, use ${palette.map((c) => c.name).join(", ")} or #rrggbb`);
    else if (p.kind === "onoff") onoff(v, false);
    else if (p.kind === "theme") themeMode(v, false);
    else if (p.kind === "scheme") schemeOf(v);
    else if (p.kind === "animmode" && !ANIM_MODES.includes(v.toLowerCase() as AnimMode)) throw new CommandError(`"${v}" is not ${ANIM_MODES.join(", ")}`);
    else if (p.kind === "factor" && !/^[a-z]$/i.test(v)) throw new CommandError(`"${v}" is not a factor name`);
    else if (p.kind === "command" && !findCommand(v)) throw new CommandError(`unknown command "${v}"`);
  });
  if (command.name === "curve.areas") {
    const r = parseAreasText(args[1]);
    if ("error" in r) throw new CommandError(r.error);
  }
  return { command, args };
}

export async function runLine(env: CommandEnv, line: string): Promise<string> {
  const p = parseLine(line);
  if (!p) return "";
  try {
    const out = await p.command.run(env, p.args);
    return typeof out === "string" ? out : "";
  } catch (e) {
    if (e instanceof CommandError) throw e;
    throw new CommandError((e as Error).message ?? String(e));
  }
}

export interface ScriptResult {
  executed: number;
  output: Array<{ line: number; text: string; out: string }>;
  error?: { line: number; text: string; message: string };
}

/** Checks all lines first, then runs them one by one. Stops at the first error and says its line number. */
export async function runScript(env: CommandEnv, script: string): Promise<ScriptResult> {
  const lines = script.split(/\r?\n/);
  const result: ScriptResult = { executed: 0, output: [] };
  for (let i = 0; i < lines.length; i++) {
    try {
      parseLine(lines[i]);
    } catch (e) {
      result.error = { line: i + 1, text: lines[i].trim(), message: (e as Error).message };
      return result;
    }
  }
  for (let i = 0; i < lines.length; i++) {
    if (!scan(lines[i]).tokens.length) continue;
    try {
      const out = await runLine(env, lines[i]);
      result.output.push({ line: i + 1, text: lines[i].trim(), out });
      result.executed++;
    } catch (e) {
      result.error = { line: i + 1, text: lines[i].trim(), message: (e as Error).message };
      return result;
    }
  }
  return result;
}

// ---------- completion ----------

export interface Completion {
  /** Position in the input where the token being completed starts. */
  from: number;
  /** All candidates for that token, as they would be written (quoted when needed). */
  candidates: string[];
}

function optionsFor(env: CommandEnv, p: CmdParam, before: string[]): string[] {
  switch (p.kind) {
    case "family":
      return definitions.map((d) => d.id);
    case "curve":
      return mgr(env).all.map((c) => c.name);
    case "window":
      return env.workspace.windows.map((w) => w.name);
    case "color":
      return palette.map((c) => c.name);
    case "onoff":
      return ["on", "off", "toggle"];
    case "theme":
      return ["dark", "light", "auto", "toggle"];
    case "animmode":
      return [...ANIM_MODES];
    case "scheme":
      return [...EXPORT_SCHEMES];
    case "panel":
      return env.panelNames();
    case "command":
      return commands.map((c) => c.name);
    case "sample":
      return samples.map((s) => s.name);
    case "factor": {
      const c = before[0] ? mgr(env).all.find((x) => x.name === before[0] || x.id === before[0]) : mgr(env).currentCurve;
      return (c ? factorsOf(c.definition) : factorsOf(definitions[2])).map((f) => f.name);
    }
    case "text":
      return p.name === "new" ? ["new"] : p.name === "what" ? ["all", ...SETTINGS_PARTS] : [];
    default:
      return [];
  }
}

/** What can be typed at the end of this input? Empty candidates: nothing to suggest. */
export function complete(env: CommandEnv, input: string): Completion {
  const { tokens, unclosed } = scan(input);
  if (input.includes("//") && !unclosed && tokens.length === 0) return { from: input.length, candidates: [] };
  const endsWithSpace = /\s$/.test(input) && !unclosed;
  const index = endsWithSpace ? tokens.length : Math.max(0, tokens.length - 1);
  const partial = endsWithSpace || tokens.length === 0 ? "" : tokens[tokens.length - 1].text;
  const from = endsWithSpace || tokens.length === 0 ? input.length : tokens[tokens.length - 1].start;
  let pool: string[];
  if (index === 0) pool = commands.map((c) => c.name);
  else {
    const cmd = findCommand(tokens[0].text);
    if (!cmd) return { from, candidates: [] };
    const p = cmd.params[index - 1];
    if (!p) return { from, candidates: [] };
    pool = optionsFor(env, p, tokens.slice(1, index).map((t) => t.text));
  }
  const low = partial.toLowerCase();
  const candidates = pool.filter((s) => s.toLowerCase().startsWith(low)).map(quoteIfNeeded);
  return { from, candidates };
}

/** The text that Tab would insert: the common start of all candidates (plus a space when only one is left). */
export function applyTab(input: string, c: Completion): string | null {
  if (c.candidates.length === 0) return null;
  const first = c.candidates[0];
  let common = first;
  for (const s of c.candidates) {
    let i = 0;
    while (i < common.length && i < s.length && common[i].toLowerCase() === s[i].toLowerCase()) i++;
    common = common.slice(0, i);
  }
  const done = c.candidates.length === 1;
  const text = input.slice(0, c.from) + (done ? first : common) + (done ? " " : "");
  return text === input ? null : text;
}

/** The grey suggestion: the rest of the first candidate. */
export function suggestion(input: string, c: Completion): string {
  if (c.candidates.length === 0) return "";
  const typed = input.slice(c.from);
  const first = c.candidates[0];
  return first.toLowerCase().startsWith(typed.toLowerCase()) ? first.slice(typed.length) : "";
}


// ---------- Mac menu ----------

export interface MenuEntry {
  group: "File" | "View" | "Window";
  label: string;
  /** The command line the item runs. */
  line: string;
  /** Cmd+1 to Cmd+9 only. */
  accel?: string;
  /** A checkbox that shows an app setting. */
  check?: "modern" | "restore";
}

/** Everything in the menu comes from the command table (plus one entry per panel). */
export function menuEntries(): MenuEntry[] {
  const out: MenuEntry[] = [
    { group: "View", label: "Add Curve", line: "panel.toggle add", accel: "1" },
    { group: "View", label: "Curve Properties", line: "panel.toggle curve", accel: "2" },
    { group: "View", label: "Window Properties", line: "panel.toggle manager", accel: "3" },
    { group: "View", label: "Editor", line: "panel.toggle editor", accel: "4" },
    { group: "View", label: "Console", line: "panel.toggle console", accel: "5" },
    { group: "View", label: "Help", line: "panel.toggle help", accel: "6" },
    { group: "View", label: "Animation", line: "panel.toggle animation" },
    { group: "View", label: "Analysis", line: "panel.toggle analysis" },
    { group: "View", label: "Toggle Dark Mode", line: "app.dark toggle" },
    { group: "View", label: "Modern Look", line: "app.modern", check: "modern" },
    { group: "View", label: "Restore on Start", line: "app.restore", check: "restore" },
  ];
  for (const c of commands) if (c.menu) out.push({ group: c.menu.group as MenuEntry["group"], label: c.menu.label, line: c.menu.line ?? c.name, accel: c.menu.accel });
  out.push({ group: "File", label: "Save Log…", line: "log.save" });
  return out;
}
