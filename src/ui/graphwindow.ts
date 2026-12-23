// One graph window: a movable, resizable box with its own three canvas layers and stage.
import type { WindowEntry } from "../core/index.ts";
import { clear, h, observeResize } from "./dom.ts";
import type { Stage } from "./stage.ts";
import { createStage } from "./stage.ts";

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WindowHooks {
  onActivate(): void;
  onClose(): void;
  /** Returns an error text, or null when the new name was accepted. */
  onRename(name: string): string | null;
  onBounds(): void;
}

const MIN_SIZE = 160;
let zCounter = 1;

export class GraphWindow {
  readonly el: HTMLDivElement;
  readonly stage: Stage;
  private readonly titleEl: HTMLDivElement;
  private readonly nameEl: HTMLSpanElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly container: HTMLElement;
  private readonly hooks: WindowHooks;
  private readonly entry: WindowEntry;
  private ready = false;

  constructor(entry: WindowEntry, container: HTMLElement, hooks: WindowHooks, bounds: Bounds) {
    this.entry = entry;
    this.container = container;
    this.hooks = hooks;
    const grid = h("canvas", { class: "l-grid" });
    const curves = h("canvas", { class: "l-curves" });
    const top = h("canvas", { class: "l-top" });
    const stageEl = h("div", { class: "gwin-stage" }, grid, curves, top);
    this.nameEl = h("span", { class: "gwin-name", title: "Double click to rename" }, entry.name);
    this.closeBtn = h("button", { class: "gwin-close", title: "Close this window", onclick: () => hooks.onClose() }, "×");
    this.titleEl = h("div", { class: "gwin-title" }, this.nameEl, this.closeBtn);
    this.el = h("div", { class: "gwin", dataset: { window: entry.id } }, this.titleEl, stageEl);
    this.setBounds(bounds, false);
    this.el.style.zIndex = String(++zCounter);
    container.appendChild(this.el);
    this.stage = createStage(entry.manager, stageEl, grid, curves, top);

    this.el.addEventListener("pointerdown", () => {
      hooks.onActivate();
      this.bringToFront();
    }, true);
    // the title captures the pointer while dragging, so the double click lands on the title, not on the name
    this.titleEl.addEventListener("dblclick", (e) => {
      if (!(e.target as HTMLElement).closest("button, input")) this.startRename();
    });

    let drag: { id: number; px: number; py: number } | null = null;
    const title = this.titleEl;
    title.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).closest("button, input") || e.button !== 0) return;
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY };
      title.setPointerCapture(e.pointerId);
      title.classList.add("dragging");
    });
    title.addEventListener("pointermove", (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const b = this.bounds();
      this.setBounds({ ...b, x: b.x + e.clientX - drag.px, y: b.y + e.clientY - drag.py }, false);
      drag.px = e.clientX;
      drag.py = e.clientY;
    });
    const end = (e: PointerEvent) => {
      if (drag && drag.id === e.pointerId) {
        drag = null;
        title.classList.remove("dragging");
        hooks.onBounds();
      }
    };
    title.addEventListener("pointerup", end);
    title.addEventListener("pointercancel", end);

    // native resize handle: tell the app when the size changed (not for the first layout)
    observeResize(this.el, () => {
      if (this.ready) hooks.onBounds();
    });
    requestAnimationFrame(() => (this.ready = true));
  }

  bounds(): Bounds {
    return { x: this.el.offsetLeft, y: this.el.offsetTop, w: this.el.offsetWidth, h: this.el.offsetHeight };
  }

  setBounds(b: Bounds, clampIt = true): void {
    const w = Math.max(MIN_SIZE, Math.round(b.w));
    const hgt = Math.max(MIN_SIZE, Math.round(b.h));
    let x = Math.round(b.x);
    let y = Math.round(b.y);
    if (clampIt) ({ x, y } = this.clampPosition(x, y, w));
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
    this.el.style.width = `${w}px`;
    this.el.style.height = `${hgt}px`;
  }

  private clampPosition(x: number, y: number, w: number): { x: number; y: number } {
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (cw <= 0 || ch <= 0) return { x, y };
    return { x: Math.min(Math.max(x, 80 - w), Math.max(80 - w, cw - 80)), y: Math.min(Math.max(y, 0), Math.max(0, ch - 30)) };
  }

  /** Pulls the window back into view after the page got smaller. */
  keepVisible(): void {
    const b = this.bounds();
    const p = this.clampPosition(b.x, b.y, b.w);
    if (p.x !== b.x || p.y !== b.y) {
      this.setBounds({ ...b, ...p }, false);
      this.hooks.onBounds();
    }
  }

  bringToFront(): void {
    this.el.style.zIndex = String(++zCounter);
  }

  setActive(active: boolean): void {
    this.el.classList.toggle("active", active);
    if (active) this.bringToFront();
  }

  setName(name: string): void {
    this.nameEl.textContent = name;
  }

  setCloseEnabled(enabled: boolean): void {
    this.closeBtn.disabled = !enabled;
    this.closeBtn.style.visibility = enabled ? "" : "hidden";
  }

  /** Inline rename: the name turns into a text field. */
  startRename(): void {
    if (this.titleEl.querySelector("input")) return;
    const input = h("input", { type: "text", class: "gwin-rename", value: this.entry.name });
    this.nameEl.style.display = "none";
    this.titleEl.insertBefore(input, this.nameEl);
    input.focus();
    input.select();
    let done = false;
    const finish = (commit: boolean) => {
      if (done) return;
      done = true;
      let err: string | null = null;
      if (commit && input.value !== this.entry.name) err = this.hooks.onRename(input.value);
      input.remove();
      this.nameEl.style.display = "";
      if (err) {
        this.nameEl.title = err;
        this.nameEl.classList.add("invalid");
        setTimeout(() => this.nameEl.classList.remove("invalid"), 2500);
      }
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
  }

  destroy(): void {
    clear(this.el);
    this.el.remove();
  }
}
