// Colour scheme: follow the system (auto) or force light or dark. The choice is a class on <html>.
import type { ThemeMode } from "../core/index.ts";

export function isDark(): boolean {
  const c = document.documentElement.classList;
  if (c.contains("dark")) return true;
  if (c.contains("light")) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(mode: ThemeMode): void {
  const c = document.documentElement.classList;
  c.toggle("dark", mode === "dark");
  c.toggle("light", mode === "light");
  window.dispatchEvent(new Event("themechange"));
}
