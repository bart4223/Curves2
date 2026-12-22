// What the app remembers between visits: panel positions, and all graph windows with their curve sets.
import type { WorkspaceData } from "./workspacefile.ts";
import { checkWorkspaceValue } from "./workspacefile.ts";

export interface PanelLayout {
  x: number;
  y: number;
  open: boolean;
}

export interface Settings {
  layout: Record<string, PanelLayout>;
  /** The windows (position, size, grid, curves). null: nothing saved yet. */
  workspace: WorkspaceData | null;
}

export function defaultSettings(): Settings {
  return { layout: {}, workspace: null };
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
  if (r.workspace !== undefined) out.workspace = checkWorkspaceValue(r.workspace).workspace;
  return out;
}
