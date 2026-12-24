// All graph windows of the workspace: builds their boxes, keeps them in step with the workspace,
// and converts the whole state to and from workspace data.
import { observeResize } from "./dom.ts";
import type { WindowEntry, WorkspaceData } from "../core/index.ts";
import { applyCurveSet, curveSetFromManager, Workspace, WORKSPACE_FORMAT, WORKSPACE_VERSION } from "../core/index.ts";
import type { CurveSetData } from "../core/index.ts";
import type { Bounds } from "./graphwindow.ts";
import { GraphWindow } from "./graphwindow.ts";

export class WindowsUi {
  readonly ws: Workspace;
  private readonly container: HTMLElement;
  private readonly map = new Map<string, GraphWindow>();
  /** Called when a name, position, size, grid option or the window list changed (for saving). */
  onChange?: () => void;
  /** Called with an error text when a rename was refused. */
  onMessage?: (text: string) => void;

  constructor(container: HTMLElement, ws: Workspace) {
    this.container = container;
    this.ws = ws;
    for (const w of ws.windows) this.build(w);
    ws.addListener({
      windowAdded: (w) => {
        if (!this.map.has(w.id)) this.build(w);
        this.updateClose();
        this.onChange?.();
      },
      windowRemoved: (w) => {
        this.map.get(w.id)?.destroy();
        this.map.delete(w.id);
        this.updateClose();
        this.onChange?.();
      },
      windowRenamed: (w) => {
        this.map.get(w.id)?.setName(w.name);
        this.onChange?.();
      },
      windowMoved: () => this.onChange?.(),
      activeChanged: (w) => {
        for (const [id, gw] of this.map) gw.setActive(id === w.id);
        this.onChange?.();
      },
    });
    this.map.get(ws.active.id)?.setActive(true);
    let last = { w: container.clientWidth, h: container.clientHeight };
    observeResize(container, () => {
      const now = { w: container.clientWidth, h: container.clientHeight };
      for (const gw of this.map.values()) {
        const b = gw.bounds();
        // a window that filled the whole area keeps filling it (a docked panel appeared or the page changed)
        if (b.x === 0 && b.y === 0 && b.w === last.w && b.h === last.h && now.w > 0 && now.h > 0) {
          gw.setBounds({ x: 0, y: 0, w: now.w, h: now.h }, false);
        }
        gw.keepVisible();
      }
      last = now;
    });
  }

  private defaultBounds(index: number): Bounds {
    const cw = this.container.clientWidth || 1000;
    const ch = this.container.clientHeight || 700;
    if (index === 0) return { x: 0, y: 0, w: cw, h: ch };
    const step = 32 * ((index - 1) % 8);
    return { x: 40 + step, y: 160 + step, w: Math.min(520, Math.max(240, cw - 120)), h: Math.min(380, Math.max(200, ch - 200)) };
  }

  private build(entry: WindowEntry, bounds?: Bounds): GraphWindow {
    const index = this.ws.windows.indexOf(entry);
    const gw = new GraphWindow(
      entry,
      this.container,
      {
        onActivate: () => this.ws.setActive(entry),
        onClose: () => this.close(entry),
        onRename: (name) => {
          try {
            this.ws.rename(entry, name);
            return null;
          } catch (e) {
            const m = (e as Error).message;
            this.onMessage?.(m);
            return m;
          }
        },
        onBounds: () => this.onChange?.(),
      },
      bounds ?? this.defaultBounds(index),
    );
    gw.stage.onGridChange(() => this.onChange?.());
    this.map.set(entry.id, gw);
    return gw;
  }

  private updateClose(): void {
    const many = this.ws.windows.length > 1;
    for (const gw of this.map.values()) gw.setCloseEnabled(many);
  }

  of(entry: WindowEntry): GraphWindow {
    const gw = this.map.get(entry.id);
    if (!gw) throw new Error(`no window ui for ${entry.name}`);
    return gw;
  }

  close(entry: WindowEntry): void {
    try {
      this.ws.remove(entry);
    } catch (e) {
      this.onMessage?.((e as Error).message);
    }
  }

  /** New window, optionally with a curve set. Returns the entry or null with a message on failure. */
  newWindow(name?: string, set?: CurveSetData): WindowEntry | null {
    try {
      const entry = this.ws.add(name);
      if (set) applyCurveSet(entry.manager, set);
      return entry;
    } catch (e) {
      this.onMessage?.((e as Error).message);
      return null;
    }
  }

  /** Replaces all windows by the ones in the data. */
  applyWorkspace(data: WorkspaceData): void {
    const fresh = this.ws.replaceAll(data.windows.map((w) => w.name));
    fresh.forEach((entry, i) => {
      const d = data.windows[i];
      applyCurveSet(entry.manager, structuredClone(d.set));
      const gw = this.of(entry);
      if (d.bounds) gw.setBounds(d.bounds);
      if (d.grid) gw.stage.setGrid(d.grid.show, d.grid.alt);
    });
    const act = data.active !== undefined ? this.ws.getByName(data.active) : undefined;
    if (act) this.ws.setActive(act);
    this.onChange?.();
  }

  /** Tiles all windows over the free area: a grid with as many columns as rows (or one more). */
  arrange(): void {
    const n = this.ws.windows.length;
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (n === 0 || cw <= 0 || ch <= 0) return;
    const cols = Math.ceil(Math.sqrt((n * cw) / ch));
    const rows = Math.ceil(n / cols);
    const gap = n === 1 ? 0 : 6;
    const w = (cw - gap * (cols + 1)) / cols;
    const h = (ch - gap * (rows + 1)) / rows;
    this.ws.windows.forEach((entry) => this.of(entry).dragger?.cancel()); // no drag may survive the new layout
    this.ws.windows.forEach((entry, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      this.of(entry).setBounds({ x: gap + c * (w + gap), y: gap + r * (h + gap), w, h });
    });
    this.onChange?.();
  }

  toData(): WorkspaceData {
    return {
      format: WORKSPACE_FORMAT,
      version: WORKSPACE_VERSION,
      active: this.ws.active.name,
      windows: this.ws.windows.map((w) => {
        const gw = this.of(w);
        return { name: w.name, bounds: gw.bounds(), grid: gw.stage.getGrid(), set: curveSetFromManager(w.manager) };
      }),
    };
  }
}
