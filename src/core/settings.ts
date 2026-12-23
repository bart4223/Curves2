// What the app remembers between visits: panel positions, and all graph windows with their curve sets.
import type { WorkspaceData } from "./workspacefile.ts";
import { checkWorkspaceValue } from "./workspacefile.ts";

export interface PanelLayout {
  x: number;
  y: number;
  open: boolean;
}

export interface AppSettings {
  /** Modern look. */
  modern: boolean;
  /** Restore the windows and their curves at the start. */
  restore: boolean;
}

export interface Settings {
  layout: Record<string, PanelLayout>;
  app: AppSettings;
  /** The windows (position, size, grid, curves). null: nothing saved yet. */
  workspace: WorkspaceData | null;
}

export function defaultSettings(): Settings {
  return { layout: {}, app: { modern: false, restore: false }, workspace: null };
}

/** Takes whatever was stored; broken parts are dropped, never thrown. Returns null if nothing usable. */
export function parseSettings(raw: unknown): Settings | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out = defaultSettings();
  if (typeof r.layout === "object" && r.layout !== null && !Array.isArray(r.layout)) {
    for (const [id, v] of Object.entries(r.layout as Record<string, unknown>)) {
      if (typeof v !== "object" || v === null) continue;
      const p = v as Record<string, unknown>;
      if (typeof p.x !== "number" || typeof p.y !== "number" || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      out.layout[id] = { x: Math.round(p.x), y: Math.round(p.y), open: p.open === true };
    }
  }
  if (typeof r.app === "object" && r.app !== null) {
    const a = r.app as Record<string, unknown>;
    if (typeof a.modern === "boolean") out.app.modern = a.modern;
    if (typeof a.restore === "boolean") out.app.restore = a.restore;
  }
  if (r.workspace !== undefined) out.workspace = checkWorkspaceValue(r.workspace).workspace;
  return out;
}
