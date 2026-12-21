// Named line colours with a light and a dark variant (old: random colour with random alpha).
export interface PaletteColor {
  name: string;
  light: string;
  dark: string;
}

export const palette: PaletteColor[] = [
  { name: "blue", light: "#1f5fbf", dark: "#6aa7ff" },
  { name: "red", light: "#c62828", dark: "#ff7b72" },
  { name: "green", light: "#2e7d32", dark: "#7ee787" },
  { name: "orange", light: "#d9730d", dark: "#ffa657" },
  { name: "purple", light: "#7b3fb8", dark: "#d2a8ff" },
  { name: "teal", light: "#00796b", dark: "#56d4c4" },
  { name: "pink", light: "#c2185b", dark: "#ff8fc0" },
  { name: "gray", light: "#455a64", dark: "#b0bec5" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

/** A colour is a palette name or a #rrggbb value ("Other..."). */
export function isValidColor(c: string): boolean {
  return palette.some((p) => p.name === c) || HEX.test(c);
}

export function resolveColor(c: string, dark: boolean): string {
  const p = palette.find((q) => q.name === c);
  if (p) return dark ? p.dark : p.light;
  return HEX.test(c) ? c : dark ? palette[0].dark : palette[0].light;
}

/** Next palette name for a new curve, so curves look different. */
export function nextColor(index: number): string {
  return palette[index % palette.length].name;
}
