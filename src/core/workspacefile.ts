// Workspace as JSON: all windows with their curve sets, positions and grid options.
import type { CurveSetData, Issue } from "./files.ts";
import { checkCurveSet } from "./files.ts";
import { MAX_WINDOWS } from "./workspace.ts";

export const WORKSPACE_FORMAT = "curves-workspace";
export const WORKSPACE_VERSION = 1;
export const MIN_WINDOW_SIZE = 160;

export interface BoundsData {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridData {
  show: boolean;
  alt: boolean;
}

export interface WindowData {
  name: string;
  bounds?: BoundsData;
  grid?: GridData;
  set: CurveSetData;
}

export interface WorkspaceData {
  format: typeof WORKSPACE_FORMAT;
  version: typeof WORKSPACE_VERSION;
  /** Name of the active window. */
  active?: string;
  windows: WindowData[];
}

export interface WorkspaceCheck {
  errors: Issue[];
  notes: Issue[];
  workspace: WorkspaceData | null;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** File names: letters, digits, space and . _ - only. */
export function safeFileName(name: string, fallback: string): string {
  const s = name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().replace(/^\.+/, "");
  return s || fallback;
}

export function stringifyWorkspace(w: WorkspaceData): string {
  return JSON.stringify(w, null, 2);
}

/** Checks an already parsed value (used for files and for saved settings). */
export function checkWorkspaceValue(raw: unknown): WorkspaceCheck {
  const errors: Issue[] = [];
  const notes: Issue[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const note = (path: string, message: string) => notes.push({ path, message });
  const fail = (): WorkspaceCheck => ({ errors, notes, workspace: null });

  if (!isObject(raw)) {
    err("$", "the file must contain one JSON object");
    return fail();
  }
  if (raw.format !== WORKSPACE_FORMAT) err("format", `must be "${WORKSPACE_FORMAT}"`);
  if (raw.version !== WORKSPACE_VERSION) err("version", `must be ${WORKSPACE_VERSION}`);
  if (raw.active !== undefined && typeof raw.active !== "string") err("active", "must be a text");

  const windows: WindowData[] = [];
  if (!Array.isArray(raw.windows)) err("windows", "must be a list");
  else if (raw.windows.length < 1) err("windows", "needs at least one window");
  else if (raw.windows.length > MAX_WINDOWS) err("windows", `at most ${MAX_WINDOWS} windows`);
  else {
    const names = new Set<string>();
    raw.windows.forEach((item, i) => {
      const p = `windows[${i}]`;
      if (!isObject(item)) return err(p, "must be an object with name and set");
      let ok = true;
      const name = typeof item.name === "string" ? item.name.trim() : "";
      if (!name) {
        err(`${p}.name`, "must not be empty");
        ok = false;
      } else if (names.has(name)) {
        err(`${p}.name`, `"${name}" is used by another window, names must be different`);
        ok = false;
      }
      names.add(name);

      let bounds: BoundsData | undefined;
      if (item.bounds !== undefined) {
        const b = item.bounds;
        if (!isObject(b) || ["x", "y", "w", "h"].some((k) => typeof b[k] !== "number" || !Number.isFinite(b[k]))) {
          err(`${p}.bounds`, "must be an object with finite numbers x, y, w and h");
          ok = false;
        } else {
          let w = b.w as number;
          let h = b.h as number;
          if (w < MIN_WINDOW_SIZE || h < MIN_WINDOW_SIZE) {
            note(`${p}.bounds`, `size will be at least ${MIN_WINDOW_SIZE}`);
            w = Math.max(w, MIN_WINDOW_SIZE);
            h = Math.max(h, MIN_WINDOW_SIZE);
          }
          bounds = { x: Math.round(b.x as number), y: Math.round(b.y as number), w: Math.round(w), h: Math.round(h) };
        }
      }

      let grid: GridData | undefined;
      if (item.grid !== undefined) {
        const g = item.grid;
        if (!isObject(g) || typeof g.show !== "boolean" || typeof g.alt !== "boolean") {
          err(`${p}.grid`, "must be an object with show and alt (true or false)");
          ok = false;
        } else grid = { show: g.show, alt: g.alt };
      }

      if (item.set === undefined) {
        err(`${p}.set`, "missing, the curve set of this window");
        return;
      }
      const r = checkCurveSet(JSON.stringify(item.set));
      for (const e of r.errors) err(`${p}.set${e.path === "$" ? "" : "." + e.path}`, e.message);
      for (const n of r.notes) note(`${p}.set.${n.path}`, n.message);
      if (ok && r.set) windows.push({ name, ...(bounds ? { bounds } : {}), ...(grid ? { grid } : {}), set: r.set });
    });
  }
  for (const k of Object.keys(raw)) if (!["format", "version", "active", "windows"].includes(k)) note(k, "unknown key, ignored");

  if (errors.length) return fail();
  const ws: WorkspaceData = { format: WORKSPACE_FORMAT, version: WORKSPACE_VERSION, windows };
  if (typeof raw.active === "string") {
    if (windows.some((w) => w.name === raw.active)) ws.active = raw.active;
    else note("active", "no window with this name, the first window is used");
  }
  return { errors, notes, workspace: ws };
}

export function checkWorkspace(text: string): WorkspaceCheck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { errors: [{ path: "$", message: `not valid JSON: ${(e as Error).message}` }], notes: [], workspace: null };
  }
  return checkWorkspaceValue(raw);
}

/** Which kind of file is this text? Used by Open. */
export function fileKind(text: string): "workspace" | "curves" {
  try {
    const raw = JSON.parse(text) as unknown;
    if (isObject(raw) && raw.format === WORKSPACE_FORMAT) return "workspace";
  } catch {
    /* the curve check reports the JSON error */
  }
  return "curves";
}
