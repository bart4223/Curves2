// App wide switches that are remembered: colour scheme, Modern look and Restore on start.
import type { AnimDefaults, ThemeMode } from "../core/index.ts";
import { defaultAnim } from "../core/index.ts";
import { applyTheme } from "./theme.ts";

export type AppKey = "modern" | "restore" | "theme" | "anim";

export class AppState {
  theme: ThemeMode = "auto";
  modern = false;
  restore = false;
  anim: AnimDefaults = defaultAnim();
  private listeners: Array<(key: AppKey) => void> = [];

  get(key: "modern" | "restore"): boolean {
    return this[key];
  }

  setTheme(mode: ThemeMode): void {
    if (this.theme === mode) return;
    this.theme = mode;
    applyTheme(mode);
    this.listeners.forEach((l) => l("theme"));
  }

  /** Remembers the values of the Animation panel. */
  setAnim(part: Partial<AnimDefaults>): void {
    const next = { ...this.anim, ...part };
    if (JSON.stringify(next) === JSON.stringify(this.anim)) return;
    this.anim = next;
    this.listeners.forEach((l) => l("anim"));
  }

  set(key: "modern" | "restore", value: boolean): void {
    if (this[key] === value) return;
    this[key] = value;
    if (key === "modern") this.applyLook();
    this.listeners.forEach((l) => l(key));
  }

  /** Sets both without telling the listeners about a change to save (used when loading). */
  load(modern: boolean, restore: boolean, theme: ThemeMode, anim: AnimDefaults = defaultAnim()): void {
    this.theme = theme;
    this.anim = { ...anim };
    applyTheme(theme);
    this.modern = modern;
    this.restore = restore;
    this.applyLook();
    this.listeners.forEach((l) => l("modern"));
  }

  onChange(cb: (key: AppKey) => void): void {
    this.listeners.push(cb);
  }

  snapshot(): { theme: ThemeMode; modern: boolean; restore: boolean; anim: AnimDefaults } {
    return { theme: this.theme, modern: this.modern, restore: this.restore, anim: { ...this.anim } };
  }

  private applyLook(): void {
    document.body.classList.toggle("modern", this.modern);
    // the stages read their colours from CSS, so they must look again
    window.dispatchEvent(new Event("themechange"));
  }
}
