// The visible part of the plane: center in units, zoom in pixels per unit, size in pixels.
// Replaces the old pixel units. The old "Scale" s meant 1/s pixels per unit (0.1 = 10 px per unit).
import { clamp } from "./params.ts";

export const MIN_PX_PER_UNIT = 0.01;
export const MAX_PX_PER_UNIT = 100000;
/** Old scale presets of the manager toolbox. */
export const SCALE_PRESETS = [0.1, 1, 10];

export interface Point {
  x: number;
  y: number;
}

export class View {
  cx = 0;
  cy = 0;
  pxPerUnit: number;
  width: number;
  height: number;

  constructor(width = 800, height = 800, pxPerUnit = 40) {
    this.width = width;
    this.height = height;
    this.pxPerUnit = clamp(pxPerUnit, MIN_PX_PER_UNIT, MAX_PX_PER_UNIT);
  }

  /** Old style scale value (units per pixel). */
  get scale(): number {
    return 1 / this.pxPerUnit;
  }

  setScale(scale: number): void {
    if (!(scale > 0) || !Number.isFinite(scale)) throw new Error("scale must be a positive number");
    this.pxPerUnit = clamp(1 / scale, MIN_PX_PER_UNIT, MAX_PX_PER_UNIT);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  /** Screen pixel -> unit coordinates (y points up). */
  toUnit(px: number, py: number): Point {
    return {
      x: this.cx + (px - this.width / 2) / this.pxPerUnit,
      y: this.cy - (py - this.height / 2) / this.pxPerUnit,
    };
  }

  /** Unit coordinates -> screen pixel. */
  toPixel(x: number, y: number): Point {
    return {
      x: this.width / 2 + (x - this.cx) * this.pxPerUnit,
      y: this.height / 2 - (y - this.cy) * this.pxPerUnit,
    };
  }

  get xMin(): number {
    return this.cx - this.width / 2 / this.pxPerUnit;
  }
  get xMax(): number {
    return this.cx + this.width / 2 / this.pxPerUnit;
  }
  get yMin(): number {
    return this.cy - this.height / 2 / this.pxPerUnit;
  }
  get yMax(): number {
    return this.cy + this.height / 2 / this.pxPerUnit;
  }

  /** Zoom by a factor (> 1 zooms in); the unit under (px, py) stays under the cursor. */
  zoomAt(px: number, py: number, factor: number): void {
    if (!(factor > 0) || !Number.isFinite(factor)) return;
    const before = this.toUnit(px, py);
    this.pxPerUnit = clamp(this.pxPerUnit * factor, MIN_PX_PER_UNIT, MAX_PX_PER_UNIT);
    const after = this.toUnit(px, py);
    this.cx += before.x - after.x;
    this.cy += before.y - after.y;
  }

  /** Drag by a pixel distance: the content follows the mouse. */
  panBy(dxPx: number, dyPx: number): void {
    this.cx -= dxPx / this.pxPerUnit;
    this.cy += dyPx / this.pxPerUnit;
  }

  reset(): void {
    this.cx = 0;
    this.cy = 0;
    this.pxPerUnit = 40;
  }

  clone(): View {
    const v = new View(this.width, this.height, this.pxPerUnit);
    v.cx = this.cx;
    v.cy = this.cy;
    return v;
  }
}
