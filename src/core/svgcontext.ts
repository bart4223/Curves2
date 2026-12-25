// A drawing context that writes SVG. It understands the part of the canvas 2D API that the graph window uses,
// so the same drawing code makes the screen, the PNG and the SVG. No DOM needed.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (n: number) => String(Math.round(n * 100) / 100);

/** Colours of an export: as on the screen, or fixed light or dark. */
export type ExportScheme = "screen" | "light" | "dark";
export const EXPORT_SCHEMES: readonly ExportScheme[] = ["screen", "light", "dark"];

export class SvgContext {
  fillStyle = "#000000";
  strokeStyle = "#000000";
  lineWidth = 1;
  globalAlpha = 1;
  lineJoin: "miter" | "round" | "bevel" = "miter";
  lineCap: "butt" | "round" | "square" = "butt";
  font = "10px sans-serif";
  textAlign: "left" | "right" | "center" | "start" | "end" = "start";
  textBaseline: "alphabetic" | "middle" | "top" | "bottom" | "hanging" | "ideographic" = "alphabetic";

  private out: string[] = [];
  private d: string[] = [];
  private dash: number[] = [];

  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  // state calls that do not matter for SVG
  setTransform(): void {}
  clearRect(): void {}

  setLineDash(segments: number[]): void {
    this.dash = [...segments];
  }

  // ---- paths ----
  beginPath(): void {
    this.d = [];
  }
  moveTo(x: number, y: number): void {
    this.d.push(`M${num(x)} ${num(y)}`);
  }
  lineTo(x: number, y: number): void {
    this.d.push(`L${num(x)} ${num(y)}`);
  }
  closePath(): void {
    this.d.push("Z");
  }
  /** Full circles and arcs (angles in radians, clockwise like canvas). */
  arc(x: number, y: number, r: number, start: number, end: number, ccw = false): void {
    const full = Math.abs(end - start) >= Math.PI * 2 - 1e-9;
    if (full) {
      this.d.push(`M${num(x + r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x - r)} ${num(y)}A${num(r)} ${num(r)} 0 1 1 ${num(x + r)} ${num(y)}Z`);
      return;
    }
    const p = (a: number) => `${num(x + r * Math.cos(a))} ${num(y + r * Math.sin(a))}`;
    let sweep = end - start;
    if (!ccw && sweep < 0) sweep += Math.PI * 2;
    if (ccw && sweep > 0) sweep -= Math.PI * 2;
    const large = Math.abs(sweep) > Math.PI ? 1 : 0;
    this.d.push(`${this.d.length ? "L" : "M"}${p(start)}A${num(r)} ${num(r)} 0 ${large} ${ccw ? 0 : 1} ${p(end)}`);
  }

  // ---- painting ----
  private paint(fill: boolean): void {
    if (this.d.length === 0) return;
    const a = this.globalAlpha < 1 ? ` ${fill ? "fill" : "stroke"}-opacity="${num(this.globalAlpha)}"` : "";
    if (fill) {
      this.out.push(`<path d="${this.d.join("")}" fill="${esc(this.fillStyle)}"${a}/>`);
    } else {
      const dash = this.dash.length ? ` stroke-dasharray="${this.dash.join(" ")}"` : "";
      this.out.push(`<path d="${this.d.join("")}" fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${num(this.lineWidth)}" stroke-linejoin="${this.lineJoin}" stroke-linecap="${this.lineCap}"${dash}${a}/>`);
    }
  }
  stroke(): void {
    this.paint(false);
  }
  fill(): void {
    this.paint(true);
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    const a = this.globalAlpha < 1 ? ` fill-opacity="${num(this.globalAlpha)}"` : "";
    this.out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="${esc(this.fillStyle)}"${a}/>`);
  }

  // ---- text ----
  private textAttrs(x: number, y: number): string {
    const m = /(\d+(?:\.\d+)?)px\s+(.*)$/.exec(this.font);
    const size = m ? m[1] : "10";
    const family = m ? m[2] : "sans-serif";
    const anchor = this.textAlign === "center" ? "middle" : this.textAlign === "right" || this.textAlign === "end" ? "end" : "start";
    const base = this.textBaseline === "middle" ? ' dominant-baseline="middle"' : this.textBaseline === "top" || this.textBaseline === "hanging" ? ' dominant-baseline="hanging"' : "";
    return `x="${num(x)}" y="${num(y)}" font-family="${esc(family)}" font-size="${size}" text-anchor="${anchor}"${base}`;
  }
  fillText(text: string, x: number, y: number): void {
    this.out.push(`<text ${this.textAttrs(x, y)} fill="${esc(this.fillStyle)}">${esc(text)}</text>`);
  }
  /** Outlined text (used as a halo behind the axis numbers). */
  strokeText(text: string, x: number, y: number): void {
    this.out.push(`<text ${this.textAttrs(x, y)} fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${num(this.lineWidth)}" stroke-linejoin="${this.lineJoin}">${esc(text)}</text>`);
  }

  /** The finished SVG document. */
  toSvg(): string {
    const w = num(this.width);
    const h = num(this.height);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${this.out.join("\n")}\n</svg>\n`;
  }
}
