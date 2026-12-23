// Movable panels above the graph window. Positions and open state can be saved and restored.
import type { PanelLayout } from "../core/index.ts";
import { h } from "./dom.ts";

export interface PanelSpec {
  id: string;
  title: string;
  width: number;
  /** Default position: distance from the left or right edge, and from the top. */
  anchor: "left" | "right";
  x: number;
  y: number;
  /** "bottom": y is the distance from the bottom edge and `height` is the height of the panel. */
  anchorY?: "top" | "bottom";
  height?: number;
  /** "bottom": the panel is fixed along the whole bottom edge, not movable (needs `height`). */
  dock?: "bottom";
}

export class Panel {
  readonly id: string;
  readonly el: HTMLDivElement;
  readonly body: HTMLDivElement;
  readonly spec: PanelSpec;
  x = 0;
  y = 0;
  private opened = false;
  private placed = false;
  onShow?: () => void;
  onHide?: () => void;
  private host: PanelHost;

  constructor(spec: PanelSpec, host: PanelHost) {
    this.spec = spec;
    this.id = spec.id;
    this.host = host;
    this.body = h("div", { class: "panel-body" });
    const close = h("button", { class: "panel-close", title: "Close", onclick: () => this.hide() }, "×");
    const title = h("div", { class: "panel-title" }, h("span", {}, spec.title), close);
    this.el = h("div", { class: spec.dock ? "panel dock-bottom" : "panel", style: { width: spec.dock ? "" : `${spec.width}px`, display: "none" }, dataset: { panel: spec.id } }, title, this.body);
    this.el.addEventListener("pointerdown", () => host.bringToFront(this));
    let drag: { id: number; px: number; py: number } | null = null;
    title.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button") || e.button !== 0 || spec.dock) return;
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY };
      title.setPointerCapture(e.pointerId);
      title.classList.add("dragging");
    });
    title.addEventListener("pointermove", (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      this.moveTo(this.x + e.clientX - drag.px, this.y + e.clientY - drag.py);
      drag.px = e.clientX;
      drag.py = e.clientY;
    });
    const end = (e: PointerEvent) => {
      if (drag && drag.id === e.pointerId) {
        drag = null;
        title.classList.remove("dragging");
        host.changed();
      }
    };
    title.addEventListener("pointerup", end);
    title.addEventListener("pointercancel", end);
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** Default position unless a saved one was applied. */
  private place(): void {
    if (this.placed) return;
    if (this.spec.dock) {
      this.placed = true;
      this.el.style.height = `${this.spec.height ?? 260}px`;
      return;
    }
    const w = this.host.container.clientWidth;
    this.x = this.spec.anchor === "left" ? this.spec.x : w - this.spec.width - this.spec.x;
    this.y = this.spec.anchorY === "bottom" ? this.host.container.clientHeight - (this.spec.height ?? 300) - this.spec.y : this.spec.y;
    this.placed = true;
    this.moveTo(this.x, this.y, false);
  }

  setPosition(x: number, y: number): void {
    this.placed = true;
    this.moveTo(x, y, false);
  }

  moveTo(x: number, y: number, clampIt = true): void {
    if (this.spec.dock) return;
    const cw = this.host.container.clientWidth;
    const ch = Math.max(0, this.host.container.clientHeight - this.host.inset);
    if (clampIt || cw > 0) {
      x = Math.min(Math.max(x, 80 - this.spec.width), Math.max(80 - this.spec.width, cw - 80));
      y = Math.min(Math.max(y, 0), Math.max(0, ch - 30));
    }
    this.x = x;
    this.y = y;
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
    if (ch > 0) this.el.style.maxHeight = `${Math.max(120, ch - y - 8)}px`;
  }

  show(): void {
    if (this.opened) {
      this.host.bringToFront(this);
      return;
    }
    this.opened = true;
    this.place();
    if (this.spec.dock) this.host.setInset(this.spec.height ?? 260);
    this.el.style.display = "";
    this.host.bringToFront(this);
    this.onShow?.();
    this.host.changed();
  }

  hide(): void {
    if (!this.opened) return;
    this.opened = false;
    if (this.spec.dock) this.host.setInset(0);
    this.el.style.display = "none";
    this.onHide?.();
    this.host.changed();
  }

  toggle(): void {
    if (this.opened) this.hide();
    else this.show();
  }
}

export class PanelHost {
  readonly container: HTMLElement;
  readonly panels: Panel[] = [];
  private z = 10;
  /** Called after a panel moved, opened or closed. */
  onLayoutChange?: () => void;
  private quiet = false;

  constructor(container: HTMLElement) {
    this.container = container;
    new ResizeObserver(() => this.clampAll()).observe(container);
  }

  add(spec: PanelSpec): Panel {
    const p = new Panel(spec, this);
    this.panels.push(p);
    this.container.appendChild(p.el);
    return p;
  }

  get(id: string): Panel {
    const p = this.panels.find((q) => q.id === id);
    if (!p) throw new Error(`no panel ${id}`);
    return p;
  }

  /** Space taken along the bottom edge by a docked panel: the graph windows end above it. */
  inset = 0;

  setInset(px: number): void {
    this.inset = px;
    const el = document.getElementById("windows");
    if (el) el.style.bottom = `${px}px`;
    this.clampAll();
  }

  bringToFront(p: Panel): void {
    p.el.style.zIndex = String(++this.z);
  }

  changed(): void {
    if (!this.quiet) this.onLayoutChange?.();
  }

  clampAll(): void {
    for (const p of this.panels) if (p.isOpen) p.moveTo(p.x, p.y);
  }

  layout(): Record<string, PanelLayout> {
    const out: Record<string, PanelLayout> = {};
    for (const p of this.panels) out[p.id] = { x: p.x, y: p.y, open: p.isOpen };
    return out;
  }

  /** Applies saved positions and open states without triggering a save. */
  applyLayout(layout: Record<string, PanelLayout>): void {
    this.quiet = true;
    try {
      for (const p of this.panels) {
        const l = layout[p.id];
        if (!l) continue;
        p.setPosition(l.x, l.y);
        if (l.open) p.show();
        else p.hide();
      }
    } finally {
      this.quiet = false;
    }
  }
}
