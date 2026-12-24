// What the app remembers between visits: panel positions, and all graph windows with their curve sets.
import type { WorkspaceData } from "./workspacefile.ts";
import type { AnimMode } from "./animation.ts";
import { ANIM_MODES } from "./animation.ts";
import { checkWorkspaceValue } from "./workspacefile.ts";

export interface PanelLayout {
  x: number;
  y: number;
  open: boolean;
}

export type ThemeMode = "auto" | "light" | "dark";
export const THEME_MODES: ThemeMode[] = ["auto", "light", "dark"];

/** Last used values of the Animation panel. */
export interface AnimDefaults {
  from: number;
  to: number;
  seconds: number;
  mode: AnimMode;
}

export function defaultAnim(): AnimDefaults {
  return { from: -5, to: 5, seconds: 4, mode: "loop" };
}

export interface AppSettings {
  /** Colour scheme: follow the system or force light or dark. */
  theme: ThemeMode;
  /** Modern look. */
  modern: boolean;
  /** Restore the windows and their curves at the start. */
  restore: boolean;
  /** Values of the Animation panel (mode, speed, range), also remembered without Restore on start. */
  anim: AnimDefaults;
}

export interface Settings {
  /** When these settings were written (ms since 1970); decides which copy is the newer one. */
  savedAt?: number;
  layout: Record<string, PanelLayout>;
  app: AppSettings;
  /** The windows (position, size, grid, curves). null: nothing saved yet. */
  workspace: WorkspaceData | null;
}

export function defaultSettings(): Settings {
  return { layout: {}, app: { theme: "auto", modern: false, restore: false, anim: defaultAnim() }, workspace: null };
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
    if (a.theme === "auto" || a.theme === "light" || a.theme === "dark") out.app.theme = a.theme;
    if (typeof a.modern === "boolean") out.app.modern = a.modern;
    if (typeof a.restore === "boolean") out.app.restore = a.restore;
    if (typeof a.anim === "object" && a.anim !== null) {
      const n = a.anim as Record<string, unknown>;
      const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
      if (fin(n.from) && fin(n.to) && n.from !== n.to) {
        out.app.anim.from = n.from;
        out.app.anim.to = n.to;
      }
      if (fin(n.seconds) && n.seconds >= 0.1 && n.seconds <= 600) out.app.anim.seconds = n.seconds;
      if (ANIM_MODES.includes(n.mode as AnimMode)) out.app.anim.mode = n.mode as AnimMode;
    }
  }
  if (typeof r.savedAt === "number" && Number.isFinite(r.savedAt)) out.savedAt = r.savedAt;
  if (r.workspace !== undefined) out.workspace = checkWorkspaceValue(r.workspace).workspace;
  return out;
}
