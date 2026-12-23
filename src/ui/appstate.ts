// App wide switches that are remembered: colour scheme, Modern look and Restore on start.
import type { ThemeMode } from "../core/index.ts";
import { applyTheme } from "./theme.ts";

export type AppKey = "modern" | "restore" | "theme";

export class AppState {
  theme: ThemeMode = "auto";
  modern = false;
  restore = false;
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

  set(key: "modern" | "restore", value: boolean): void {
    if (this[key] === value) return;
    this[key] = value;
    if (key === "modern") this.applyLook();
    this.listeners.forEach((l) => l(key));
  }

  /** Sets both without telling the listeners about a change to save (used when loading). */
  load(modern: boolean, restore: boolean, theme: ThemeMode): void {
    this.theme = theme;
    applyTheme(theme);
    this.modern = modern;
    this.restore = restore;
    this.applyLook();
    this.listeners.forEach((l) => l("modern"));
  }

  onChange(cb: (key: AppKey) => void): void {
    this.listeners.push(cb);
  }

  snapshot(): { theme: ThemeMode; modern: boolean; restore: boolean } {
    return { theme: this.theme, modern: this.modern, restore: this.restore };
  }

  private applyLook(): void {
    document.body.classList.toggle("modern", this.modern);
    // the stages read their colours from CSS, so they must look again
    window.dispatchEvent(new Event("themechange"));
  }
}
