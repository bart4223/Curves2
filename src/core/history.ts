// Undo / redo of factor changes. Many small changes of one factor (a slider drag, typing) become one step.

export interface FactorChange {
  curveId: string;
  factor: string;
  from: number;
  to: number;
}

interface Entry extends FactorChange {
  at: number;
}

export class FactorHistory {
  private undoStack: Entry[] = [];
  private redoStack: Entry[] = [];
  private readonly now: () => number;
  private readonly mergeMs: number;
  private readonly max: number;

  constructor(now: () => number = () => Date.now(), mergeMs = 800, max = 200) {
    this.now = now;
    this.mergeMs = mergeMs;
    this.max = max;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  /** A new change: it ends the redo line. A change of the same factor right after the last one extends that step. */
  record(c: FactorChange): void {
    if (c.from === c.to) return;
    const t = this.now();
    this.redoStack = [];
    const last = this.undoStack[this.undoStack.length - 1];
    if (last && last.curveId === c.curveId && last.factor === c.factor && t - last.at < this.mergeMs) {
      last.to = c.to;
      last.at = t;
      if (last.to === last.from) this.undoStack.pop(); // back where it started: nothing to undo
      return;
    }
    this.undoStack.push({ ...c, at: t });
    if (this.undoStack.length > this.max) this.undoStack.shift();
  }

  /** The last step, which moves to the redo line. The caller applies `from`. */
  undo(): FactorChange | null {
    const e = this.undoStack.pop();
    if (!e) return null;
    this.redoStack.push(e);
    return { curveId: e.curveId, factor: e.factor, from: e.from, to: e.to };
  }

  /** The last undone step, which moves back. The caller applies `to`. */
  redo(): FactorChange | null {
    const e = this.redoStack.pop();
    if (!e) return null;
    e.at = -Infinity; // a later change must not merge into it
    this.undoStack.push(e);
    return { curveId: e.curveId, factor: e.factor, from: e.from, to: e.to };
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
