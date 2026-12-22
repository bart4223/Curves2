// Workspace: several independent graph windows. Every window has its own CurveManager (curves, view).
import { CurveManager } from "./manager.ts";

export const MAX_WINDOWS = 12;

export interface WindowEntry {
  id: string;
  name: string;
  manager: CurveManager;
}

export interface WorkspaceListener {
  windowAdded?(w: WindowEntry): void;
  windowRemoved?(w: WindowEntry): void;
  windowRenamed?(w: WindowEntry): void;
  windowMoved?(w: WindowEntry): void;
  activeChanged?(w: WindowEntry): void;
}

export class Workspace {
  private list: WindowEntry[] = [];
  private current: WindowEntry;
  private listeners: WorkspaceListener[] = [];
  private counter = 0; // ids per workspace

  /** A workspace always has at least one window. */
  constructor(firstName = "Window1") {
    this.current = this.create(firstName);
    this.list.push(this.current);
  }

  addListener(l: WorkspaceListener): void {
    this.listeners.push(l);
  }

  private emit(fn: (l: WorkspaceListener) => void): void {
    for (const l of [...this.listeners]) fn(l);
  }

  private create(name: string, manager = new CurveManager()): WindowEntry {
    const clean = name.trim();
    if (!clean) throw new Error("a window needs a name");
    if (this.list.some((w) => w.name === clean)) throw new Error(`the name "${clean}" is already used by another window`);
    return { id: `w${++this.counter}`, name: clean, manager };
  }

  get windows(): readonly WindowEntry[] {
    return this.list;
  }

  get active(): WindowEntry {
    return this.current;
  }

  getById(id: string): WindowEntry | undefined {
    return this.list.find((w) => w.id === id);
  }

  getByName(name: string): WindowEntry | undefined {
    return this.list.find((w) => w.name === name);
  }

  /** Window1, Window2, ... the first name not in use; or base, base 2, base 3 for a given base. */
  uniqueName(base?: string): string {
    if (base === undefined) {
      let n = this.counter + 1;
      while (this.getByName(`Window${n}`)) n++;
      return `Window${n}`;
    }
    const b = base.trim() || "Window";
    if (!this.getByName(b)) return b;
    let n = 2;
    while (this.getByName(`${b} ${n}`)) n++;
    return `${b} ${n}`;
  }

  /** Adds a window and makes it the active one. */
  add(name?: string, manager?: CurveManager): WindowEntry {
    if (this.list.length >= MAX_WINDOWS) throw new Error(`at most ${MAX_WINDOWS} windows`);
    const w = this.create(name ?? this.uniqueName(), manager);
    this.list.push(w);
    this.emit((l) => l.windowAdded?.(w));
    this.setActive(w);
    return w;
  }

  /** Removes a window; the neighbour becomes active when the active one goes. */
  remove(w: WindowEntry): void {
    const i = this.list.indexOf(w);
    if (i < 0) throw new Error("unknown window");
    if (this.list.length === 1) throw new Error("the last window cannot be closed");
    this.list.splice(i, 1);
    this.emit((l) => l.windowRemoved?.(w));
    if (this.current === w) this.setActive(this.list[Math.min(i, this.list.length - 1)]);
  }

  rename(w: WindowEntry, name: string): void {
    const clean = name.trim();
    if (!clean) throw new Error("a window needs a name");
    if (this.list.some((x) => x !== w && x.name === clean)) throw new Error(`the name "${clean}" is already used by another window`);
    if (w.name === clean) return;
    w.name = clean;
    this.emit((l) => l.windowRenamed?.(w));
  }

  /** Moves a window to a new place in the list (the order of the window list). */
  move(w: WindowEntry, toIndex: number): void {
    const i = this.list.indexOf(w);
    if (i < 0) throw new Error("unknown window");
    const j = Math.max(0, Math.min(this.list.length - 1, toIndex));
    if (i === j) return;
    this.list.splice(i, 1);
    this.list.splice(j, 0, w);
    this.emit((l) => l.windowMoved?.(w));
  }

  setActive(w: WindowEntry): void {
    if (!this.list.includes(w)) throw new Error("unknown window");
    if (this.current === w) return;
    this.current = w;
    this.emit((l) => l.activeChanged?.(w));
  }

  setActiveById(id: string): void {
    const w = this.getById(id);
    if (!w) throw new Error(`no window ${id}`);
    this.setActive(w);
  }

  /** Replaces all windows by new ones with these names (new managers). The first becomes active. */
  replaceAll(names: string[]): WindowEntry[] {
    if (names.length < 1 || names.length > MAX_WINDOWS) throw new Error(`a workspace needs 1 to ${MAX_WINDOWS} windows`);
    if (new Set(names.map((n) => n.trim())).size !== names.length) throw new Error("window names must be different");
    const old = this.list;
    this.list = [];
    const fresh = names.map((n) => {
      const w = this.create(n);
      this.list.push(w);
      return w;
    });
    // new windows first, so there is never a moment without a window
    for (const w of fresh) this.emit((l) => l.windowAdded?.(w));
    this.current = fresh[0];
    for (const w of old) this.emit((l) => l.windowRemoved?.(w));
    this.emit((l) => l.activeChanged?.(fresh[0]));
    return fresh;
  }
}
