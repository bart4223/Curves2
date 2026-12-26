// The settings file: app settings, panel positions and (optionally) the windows, to carry them between the
// browser page and the Mac app, which keep separate storage. Same style as the curve set and workspace files.
import type { Settings } from "./settings.ts";
import { defaultSettings, parseSettings } from "./settings.ts";
import { checkWorkspaceValue } from "./workspacefile.ts";

export const SETTINGS_FORMAT = "curves-settings";
export const SETTINGS_VERSION = 1;

/** The parts of a settings file that can be taken over separately. */
export type SettingsPart = "app" | "layout" | "workspace";
export const SETTINGS_PARTS: readonly SettingsPart[] = ["app", "layout", "workspace"];

export interface SettingsFileIssue {
  path: string;
  message: string;
}

export interface SettingsCheck {
  /** Problems that stop the import. */
  errors: SettingsFileIssue[];
  /** Parts that were damaged and are left out, the rest can still be imported. */
  notes: string[];
  /** Which parts the file holds (and are usable). */
  parts: SettingsPart[];
  settings: Settings | null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Writes the settings file text. savedAt is left out so the same settings give the same file. */
export function stringifySettings(s: Pick<Settings, "layout" | "app" | "workspace">): string {
  const out: Record<string, unknown> = { format: SETTINGS_FORMAT, version: SETTINGS_VERSION, app: s.app, layout: s.layout };
  if (s.workspace) out.workspace = s.workspace;
  return JSON.stringify(out, null, 2) + "\n";
}

export function checkSettings(text: string): SettingsCheck {
  const fail = (path: string, message: string): SettingsCheck => ({ errors: [{ path, message }], notes: [], parts: [], settings: null });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return fail("$", `not valid JSON: ${(e as Error).message}`);
  }
  if (!isObject(raw)) return fail("$", "must be an object");
  if (raw.format !== SETTINGS_FORMAT) return fail("format", `must be "${SETTINGS_FORMAT}"`);
  if (typeof raw.version !== "number" || !Number.isInteger(raw.version)) return fail("version", "must be a whole number");
  if (raw.version > SETTINGS_VERSION) return fail("version", `${raw.version} is newer than this app understands (${SETTINGS_VERSION})`);

  const notes: string[] = [];
  const parts: SettingsPart[] = [];
  const clean = defaultSettings();

  if (raw.app !== undefined) {
    if (!isObject(raw.app)) notes.push("app: must be an object, left out");
    else {
      const a = raw.app;
      const known = ["theme", "modern", "restore", "anim"];
      for (const k of Object.keys(a)) if (!known.includes(k)) notes.push(`app.${k}: unknown, ignored`);
      const parsed = parseSettings({ app: a });
      if (parsed) {
        clean.app = parsed.app;
        // say which values were not usable (parseSettings silently keeps the default)
        if (a.theme !== undefined && a.theme !== parsed.app.theme) notes.push(`app.theme: "${String(a.theme)}" is not auto, light or dark, default used`);
        if (a.modern !== undefined && typeof a.modern !== "boolean") notes.push("app.modern: must be true or false, default used");
        if (a.restore !== undefined && typeof a.restore !== "boolean") notes.push("app.restore: must be true or false, default used");
        if (a.anim !== undefined && !sameAnim(a.anim, parsed.app.anim)) notes.push("app.anim: some values were not usable, defaults used for them");
      }
      parts.push("app");
    }
  }

  if (raw.layout !== undefined) {
    if (!isObject(raw.layout)) notes.push("layout: must be an object, left out");
    else {
      const parsed = parseSettings({ layout: raw.layout });
      if (parsed) {
        clean.layout = parsed.layout;
        const dropped = Object.keys(raw.layout).length - Object.keys(parsed.layout).length;
        if (dropped > 0) notes.push(`layout: ${dropped} panel position(s) were not usable and are left out`);
      }
      parts.push("layout");
    }
  }

  if (raw.workspace !== undefined) {
    const r = checkWorkspaceValue(raw.workspace);
    if (!r.workspace) notes.push(`workspace: ${r.errors[0] ? `${r.errors[0].path} ${r.errors[0].message}` : "not usable"}, left out`);
    else {
      clean.workspace = r.workspace;
      parts.push("workspace");
    }
  }

  if (parts.length === 0) {
    return { errors: [{ path: "$", message: "the file holds no usable settings" }], notes, parts, settings: null };
  }
  return { errors: [], notes, parts, settings: clean };
}

function sameAnim(a: unknown, b: { from: number; to: number; seconds: number; mode: string }): boolean {
  if (!isObject(a)) return false;
  // every key that was given must have been taken over unchanged
  return (["from", "to", "seconds", "mode"] as const).every((k) => a[k] === undefined || a[k] === b[k]);
}

/** Puts the chosen parts of an imported file over the current settings. */
export function mergeSettings(current: Settings, incoming: Settings, take: readonly SettingsPart[]): Settings {
  const out: Settings = { ...current, layout: { ...current.layout }, app: { ...current.app, anim: { ...current.app.anim } } };
  if (take.includes("app")) out.app = { ...incoming.app, anim: { ...incoming.app.anim } };
  if (take.includes("layout")) out.layout = { ...incoming.layout };
  if (take.includes("workspace")) out.workspace = incoming.workspace;
  return out;
}

/** Which kind of JSON file is this? Used by Open to point to the right command. */
export function isSettingsFile(text: string): boolean {
  try {
    const raw = JSON.parse(text) as unknown;
    return isObject(raw) && raw.format === SETTINGS_FORMAT;
  } catch {
    return false;
  }
}
