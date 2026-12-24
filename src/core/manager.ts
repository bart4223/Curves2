import { compileFormula, isFormulaId } from "./formula.ts";
// CurveManager: curves, current curve, line size, view and events (old: CurveManager + CurveEventListener).
import { Curve } from "./curve.ts";
import type { Area } from "./params.ts";
import { normalizeAreas } from "./params.ts";
import type { CurveDefinition } from "./definition.ts";
import { nextColor, isValidColor } from "./palette.ts";
import { View } from "./view.ts";
import { FactorHistory } from "./history.ts";

/** All handlers are optional. Events always carry the curve that really changed. */
export interface CurveListener {
  curveAdded?(curve: Curve): void;
  curveChanged?(curve: Curve): void;
  curveRemoved?(curve: Curve): void;
  currentCurveChanged?(curve: Curve | null): void;
  viewChanged?(view: View): void;
  /** Undo / redo possible or not any more (a factor change was recorded, undone or redone). */
  historyChanged?(): void;
}

export class CurveManager {
  readonly view: View;
  private curves: Curve[] = [];
  private current: Curve | null = null;
  private listeners: CurveListener[] = [];
  readonly history = new FactorHistory();
  private lineSize = 1;
  private counter = 0; // ids per manager, not global (keeps tests independent)
  private added = 0;

  constructor(view = new View()) {
    this.view = view;
  }

  addListener(l: CurveListener): void {
    this.listeners.push(l);
  }

  removeListener(l: CurveListener): void {
    this.listeners = this.listeners.filter((x) => x !== l);
  }

  private emit(fn: (l: CurveListener) => void): void {
    for (const l of [...this.listeners]) fn(l);
  }

  get all(): readonly Curve[] {
    return this.curves;
  }

  get currentCurve(): Curve | null {
    return this.current;
  }

  get allLineSize(): number {
    return this.lineSize;
  }

  /** Name the next added curve gets when none is given. */
  get nextName(): string {
    return `Curve${this.counter + 1}`;
  }

  /** Colour the next added curve will get (for the preview in the Add panel). */
  get nextColor(): string {
    return nextColor(this.added);
  }

  getById(id: string): Curve | undefined {
    return this.curves.find((c) => c.id === id);
  }

  getByName(name: string): Curve | undefined {
    return this.curves.find((c) => c.name === name);
  }

  /** Creates a curve, makes it current and tells the listeners. */
  addCurve(definition: CurveDefinition, name?: string, params?: Record<string, number>, color?: string): Curve {
    this.counter++;
    const id = `c${this.counter}`;
    const label = name && name.trim() !== "" ? name.trim() : `Curve${this.counter}`;
    const curve = new Curve(id, label, definition, color ?? nextColor(this.added), this.lineSize);
    this.added++;
    if (params) for (const [k, v] of Object.entries(params)) curve.setParam(k, v);
    this.curves.push(curve);
    this.emit((l) => l.curveAdded?.(curve));
    this.setCurrentCurve(curve);
    return curve;
  }

  /** Removes a curve; the first remaining curve becomes current (like the old version). */
  removeCurve(curve: Curve | null): void {
    if (!curve || !this.curves.includes(curve)) return;
    this.curves = this.curves.filter((c) => c !== curve);
    this.emit((l) => l.curveRemoved?.(curve));
    if (this.current === curve) this.setCurrentCurve(this.curves[0] ?? null);
  }

  removeCurrentCurve(): void {
    this.removeCurve(this.current);
  }

  removeAll(): void {
    for (const c of [...this.curves]) this.removeCurve(c);
  }

  setCurrentCurve(curve: Curve | null): void {
    if (curve !== null && !this.curves.includes(curve)) throw new Error("curve does not belong to this manager");
    this.current = curve;
    this.emit((l) => l.currentCurveChanged?.(curve));
  }

  setCurrentCurveById(id: string): Curve | null {
    this.setCurrentCurve(this.getById(id) ?? null);
    return this.current;
  }

  renameCurve(curve: Curve, name: string): void {
    const n = name.trim();
    if (n === "") throw new Error("curve name must not be empty");
    curve.name = n;
    this.emit((l) => l.curveChanged?.(curve));
  }

  /** Changes the expression of an own formula curve. Throws with the position of the error. */
  setCurveFormula(curve: Curve, text: string): void {
    if (!isFormulaId(curve.definition.id)) throw new Error(`${curve.name} is not an own formula, only own formulas can be edited`);
    const r = compileFormula(text);
    if (!r.definition) throw new Error(`${r.error!.message} (position ${r.error!.pos + 1})`);
    curve.setDefinition(r.definition);
    this.emit((l) => l.curveChanged?.(curve));
  }

  setCurveColor(curve: Curve, color: string): void {
    if (!isValidColor(color)) throw new Error(`unknown colour "${color}"`);
    curve.color = color;
    this.emit((l) => l.curveChanged?.(curve));
  }

  setCurveLineSize(curve: Curve, size: number): void {
    curve.lineSize = checkLineSize(size);
    this.emit((l) => l.curveChanged?.(curve));
  }

  setAllLineSize(size: number): void {
    this.lineSize = checkLineSize(size);
    for (const c of this.curves) {
      c.lineSize = this.lineSize;
      this.emit((l) => l.curveChanged?.(c));
    }
  }

  /** Replaces the definition areas of x; at least one valid area is needed. */
  setCurveAreas(curve: Curve, areas: Area[]): void {
    const clean = normalizeAreas(areas);
    if (clean.length === 0) throw new Error("a curve needs at least one valid area");
    curve.areas = clean;
    this.emit((l) => l.curveChanged?.(curve));
  }

  /** Sets a factor. `record: false` keeps it out of the undo history (animation frames). */
  setCurveParam(curve: Curve, name: string, value: number, record = true): number {
    const old = curve.getParam(name);
    const v = curve.setParam(name, value);
    if (record) this.history.record({ curveId: curve.id, factor: name, from: old, to: v });
    this.emit((l) => l.curveChanged?.(curve));
    if (record) this.emit((l) => l.historyChanged?.());
    return v;
  }

  /** Takes back the last factor change. The curve becomes the current one. Returns what was done, or null. */
  undo(): { curve: Curve; factor: string; value: number } | null {
    return this.step(() => this.history.undo(), (c) => c.from);
  }

  redo(): { curve: Curve; factor: string; value: number } | null {
    return this.step(() => this.history.redo(), (c) => c.to);
  }

  private step(next: () => ReturnType<FactorHistory["undo"]>, pick: (c: { from: number; to: number }) => number): { curve: Curve; factor: string; value: number } | null {
    for (;;) {
      const c = next();
      if (!c) return null;
      const curve = this.getById(c.curveId);
      if (!curve || !(c.factor in curve.params)) continue; // the curve or factor is gone: skip that step
      const value = curve.setParam(c.factor, pick(c));
      if (this.current !== curve) this.setCurrentCurve(curve);
      this.emit((l) => l.curveChanged?.(curve));
      this.emit((l) => l.historyChanged?.());
      return { curve, factor: c.factor, value };
    }
  }

  /** Old "Scale": units per pixel (0.1, 1, 10 in the old toolbox). */
  setScale(scale: number): void {
    this.view.setScale(scale);
    this.emit((l) => l.viewChanged?.(this.view));
  }

  /** Sets centre and zoom in one step (used when a curve set is loaded). */
  setView(cx: number, cy: number, pxPerUnit: number): void {
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !(pxPerUnit > 0)) throw new Error("invalid view");
    this.view.cx = cx;
    this.view.cy = cy;
    this.view.setScale(1 / pxPerUnit);
    this.emit((l) => l.viewChanged?.(this.view));
  }

  zoomAt(px: number, py: number, factor: number): void {
    this.view.zoomAt(px, py, factor);
    this.emit((l) => l.viewChanged?.(this.view));
  }

  panBy(dxPx: number, dyPx: number): void {
    this.view.panBy(dxPx, dyPx);
    this.emit((l) => l.viewChanged?.(this.view));
  }

  resetView(): void {
    this.view.reset();
    this.emit((l) => l.viewChanged?.(this.view));
  }
}

function checkLineSize(size: number): number {
  if (!Number.isInteger(size) || size < 1 || size > 20) throw new Error("line size must be a whole number from 1 to 20");
  return size;
}
