// Animation of factors. One shared ticker drives the animators of all windows; the panel edits the active window's.
import type { AnimDefaults, AnimConfig, AnimControl, AnimMode, CurveManager, Curve, Workspace } from "../core/index.ts";
import { ANIM_MODES, Animator, checkAnimConfig, CommandError, factorsOf } from "../core/index.ts";
import { h, clear } from "./dom.ts";
import type { AppState } from "./appstate.ts";
import type { Panel } from "./panels.ts";

interface Entry {
  anim: Animator;
  curveId: string;
}

export class AnimationUi {
  private readonly ws: Workspace;
  private readonly entries = new Map<string, Entry>();
  private raf = 0;
  private last = 0;
  private listeners: Array<() => void> = [];
  readonly control: AnimControl;

  constructor(ws: Workspace) {
    this.ws = ws;
    this.control = {
      start: (f, a, b, s, m) => this.start(f, a, b, s, m),
      play: () => this.play(),
      pause: () => this.pause(),
      stop: () => this.stop(),
      step: (n) => this.step(n),
      status: () => this.status(),
    };
  }

  /** Called after every tick and every change (the panel shows the value). */
  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }

  get manager(): CurveManager {
    return this.ws.active.manager;
  }

  entry(): Entry | undefined {
    return this.entries.get(this.ws.active.id);
  }

  /** The curve an entry belongs to, or undefined when it was removed (then the entry goes too). */
  private curveOf(windowId: string, e: Entry): Curve | undefined {
    const win = this.ws.getById(windowId);
    const c = win?.manager.all.find((x) => x.id === e.curveId);
    if (!c) this.entries.delete(windowId);
    return c;
  }

  private need(): { e: Entry; c: Curve } {
    const e = this.entry();
    const c = e && this.curveOf(this.ws.active.id, e);
    if (!e || !c) throw new CommandError("nothing is animated in this window, use anim.start or the Animation panel");
    return { e, c };
  }

  private apply(windowId: string, e: Entry): void {
    const c = this.curveOf(windowId, e);
    if (!c) return;
    this.ws.getById(windowId)?.manager.setCurveParam(c, e.anim.config.factor, e.anim.value, false);
  }

  /** Checks the settings against the current curve; returns the curve and the config. */
  private check(factor: string, from: number, to: number, seconds: number, mode: AnimMode): { c: Curve; cfg: AnimConfig } {
    const c = this.manager.currentCurve;
    if (!c) throw new CommandError("there is no current curve to animate");
    const f = factor.toLowerCase();
    const p = factorsOf(c.definition).find((x) => x.name === f);
    if (!p) throw new CommandError(`${c.name} has no factor "${factor}", use ${factorsOf(c.definition).map((x) => x.name).join(", ")}`);
    if ((p.min !== undefined && (from < p.min || to < p.min)) || (p.max !== undefined && (from > p.max || to > p.max))) {
      throw new CommandError(`${p.name} must stay between ${p.min} and ${p.max}`);
    }
    const cfg: AnimConfig = { factor: f, from, to, seconds, mode };
    const err = checkAnimConfig(cfg);
    if (err) throw new CommandError(err);
    return { c, cfg };
  }

  /** Changed settings of a running (or paused) animation take effect at once, without a restart. */
  update(factor: string, from: number, to: number, seconds: number, mode: AnimMode): string {
    const { c, cfg } = this.check(factor, from, to, seconds, mode);
    const id = this.ws.active.id;
    const e = this.entries.get(id);
    if (!e || e.curveId !== c.id) throw new CommandError("nothing is animated yet");
    if (e.anim.config.factor !== cfg.factor) {
      // another factor: the old one stays where it is, the new one continues with the same progress
      const next = new Animator(cfg);
      next.update(cfg);
      next.seek(e.anim.progress);
      if (e.anim.playing) next.play();
      this.entries.set(id, { anim: next, curveId: c.id });
    } else e.anim.update(cfg);
    const cur = this.entries.get(id)!;
    this.apply(id, cur);
    if (cur.anim.playing) this.ensureTicker();
    this.emit();
    return `${c.name}: ${cfg.factor} from ${from} to ${to} in ${seconds} s (${mode})`;
  }

  start(factor: string, from: number, to: number, seconds: number, mode: AnimMode): string {
    const { c, cfg } = this.check(factor, from, to, seconds, mode);
    const f = cfg.factor;
    const id = this.ws.active.id;
    const old = this.entries.get(id);
    const anim = old && old.curveId === c.id ? old.anim : new Animator(cfg);
    anim.configure(cfg);
    anim.play();
    this.entries.set(id, { anim, curveId: c.id });
    this.apply(id, { anim, curveId: c.id });
    this.ensureTicker();
    this.emit();
    return `${c.name}: ${f} runs from ${from} to ${to} in ${seconds} s (${mode})`;
  }

  play(): string {
    const { e, c } = this.need();
    e.anim.play();
    this.ensureTicker();
    this.emit();
    return `${c.name}: ${e.anim.config.factor} plays`;
  }

  pause(): string {
    const { e, c } = this.need();
    e.anim.pause();
    this.emit();
    return `${c.name}: paused at ${e.anim.value.toFixed(3)}`;
  }

  stop(): string {
    const { e, c } = this.need();
    e.anim.stop();
    this.apply(this.ws.active.id, e);
    this.emit();
    return `${c.name}: back at ${e.anim.value}`;
  }

  step(n: number): string {
    const { e, c } = this.need();
    e.anim.step(n);
    this.apply(this.ws.active.id, e);
    this.emit();
    return `${c.name}: ${e.anim.config.factor} = ${e.anim.value.toFixed(3)}`;
  }

  status(): string {
    const e = this.entry();
    const c = e && this.curveOf(this.ws.active.id, e);
    if (!e || !c) return "nothing is animated in this window";
    const k = e.anim.config;
    return `${c.name}: ${k.factor} from ${k.from} to ${k.to} in ${k.seconds} s (${k.mode}), now ${e.anim.value.toFixed(3)}, ${e.anim.playing ? "playing" : e.anim.finished ? "finished" : "paused"}`;
  }

  private ensureTicker(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(now: number): void {
    this.raf = 0;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); // a pause in the background does not jump
    this.last = now;
    let any = false;
    for (const [windowId, e] of [...this.entries]) {
      if (!e.anim.playing) continue;
      if (!this.curveOf(windowId, e)) continue;
      e.anim.tick(dt);
      this.apply(windowId, e);
      if (e.anim.playing) any = true;
    }
    this.emit();
    if (any) this.raf = requestAnimationFrame((t) => this.tick(t));
  }
}

export function setupAnimationPanel(panel: Panel, anim: AnimationUi, manager: CurveManager, app: AppState): void {
  const factor = h("select", { title: "Factor of the current curve" });
  const num = (v: number, title: string) => h("input", { type: "number", step: "any", class: "num", value: String(v), title });
  const from = num(-5, "Start value");
  const to = num(5, "End value");
  const seconds = num(4, "Seconds for one pass from start to end");
  const mode = h("select", { title: "loop: again from the start; pingpong: back and forth; once: stops at the end" }, ...ANIM_MODES.map((m) => h("option", { value: m }, m)));
  const status = h("div", { class: "status" });
  const say = (text: string, bad = false) => {
    status.textContent = text;
    status.className = bad ? "status bad" : "status";
  };
  const attempt = (fn: () => string) => {
    try {
      say(fn());
    } catch (e) {
      say((e as Error).message, true);
    }
  };

  const same = (): boolean => {
    const e = anim.entry();
    if (!e) return false;
    const k = e.anim.config;
    return k.factor === factor.value && k.from === Number(from.value) && k.to === Number(to.value) && k.seconds === Number(seconds.value) && k.mode === mode.value && e.curveId === manager.currentCurve?.id;
  };
  const play = h("button", { class: "primary", title: "Play, or resume after a pause" }, "Play");
  play.addEventListener("click", () => attempt(() => (same() ? anim.control.play() : anim.control.start(factor.value, Number(from.value), Number(to.value), Number(seconds.value), mode.value as AnimMode))));
  const pause = h("button", { title: "Pause at the current value" }, "Pause");
  pause.addEventListener("click", () => attempt(() => anim.control.pause()));
  const stop = h("button", { title: "Stop and go back to the start value" }, "Stop");
  stop.addEventListener("click", () => attempt(() => anim.control.stop()));
  const back = h("button", { title: "One step back (a twentieth of a pass)" }, "◀ Step");
  back.addEventListener("click", () => attempt(() => anim.control.step(-1)));
  const fwd = h("button", { title: "One step forward (a twentieth of a pass)" }, "Step ▶");
  fwd.addEventListener("click", () => attempt(() => anim.control.step(1)));

  /** The form shows what runs in this window, or sensible start values for the current curve. */
  function refresh(): void {
    const c = manager.currentCurve;
    const e = anim.entry();
    clear(factor);
    if (!c) {
      factor.appendChild(h("option", { value: "" }, "(no curve)"));
      play.disabled = true;
      say("Add a curve first.");
      return;
    }
    play.disabled = false;
    for (const p of factorsOf(c.definition)) factor.appendChild(h("option", { value: p.name }, p.name));
    if (e && e.curveId === c.id) {
      const k = e.anim.config;
      factor.value = k.factor;
      from.value = String(k.from);
      to.value = String(k.to);
      seconds.value = String(k.seconds);
      mode.value = k.mode;
      say(anim.control.status());
    } else {
      const p = factorsOf(c.definition)[0];
      if (p && !factor.value) factor.value = p.name;
      const pd = factorsOf(c.definition).find((x) => x.name === factor.value);
      const d = app.anim;
      // the last used range, as far as the factor allows it; otherwise the range of the factor
      const fits = !pd || ((pd.min === undefined || (d.from >= pd.min && d.to >= pd.min)) && (pd.max === undefined || (d.from <= pd.max && d.to <= pd.max)));
      if (fits) {
        from.value = String(d.from);
        to.value = String(d.to);
      } else if (pd) {
        from.value = String(Math.max(pd.min ?? -5, -5));
        to.value = String(Math.min(pd.max ?? 5, 5));
      }
      seconds.value = String(d.seconds);
      mode.value = d.mode;
      say(`Animates a factor of ${c.name}.`);
    }
  }
  /** Settings changed while an animation exists: take them over at once. */
  const live = () => {
    const e = anim.entry();
    if (!e || e.curveId !== manager.currentCurve?.id) return;
    attempt(() => anim.update(factor.value, Number(from.value), Number(to.value), Number(seconds.value), mode.value as AnimMode));
  };
  /** The values are remembered for the next visit (only valid ones). */
  const remember = () => {
    const f = Number(from.value);
    const t = Number(to.value);
    const sec = Number(seconds.value);
    const part: Partial<AnimDefaults> = { mode: mode.value as AnimMode };
    if (from.value.trim() !== "" && to.value.trim() !== "" && Number.isFinite(f) && Number.isFinite(t) && f !== t) Object.assign(part, { from: f, to: t });
    if (seconds.value.trim() !== "" && sec >= 0.1 && sec <= 600) part.seconds = sec;
    app.setAnim(part);
  };
  for (const el of [from, to, seconds]) {
    el.addEventListener("input", remember);
    el.addEventListener("input", live);
  }
  mode.addEventListener("change", remember);
  mode.addEventListener("change", live);
  factor.addEventListener("change", () => {
    const c = manager.currentCurve;
    const pd = c && factorsOf(c.definition).find((x) => x.name === factor.value);
    if (pd) {
      from.value = String(Math.max(pd.min ?? -5, -5));
      to.value = String(Math.min(pd.max ?? 5, 5));
    }
    remember();
    live();
  });

  const field = (label: string, el: HTMLElement) => h("div", { class: "field" }, h("label", {}, label), el);
  panel.body.append(
    field("Factor", factor),
    field("From", from),
    field("To", to),
    field("Seconds", seconds),
    field("Mode", mode),
    h("div", { class: "buttons" }, play, pause, stop),
    h("div", { class: "buttons" }, back, fwd),
    status,
  );
  manager.addListener({ currentCurveChanged: refresh, curveRemoved: refresh });
  anim.onChange(() => {
    if (panel.isOpen && anim.entry()) say(anim.control.status());
  });
  panel.onShow = refresh;
  refresh();
}
