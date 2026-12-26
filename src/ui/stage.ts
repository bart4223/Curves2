// Graph window: three canvas layers (grid and axes, curves, info), one shared ticker, zoom and pan.
import { observeResize } from "./dom.ts";
import { isDark } from "./theme.ts";
import type { Curve, CurveManager } from "../core/index.ts";
import type { ExportScheme } from "../core/index.ts";
import type { AnalysisKey, AnalysisOptions, AreaOptions, Extremum, IntegralResult } from "../core/index.ts";
import { SvgContext, axisTicks, defaultAnalysis, defaultArea, describeIntegral, integralBetween, integralOfCurve, derivativeCurve, differenceCurve, intersectionsOf, extremaOfCurve, formatTick, positionDecimals, resolveColor, rootsOfCurve, sampleCurve, tangentAt } from "../core/index.ts";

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

/** The two colour schemes as fixed values (same as the CSS variables), so an export can differ from the screen. */
const LIGHT: Theme = { dark: false, bg: "#ffffff", grid: "#d6d6d6", grid2: "#ececec", axis: "#222222", text: "#1d1d1d", textDim: "#666666", pill: "rgba(255,255,255,0.85)" };
const DARK: Theme = { dark: true, bg: "#1b1b1b", grid: "#3a3a3a", grid2: "#2a2a2a", axis: "#e0e0e0", text: "#e8e8e8", textDim: "#9a9a9a", pill: "rgba(27,27,27,0.85)" };

export interface Stage {
  /** The visible part of the window as a PNG (scale 1 = window size in pixels). */
  exportPng(scale: number, scheme: ExportScheme): Promise<Blob>;
  /** The visible part of the window as an SVG document. */
  exportSvg(scheme: ExportScheme): string;
  invalidate(): void;
  /** A dashed curve that is not in the manager (live preview of the Add panel). */
  setPreview(curve: Curve | null): void;
  getGrid(): { show: boolean; alt: boolean };
  setGrid(show: boolean, alt: boolean): void;
  onGridChange(cb: () => void): void;
  getAnalysis(): AnalysisOptions;
  setAnalysis(key: AnalysisKey, on: boolean): void;
  onAnalysisChange(cb: () => void): void;
  /** The curve the current one is compared with (id), or null. */
  getCompare(): string | null;
  setCompare(id: string | null): void;
  /** Limits and mode of the area display (switch "integral" in the analysis options). */
  getArea(): AreaOptions;
  setArea(a: Partial<AreaOptions>): void;
  /** The integral as the window shows it now (limits default to the visible part), or null without a current curve. */
  areaResult(): { from: number; to: number; between: boolean; other: string | null; result: IntegralResult } | null;
}

function readTheme(): Theme {
  const cs = getComputedStyle(document.body);
  const g = (n: string) => cs.getPropertyValue(n).trim();
  return {
    dark: isDark(),
    bg: g("--stage"),
    grid: g("--grid"),
    grid2: g("--grid2"),
    axis: g("--axis"),
    text: g("--ink"),
    textDim: g("--ink-dim"),
    pill: g("--pill"),
  };
}

function formatScale(v: number): string {
  return Number(v.toPrecision(3)).toString();
}

export function createStage(manager: CurveManager, stageEl: HTMLElement, layerGrid: HTMLCanvasElement, layerCurves: HTMLCanvasElement, layerTop: HTMLCanvasElement): Stage {
  let theme = readTheme();
  let mouse: { x: number; y: number } | null = null;
  let dpr = window.devicePixelRatio || 1;
  let preview: Curve | null = null;
  const grid = { show: true, alt: false };
  const gridListeners: Array<() => void> = [];
  const analysis = defaultAnalysis();
  const analysisListeners: Array<() => void> = [];
  let compareId: string | null = null;
  const area = defaultArea();
  let areaCache: { key: string; value: ReturnType<Stage["areaResult"]> } | null = null;
  let hits: { key: string; points: Array<{ x: number; y: number }> } | null = null;
  let marks: { key: string; roots: number[]; extrema: Extremum[] } | null = null;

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
    if (dirty.grid) drawGrid(context(layerGrid), theme);
    if (dirty.curves) drawCurves(context(layerCurves), theme);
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
    const w = Math.max(1, Math.floor(stageEl.clientWidth));
    const h = Math.max(1, Math.floor(stageEl.clientHeight));
    for (const c of [layerGrid, layerCurves, layerTop]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    manager.view.resize(w, h);
    invalidate();
  }

  // ---- layer 0: background, grid, axes, ticks and numbers ----
  type Ctx = CanvasRenderingContext2D | SvgContext;
  function drawGrid(ctx: Ctx, theme: Theme): void {
    const view = manager.view;
    const { width: w, height: h } = view;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);
    const xt = axisTicks(view.xMin, view.xMax, view.pxPerUnit);
    const yt = axisTicks(view.yMin, view.yMax, view.pxPerUnit);
    const crisp = (v: number) => Math.round(v) + 0.5;

    if (grid.show) {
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
      if (grid.alt) {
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
  function strokeCurve(ctx: Ctx, curve: Curve): void {
    const view = manager.view;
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

  function drawCurves(ctx: Ctx, theme: Theme, clear = true): void {
    const view = manager.view;
    if (clear) ctx.clearRect(0, 0, view.width, view.height);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const curve of manager.all) {
      ctx.strokeStyle = resolveColor(curve.color, theme.dark);
      ctx.lineWidth = curve.lineSize;
      strokeCurve(ctx, curve);
    }
    if (preview) {
      ctx.strokeStyle = resolveColor(preview.color, theme.dark);
      ctx.lineWidth = Math.max(2, preview.lineSize);
      ctx.setLineDash([8, 6]);
      strokeCurve(ctx, preview);
      ctx.setLineDash([]);
    }
    drawAnalysis(ctx, theme);
  }

  const curveKey = (c: Curve) => `${c.id}|${c.formula}|${JSON.stringify(c.params)}|${JSON.stringify(c.areas)}`;

  function areaResult(): ReturnType<Stage["areaResult"]> {
    const c = manager.currentCurve;
    if (!c) return null;
    const view = manager.view;
    const other = area.between && compareId ? manager.getById(compareId) : undefined;
    const second = other && other !== c ? other : undefined;
    const from = area.from ?? view.xMin;
    const to = area.to ?? view.xMax;
    const key = `${curveKey(c)}|${second ? curveKey(second) : ""}|${from}|${to}`;
    if (areaCache && areaCache.key === key) return areaCache.value;
    const result = second ? integralBetween(c, second, from, to) : integralOfCurve(c, from, to);
    const value = { from, to, between: !!second, other: second ? second.name : null, result };
    areaCache = { key, value };
    return value;
  }

  /** Hatching between the curve and the x axis (or the compare curve) from limit to limit; two shades for above and below. */
  function drawArea(ctx: Ctx, theme: Theme): void {
    const c = manager.currentCurve;
    const r = areaResult();
    if (!c || !r) return;
    const view = manager.view;
    const other = r.between && compareId ? manager.getById(compareId) : undefined;
    const lo = Math.min(r.from, r.to);
    const hi = Math.max(r.from, r.to);
    const x0 = Math.max(0, view.toPixel(lo, 0).x);
    const x1 = Math.min(view.width, view.toPixel(hi, 0).x);
    const col = resolveColor(c.color, theme.dark);
    ctx.lineWidth = 2;
    for (let px = Math.ceil(x0 / 4) * 4 + 1; px <= x1; px += 4) {
      const x = view.toUnit(px, 0).x;
      const up = c.valueAt(x);
      const low = other ? other.valueAt(x) : 0;
      if (!Number.isFinite(up) || !Number.isFinite(low)) continue;
      const pa = view.toPixel(x, up).y;
      const pb = view.toPixel(x, low).y;
      ctx.strokeStyle = up >= low ? col : theme.text;
      ctx.globalAlpha = up >= low ? 0.45 : 0.3;
      ctx.beginPath();
      ctx.moveTo(px, Math.max(-5, Math.min(view.height + 5, pa)));
      ctx.lineTo(px, Math.max(-5, Math.min(view.height + 5, pb)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // the limits
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    for (const x of [lo, hi]) {
      const px = view.toPixel(x, 0).x;
      if (px < 0 || px > view.width) continue;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, view.height);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** Derivative (dashed), roots (rings on the x axis) and extrema (diamonds) of the current curve. */
  function drawAnalysis(ctx: Ctx, theme: Theme): void {
    const c = manager.currentCurve;
    if (!c || !(analysis.derivative || analysis.roots || analysis.extrema || analysis.difference || analysis.intersections || analysis.integral)) return;
    const view = manager.view;
    const col = resolveColor(c.color, theme.dark);
    if (analysis.integral) drawArea(ctx, theme);
    if (analysis.derivative) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = Math.max(1.5, c.lineSize);
      ctx.setLineDash([7, 5]);
      strokeCurve(ctx, derivativeCurve(c));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    const other = compareId ? manager.getById(compareId) : undefined;
    if (other && other !== c && analysis.difference) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = Math.max(1.5, c.lineSize);
      ctx.setLineDash([2, 4]);
      strokeCurve(ctx, differenceCurve(c, other));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    if (other && other !== c && analysis.intersections) {
      const key = `${c.id}|${c.formula}|${JSON.stringify(c.params)}|${JSON.stringify(c.areas)}|${other.id}|${other.formula}|${JSON.stringify(other.params)}|${JSON.stringify(other.areas)}|${view.xMin}|${view.xMax}`;
      if (!hits || hits.key !== key) hits = { key, points: intersectionsOf(c, other, view.xMin, view.xMax) };
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 2;
      for (const q of hits.points) {
        const p = view.toPixel(q.x, q.y);
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y - 5);
        ctx.lineTo(p.x + 5, p.y + 5);
        ctx.moveTo(p.x + 5, p.y - 5);
        ctx.lineTo(p.x - 5, p.y + 5);
        ctx.stroke();
      }
    }
    if (analysis.roots || analysis.extrema) {
      const key = `${c.id}|${c.formula}|${JSON.stringify(c.params)}|${JSON.stringify(c.areas)}|${view.xMin}|${view.xMax}`;
      if (!marks || marks.key !== key) {
        marks = { key, roots: rootsOfCurve(c, view.xMin, view.xMax), extrema: extremaOfCurve(c, view.xMin, view.xMax) };
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = col;
      if (analysis.roots) {
        ctx.fillStyle = theme.bg;
        for (const r of marks.roots) {
          const p = view.toPixel(r, 0);
          ctx.beginPath();
          ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      if (analysis.extrema) {
        ctx.fillStyle = col;
        for (const e of marks.extrema) {
          const p = view.toPixel(e.x, e.y);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - 6);
          ctx.lineTo(p.x + 6, p.y);
          ctx.lineTo(p.x, p.y + 6);
          ctx.lineTo(p.x - 6, p.y);
          ctx.closePath();
          ctx.fill();
        }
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
      const bw = ctx.measureText(text).width + 14;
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
    pill(`Scale ${formatScale(view.scale)}  ·  ${formatScale(ppu)} px per unit`, false, h - 19);
    if (mouse) {
      const u = view.toUnit(mouse.x, mouse.y);
      const d = positionDecimals(ppu);
      pill(`Position ${u.x.toFixed(d)} / ${u.y.toFixed(d)}`, true, h - 19);
    }
    const cur = manager.currentCurve;
    if (analysis.tangent && cur && mouse) {
      const u = view.toUnit(mouse.x, mouse.y);
      const t = tangentAt((x) => cur.valueAt(x), u.x);
      if (t) {
        const col = resolveColor(cur.color, theme.dark);
        const a = view.toPixel(view.xMin, t.y + t.slope * (view.xMin - t.x));
        const b = view.toPixel(view.xMax, t.y + t.slope * (view.xMax - t.x));
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const p = view.toPixel(t.x, t.y);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        const d = positionDecimals(ppu);
        pill(`x ${t.x.toFixed(d)}  ·  y ${t.y.toFixed(d)}  ·  slope ${Number(t.slope.toPrecision(4))}`, true, h - 45);
      }
    }
    if (analysis.integral) {
      const r = areaResult();
      if (r) pill(r.result.value === null ? `Area: ${r.result.problem}` : describeIntegral(r.result, r.between).replace(/;.*$/, ""), false, h - 45);
    }
    if (manager.all.length === 0 && !preview) {
      ctx.fillStyle = theme.textDim;
      ctx.textAlign = "center";
      ctx.font = "14px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillText("No curves yet. Use Add, or open a sample.", w / 2, h / 2 + 60);
    }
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
  const endDrag = (e: PointerEvent) => {
    if (dragging && dragging.id === e.pointerId) {
      dragging = null;
      layerTop.classList.remove("dragging");
    }
  };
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

  // ---- wiring ----
  manager.addListener({
    curveAdded: () => invalidate({ curves: true, top: true }),
    curveChanged: () => invalidate({ curves: true }),
    curveRemoved: () => invalidate({ curves: true, top: true }),
    viewChanged: () => invalidate(),
    currentCurveChanged: () => invalidate({ curves: true, top: true }),
  });
  const retheme = () => {
    theme = readTheme();
    invalidate();
  };
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", retheme);
  window.addEventListener("themechange", retheme);
  observeResize(stageEl, () => applySize());
  applySize();

  const schemeTheme = (scheme: ExportScheme): Theme => (scheme === "light" ? LIGHT : scheme === "dark" ? DARK : theme);

  return {
    async exportPng(scale, scheme) {
      const view = manager.view;
      const k = Math.min(4, Math.max(1, scale));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(view.width * k);
      canvas.height = Math.round(view.height * k);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d canvas");
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const th = schemeTheme(scheme);
      drawGrid(ctx, th);
      drawCurves(ctx, th, false);
      return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("the picture could not be made"))), "image/png"));
    },
    exportSvg(scheme) {
      const view = manager.view;
      const ctx = new SvgContext(view.width, view.height);
      const th = schemeTheme(scheme);
      drawGrid(ctx, th);
      drawCurves(ctx, th, false);
      return ctx.toSvg();
    },
    invalidate: () => invalidate(),
    setPreview(curve) {
      preview = curve;
      invalidate({ curves: true, top: true });
    },
    getGrid: () => ({ ...grid }),
    setGrid(show, alt) {
      if (grid.show === show && grid.alt === alt) return;
      grid.show = show;
      grid.alt = alt;
      invalidate({ grid: true });
      for (const cb of gridListeners) cb();
    },
    onGridChange: (cb) => gridListeners.push(cb),
    getAnalysis: () => ({ ...analysis }),
    setAnalysis(key, on) {
      if (analysis[key] === on) return;
      analysis[key] = on;
      invalidate({ curves: true, top: true });
      for (const cb of analysisListeners) cb();
    },
    onAnalysisChange: (cb) => analysisListeners.push(cb),
    getArea: () => ({ ...area }),
    setArea(a) {
      const next = { ...area, ...a };
      if (next.from === area.from && next.to === area.to && next.between === area.between) return;
      Object.assign(area, next);
      invalidate({ curves: true, top: true });
      for (const cb of analysisListeners) cb();
    },
    areaResult,
    getCompare: () => compareId,
    setCompare(id) {
      if (compareId === id) return;
      compareId = id;
      invalidate({ curves: true, top: true });
      for (const cb of analysisListeners) cb();
    },
  };
}
