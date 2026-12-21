// Graph window: three canvas layers (grid and axes, curves, info), one shared ticker, zoom and pan.
import {
  CurveManager,
  SCALE_PRESETS,
  axisTicks,
  formatTick,
  poly1,
  poly2,
  poly3,
  positionDecimals,
  resolveColor,
  sampleCurve,
} from "./core/index.ts";
import type { CurveDefinition, View } from "./core/index.ts";

interface Theme {
  dark: boolean;
  bg: string;
  grid: string;
  grid2: string;
  axis: string;
  text: string;
  textDim: string;
  pill: string;
}

interface UiState {
  showGrid: boolean;
  altGrid: boolean;
}

const manager = new CurveManager();
const state: UiState = { showGrid: true, altGrid: false };
let theme = readTheme();
let mouse: { x: number; y: number } | null = null;
let dpr = window.devicePixelRatio || 1;

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
}

const stage = $<HTMLElement>("stage");
const layerGrid = $<HTMLCanvasElement>("layerGrid");
const layerCurves = $<HTMLCanvasElement>("layerCurves");
const layerTop = $<HTMLCanvasElement>("layerTop");

function readTheme(): Theme {
  const cs = getComputedStyle(document.documentElement);
  const g = (n: string) => cs.getPropertyValue(n).trim();
  return {
    dark: window.matchMedia("(prefers-color-scheme: dark)").matches,
    bg: g("--stage"),
    grid: g("--grid"),
    grid2: g("--grid2"),
    axis: g("--axis"),
    text: g("--ink"),
    textDim: g("--ink-dim"),
    pill: g("--pill"),
  };
}

// ---- ticker: draws only what is dirty, once per frame, and sleeps otherwise ----

const dirty = { grid: true, curves: true, top: true };
let scheduled = false;

function invalidate(what: Partial<typeof dirty> = { grid: true, curves: true, top: true }): void {
  Object.assign(dirty, what);
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(frame);
  }
}

function frame(): void {
  scheduled = false;
  if (window.devicePixelRatio !== dpr) applySize();
  if (dirty.grid) drawGrid();
  if (dirty.curves) drawCurves();
  if (dirty.top) drawTop();
  dirty.grid = dirty.curves = dirty.top = false;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d canvas");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function applySize(): void {
  dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.floor(stage.clientWidth));
  const h = Math.max(1, Math.floor(stage.clientHeight));
  for (const c of [layerGrid, layerCurves, layerTop]) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  manager.view.resize(w, h);
  invalidate();
}

// ---- layer 0: background, grid, axes, ticks and numbers ----

function drawGrid(): void {
  const view = manager.view;
  const { width: w, height: h } = view;
  const ctx = context(layerGrid);
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, w, h);
  const xt = axisTicks(view.xMin, view.xMax, view.pxPerUnit);
  const yt = axisTicks(view.yMin, view.yMax, view.pxPerUnit);
  const crisp = (v: number) => Math.round(v) + 0.5;

  if (state.showGrid) {
    const lines = (color: string, pick: (n: number) => boolean) => {
      ctx.beginPath();
      for (const t of xt.ticks) {
        if (!pick(t.n)) continue;
        const px = crisp(view.toPixel(t.value, 0).x);
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
      }
      for (const t of yt.ticks) {
        if (!pick(t.n)) continue;
        const py = crisp(view.toPixel(0, t.value).y);
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    if (state.altGrid) {
      lines(theme.grid2, (n) => n % 2 !== 0);
      lines(theme.grid, (n) => n % 2 === 0);
    } else {
      lines(theme.grid, () => true);
    }
  }

  const origin = view.toPixel(0, 0);
  const xAxisVisible = origin.y >= 0 && origin.y <= h;
  const yAxisVisible = origin.x >= 0 && origin.x <= w;
  ctx.strokeStyle = theme.axis;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (xAxisVisible) {
    ctx.moveTo(0, crisp(origin.y));
    ctx.lineTo(w, crisp(origin.y));
  }
  if (yAxisVisible) {
    ctx.moveTo(crisp(origin.x), 0);
    ctx.lineTo(crisp(origin.x), h);
  }
  ctx.stroke();

  // ticks: x ticks point up, y ticks point right (like the old display)
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (xAxisVisible) {
    const y = crisp(origin.y);
    for (const t of xt.ticks) {
      const px = crisp(view.toPixel(t.value, 0).x);
      ctx.moveTo(px, y);
      ctx.lineTo(px, y - (t.long ? 6 : 3));
    }
  }
  if (yAxisVisible) {
    const x = crisp(origin.x);
    for (const t of yt.ticks) {
      const py = crisp(view.toPixel(0, t.value).y);
      ctx.moveTo(x, py);
      ctx.lineTo(x + (t.long ? 6 : 3), py);
    }
  }
  ctx.stroke();

  // numbers; pinned to the edge when the axis is out of view
  ctx.font = "11px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.lineJoin = "round";
  const label = (text: string, x: number, y: number, align: CanvasTextAlign) => {
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = theme.bg;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = theme.textDim;
    ctx.fillText(text, x, y);
  };
  ctx.textBaseline = "alphabetic";
  const baseY = xAxisVisible ? origin.y : origin.y < 0 ? 0 : h;
  const labelY = baseY <= h - 18 ? baseY + 14 : baseY - 8;
  for (const t of xt.ticks) {
    if (!t.labeled) continue;
    const px = view.toPixel(t.value, 0).x;
    if (px < 8 || px > w - 8) continue;
    label(formatTick(t.value, xt.step), px, labelY, "center");
  }
  const baseX = yAxisVisible ? origin.x : origin.x < 0 ? 0 : w;
  const left = baseX >= 44;
  for (const t of yt.ticks) {
    if (!t.labeled || t.value === 0) continue;
    const py = view.toPixel(0, t.value).y;
    if (py < 8 || py > h - 8) continue;
    label(formatTick(t.value, yt.step), left ? baseX - 8 : baseX + 10, py + 4, left ? "right" : "left");
  }
}

// ---- layer 1: curves ----

function drawCurves(): void {
  const view = manager.view;
  const ctx = context(layerCurves);
  ctx.clearRect(0, 0, view.width, view.height);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const curve of manager.all) {
    ctx.strokeStyle = resolveColor(curve.color, theme.dark);
    ctx.lineWidth = curve.lineSize;
    for (const seg of sampleCurve(curve, view)) {
      ctx.beginPath();
      seg.forEach((p, i) => {
        const px = view.toPixel(p.x, p.y);
        if (i === 0) ctx.moveTo(px.x, px.y);
        else ctx.lineTo(px.x, px.y);
      });
      ctx.stroke();
    }
  }
}

// ---- top layer: mouse position, zoom info, hint ----

function drawTop(): void {
  const view = manager.view;
  const { width: w, height: h } = view;
  const ctx = context(layerTop);
  ctx.clearRect(0, 0, w, h);
  ctx.font = "12px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.textBaseline = "middle";
  const pill = (text: string, right: boolean, y: number) => {
    const tw = ctx.measureText(text).width;
    const bw = tw + 14;
    const x = right ? w - 8 - bw : 8;
    ctx.fillStyle = theme.pill;
    ctx.beginPath();
    ctx.roundRect(x, y - 11, bw, 22, 5);
    ctx.fill();
    ctx.fillStyle = theme.text;
    ctx.textAlign = "left";
    ctx.fillText(text, x + 7, y);
  };
  const ppu = view.pxPerUnit;
  const scaleText = `Scale ${formatScale(view.scale)}  ·  ${formatScale(ppu)} px per unit`;
  pill(scaleText, false, h - 19);
  if (mouse) {
    const u = view.toUnit(mouse.x, mouse.y);
    const d = positionDecimals(ppu);
    pill(`Position ${u.x.toFixed(d)} / ${u.y.toFixed(d)}`, true, h - 19);
  }
  if (manager.all.length === 0) {
    ctx.fillStyle = theme.textDim;
    ctx.textAlign = "center";
    ctx.font = "14px system-ui, -apple-system, 'Segoe UI', sans-serif";
    ctx.fillText("No curves yet. Add one with + Line, + Parabola or + Cubic.", w / 2, h / 2 - 40);
  }
}

function formatScale(v: number): string {
  if (v >= 100 || v < 0.01) return Number(v.toPrecision(3)).toString();
  return Number(v.toPrecision(3)).toString();
}

// ---- mouse: position, wheel zoom, drag to pan, double click resets ----

function local(e: MouseEvent): { x: number; y: number } {
  const r = layerTop.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

let dragging: { id: number; x: number; y: number } | null = null;

layerTop.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const p = local(e);
  dragging = { id: e.pointerId, x: p.x, y: p.y };
  layerTop.setPointerCapture(e.pointerId);
  layerTop.classList.add("dragging");
});

layerTop.addEventListener("pointermove", (e) => {
  const p = local(e);
  mouse = p;
  if (dragging && dragging.id === e.pointerId) {
    manager.panBy(p.x - dragging.x, p.y - dragging.y);
    dragging.x = p.x;
    dragging.y = p.y;
  } else {
    invalidate({ top: true });
  }
});

function endDrag(e: PointerEvent): void {
  if (dragging && dragging.id === e.pointerId) {
    dragging = null;
    layerTop.classList.remove("dragging");
  }
}
layerTop.addEventListener("pointerup", endDrag);
layerTop.addEventListener("pointercancel", endDrag);
layerTop.addEventListener("pointerleave", () => {
  if (!dragging) {
    mouse = null;
    invalidate({ top: true });
  }
});

layerTop.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const p = local(e);
    mouse = p;
    const k = e.deltaMode === 1 ? 0.05 : 0.0015;
    manager.zoomAt(p.x, p.y, Math.exp(-e.deltaY * k));
  },
  { passive: false },
);

layerTop.addEventListener("dblclick", () => manager.resetView());

// ---- toolbar (temporary: Phase 3 replaces it with the real panels) ----

const samples: Array<{ def: CurveDefinition; params: Array<Record<string, number>> }> = [
  { def: poly1, params: [{ a: 1, b: 0 }, { a: -0.5, b: 2 }, { a: 2, b: -3 }] },
  { def: poly2, params: [{ a: 0.5, b: 0, c: -2 }, { a: -0.25, b: 1, c: 3 }, { a: 1, b: -2, c: 0 }] },
  { def: poly3, params: [{ a: 0.2, b: 0, c: -2, d: 0 }, { a: -0.1, b: 0.5, c: 1, d: -1 }, { a: 0.3, b: -1, c: -1, d: 2 }] },
];
const counters = [0, 0, 0];

function addSample(i: number): void {
  const s = samples[i];
  manager.addCurve(s.def, undefined, s.params[counters[i] % s.params.length]);
  counters[i]++;
}

$("btnLine").addEventListener("click", () => addSample(0));
$("btnParabola").addEventListener("click", () => addSample(1));
$("btnCubic").addEventListener("click", () => addSample(2));
$("btnRemove").addEventListener("click", () => manager.removeCurrentCurve());
$("btnReset").addEventListener("click", () => manager.resetView());
$<HTMLInputElement>("chkGrid").addEventListener("change", (e) => {
  state.showGrid = (e.target as HTMLInputElement).checked;
  invalidate({ grid: true });
});
$<HTMLInputElement>("chkAlt").addEventListener("change", (e) => {
  state.altGrid = (e.target as HTMLInputElement).checked;
  invalidate({ grid: true });
});
const selScale = $<HTMLSelectElement>("selScale");
selScale.addEventListener("change", () => {
  if (selScale.value !== "custom") manager.setScale(Number(selScale.value));
});

function syncToolbar(view: View): void {
  const preset = SCALE_PRESETS.find((s) => Math.abs(view.scale - s) < 1e-9 * s);
  selScale.value = preset === undefined ? "custom" : String(preset);
  const n = manager.all.length;
  $("lblCount").textContent = `${n} curve${n === 1 ? "" : "s"}`;
}

manager.addListener({
  curveAdded: () => {
    syncToolbar(manager.view);
    invalidate({ curves: true, top: true });
  },
  curveChanged: () => invalidate({ curves: true }),
  curveRemoved: () => {
    syncToolbar(manager.view);
    invalidate({ curves: true, top: true });
  },
  viewChanged: (v) => {
    syncToolbar(v);
    invalidate();
  },
});

// ---- start ----

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  theme = readTheme();
  invalidate();
});
new ResizeObserver(() => applySize()).observe(stage);
applySize();
syncToolbar(manager.view);

// handle for browser checks
(window as unknown as { __curves: unknown }).__curves = { manager, state, invalidate };
