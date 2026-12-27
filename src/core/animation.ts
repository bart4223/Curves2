// Animation of one factor: from a value to another over a period. The core only does the arithmetic;
// the app calls tick() with the time that passed, so tests can drive it with exact numbers.

export type AnimMode = "loop" | "pingpong" | "once";
export const ANIM_MODES: AnimMode[] = ["loop", "pingpong", "once"];

export interface AnimConfig {
  factor: string;
  from: number;
  to: number;
  /** Seconds for one pass from `from` to `to`. */
  seconds: number;
  mode: AnimMode;
}

/** One step of the step buttons: a twentieth of a pass. */
export const STEP_FRACTION = 1 / 20;

/** Position inside the pass (0 = from, 1 = to) for the progress p, counted in passes. */
export function animFraction(mode: AnimMode, p: number): number {
  if (mode === "once") return Math.min(1, Math.max(0, p));
  if (mode === "loop") return p - Math.floor(p);
  const q = p - 2 * Math.floor(p / 2); // 0 to 2
  return q <= 1 ? q : 2 - q;
}

export function checkAnimConfig(c: AnimConfig): string | null {
  if (!/^[a-z]$/i.test(c.factor)) return "the factor must be one letter";
  if (!Number.isFinite(c.from) || !Number.isFinite(c.to)) return "from and to must be numbers";
  if (c.from === c.to) return "from and to must differ";
  if (!Number.isFinite(c.seconds) || c.seconds < 0.1 || c.seconds > 600) return "the time for one pass must be between 0.1 and 600 seconds";
  if (!ANIM_MODES.includes(c.mode)) return `the mode must be ${ANIM_MODES.join(", ")}`;
  return null;
}

export class Animator {
  private cfg: AnimConfig;
  /** Progress in passes: 1 is one full pass from `from` to `to`. */
  private p = 0;
  playing = false;

  constructor(cfg: AnimConfig) {
    const e = checkAnimConfig(cfg);
    if (e) throw new Error(e);
    this.cfg = { ...cfg };
  }

  get config(): AnimConfig {
    return { ...this.cfg };
  }

  get progress(): number {
    return this.p;
  }

  /** True after a "once" animation reached its end. */
  get finished(): boolean {
    return this.cfg.mode === "once" && this.p >= 1;
  }

  /** The factor value for the current progress. */
  get value(): number {
    return this.cfg.from + (this.cfg.to - this.cfg.from) * animFraction(this.cfg.mode, this.p);
  }

  /** New settings; the animation starts again from the beginning. */
  configure(cfg: AnimConfig): void {
    const e = checkAnimConfig(cfg);
    if (e) throw new Error(e);
    this.cfg = { ...cfg };
    this.p = 0;
  }

  /** New settings while running: progress and play state stay, so the change takes effect at once without a restart. */
  update(cfg: AnimConfig): void {
    const e = checkAnimConfig(cfg);
    if (e) throw new Error(e);
    if (cfg.mode === "once" && this.p > 1) this.p %= 1;
    this.cfg = { ...cfg };
  }

  /** Sets the progress directly (for switching the factor while running). */
  seek(p: number): void {
    this.p = Math.max(0, p);
  }

  play(): void {
    if (this.finished) this.p = 0;
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  /** Stops and goes back to the start value. */
  stop(): void {
    this.playing = false;
    this.p = 0;
  }

  /** Moves by n steps (negative: back) and pauses. */
  step(n: number): void {
    this.playing = false;
    this.p += n * STEP_FRACTION;
    if (this.cfg.mode === "once") this.p = Math.min(1, Math.max(0, this.p));
    else if (this.p < 0) this.p += Math.ceil(-this.p / 2) * 2; // stay positive, both modes repeat after 2 passes
  }

  /** Advances by the time that passed. Returns the new value, or null when nothing is playing. */
  tick(dtSeconds: number): number | null {
    if (!this.playing) return null;
    this.p += Math.max(0, dtSeconds) / this.cfg.seconds;
    if (this.cfg.mode === "once" && this.p >= 1) {
      this.p = 1;
      this.playing = false;
    }
    return this.value;
  }
}

// ---- several animations at once ----

export interface AnimItem {
  curveId: string;
  anim: Animator;
}

/** The animations of one window: any number, at most one per curve and factor. */
export class AnimatorSet {
  private items: AnimItem[] = [];

  /** All animations in the order they were started. */
  get all(): AnimItem[] {
    return [...this.items];
  }

  get size(): number {
    return this.items.length;
  }

  find(curveId: string, factor: string): AnimItem | undefined {
    const f = factor.toLowerCase();
    return this.items.find((i) => i.curveId === curveId && i.anim.config.factor === f);
  }

  forCurve(curveId: string): AnimItem[] {
    return this.items.filter((i) => i.curveId === curveId);
  }

  /** Starts a new animation, or starts the one of the same curve and factor again with the new settings. */
  start(curveId: string, cfg: AnimConfig): AnimItem {
    const old = this.find(curveId, cfg.factor);
    if (old) {
      old.anim.configure(cfg);
      old.anim.play();
      return old;
    }
    const item = { curveId, anim: new Animator(cfg) };
    item.anim.play();
    this.items.push(item);
    return item;
  }

  remove(curveId: string, factor: string): boolean {
    const i = this.find(curveId, factor);
    if (!i) return false;
    this.items = this.items.filter((x) => x !== i);
    return true;
  }

  removeCurve(curveId: string): void {
    this.items = this.items.filter((x) => x.curveId !== curveId);
  }

  clear(): void {
    this.items = [];
  }

  get playing(): boolean {
    return this.items.some((i) => i.anim.playing);
  }

  /** Advances all playing animations; returns those that moved. */
  tick(dtSeconds: number): AnimItem[] {
    const moved: AnimItem[] = [];
    for (const i of this.items) if (i.anim.tick(dtSeconds) !== null) moved.push(i);
    return moved;
  }
}
