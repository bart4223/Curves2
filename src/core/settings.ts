// What the app remembers between visits: panel positions and grid options.
export interface PanelLayout {
  x: number;
  y: number;
  open: boolean;
}

export interface Settings {
  layout: Record<string, PanelLayout>;
  grid: { show: boolean; alt: boolean };
}

export function defaultSettings(): Settings {
  return { layout: {}, grid: { show: true, alt: false } };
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
  if (typeof r.grid === "object" && r.grid !== null) {
    const g = r.grid as Record<string, unknown>;
    if (typeof g.show === "boolean") out.grid.show = g.show;
    if (typeof g.alt === "boolean") out.grid.alt = g.alt;
  }
  return out;
}
