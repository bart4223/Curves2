// Animation of factors. One shared ticker drives the animators of all windows; the panel edits the active window's.
import type { AnimDefaults, AnimConfig, AnimControl, AnimItem, AnimMode, CurveManager, Curve, Workspace } from "../core/index.ts";
import { ANIM_MODES, AnimatorSet, checkAnimConfig, CommandError, factorsOf } from "../core/index.ts";
import { h, clear } from "./dom.ts";
import type { AppState } from "./appstate.ts";
import type { Panel } from "./panels.ts";

export class AnimationUi {
  private readonly ws: Workspace;
  private readonly sets = new Map<string, AnimatorSet>();
  private raf = 0;
  private last = 0;
  private listeners: Array<() => void> = [];
  readonly control: AnimControl;

  constructor(ws: Workspace) {
    this.ws = ws;
    this.control = {
      start: (f, a, b, s, m) => this.start(f, a, b, s, m),
      play: (f) => this.each(f, "plays", (i) => i.anim.play()),
      pause: (f) => this.each(f, "paused", (i) => i.anim.pause()),
      stop: (f) => this.each(f, "stopped", (i) => i.anim.stop(), true),
      step: (n, f) => this.each(f, "stepped", (i) => i.anim.step(n), true),
      remove: (f) => this.remove(f),
      status: () => this.status(),
    };
  }

  /** Called after every tick and every change (the panel shows the values). */
  onChange(cb: () => void): void {
    this.listeners.push(cb);
  }

  private emit(): void {
    this.listeners.forEach((l) => l());
  }

  get manager(): CurveManager {
    return this.ws.active.manager;
  }

  private setOf(windowId: string): AnimatorSet {
    let s = this.sets.get(windowId);
    if (!s) this.sets.set(windowId, (s = new AnimatorSet()));
    return s;
  }

  /** The animations of the active window with their curves; animations of removed curves go. */
  items(windowId = this.ws.active.id): Array<{ item: AnimItem; curve: Curve }> {
    const set = this.setOf(windowId);
    const win = this.ws.getById(windowId);
    const out: Array<{ item: AnimItem; curve: Curve }> = [];
    for (const item of set.all) {
      const curve = win?.manager.all.find((x) => x.id === item.curveId);
      if (curve) out.push({ item, curve });
      else set.removeCurve(item.curveId);
    }
    return out;
  }

  /** The first animation of the current curve (else of the window); kept for the browser checks. */
  entry(): AnimItem | undefined {
    const all = this.items();
    return (all.find((x) => x.curve === this.manager.currentCurve) ?? all[0])?.item;
  }

  /** The animation of a factor of the current curve of the active window. */
  itemFor(curve: Curve | null | undefined, factor: string): AnimItem | undefined {
    return curve ? this.items().find((x) => x.curve === curve && x.item.anim.config.factor === factor.toLowerCase())?.item : undefined;
  }

  private apply(windowId: string, item: AnimItem): void {
    const win = this.ws.getById(windowId);
    const c = win?.manager.all.find((x) => x.id === item.curveId);
    if (c) win!.manager.setCurveParam(c, item.anim.config.factor, item.anim.value, false);
  }

  /** The animations a command meant: one factor of the current curve, or all of the window. */
  private targets(factor?: string): Array<{ item: AnimItem; curve: Curve }> {
    const all = this.items();
    if (factor === undefined) {
      if (!all.length) throw new CommandError("nothing is animated in this window, use anim.start or the Animation panel");
      return all;
    }
    const c = this.manager.currentCurve;
    if (!c) throw new CommandError("there is no current curve");
    const f = factor.toLowerCase();
    const hit = all.filter((x) => x.curve === c && x.item.anim.config.factor === f);
    if (!hit.length) throw new CommandError(`${c.name} has no animation for factor "${factor}"${all.length ? "; running here: " + all.map((x) => `${x.curve.name}.${x.item.anim.config.factor}`).join(", ") : ""}`);
    return hit;
  }

  private each(factor: string | undefined, verb: string, fn: (i: AnimItem) => void, apply = false): string {
    const ts = this.targets(factor);
    const id = this.ws.active.id;
    for (const t of ts) {
      fn(t.item);
      if (apply) this.apply(id, t.item);
    }
    if (ts.some((t) => t.item.anim.playing)) this.ensureTicker();
    this.emit();
    if (ts.length === 1) {
      const { item, curve } = ts[0]!;
      return `${curve.name}: ${item.anim.config.factor} ${verb === "plays" ? "plays" : verb === "paused" ? `paused at ${item.anim.value.toFixed(3)}` : `= ${item.anim.value.toFixed(3)}`}`;
    }
    return `${ts.length} animations ${verb}`;
  }

  private remove(factor?: string): string {
    const ts = this.targets(factor);
    const set = this.setOf(this.ws.active.id);
    for (const t of ts) set.remove(t.curve.id, t.item.anim.config.factor);
    this.emit();
    return ts.length === 1 ? `${ts[0]!.curve.name}: animation of ${ts[0]!.item.anim.config.factor} removed (the factor keeps its value)` : `${ts.length} animations removed`;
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
    const item = this.itemFor(c, cfg.factor);
    if (!item) throw new CommandError("nothing is animated yet");
    item.anim.update(cfg);
    this.apply(id, item);
    if (item.anim.playing) this.ensureTicker();
    this.emit();
    return `${c.name}: ${cfg.factor} from ${from} to ${to} in ${seconds} s (${mode})`;
  }

  start(factor: string, from: number, to: number, seconds: number, mode: AnimMode): string {
    const { c, cfg } = this.check(factor, from, to, seconds, mode);
    const id = this.ws.active.id;
    const item = this.setOf(id).start(c.id, cfg);
    this.apply(id, item);
    this.ensureTicker();
    this.emit();
    const n = this.items().length;
    return `${c.name}: ${cfg.factor} runs from ${from} to ${to} in ${seconds} s (${mode})${n > 1 ? `; ${n} animations in this window` : ""}`;
  }

  status(): string {
    const all = this.items();
    if (!all.length) return "nothing is animated in this window";
    return all
      .map(({ item, curve }) => {
        const k = item.anim.config;
        return `${curve.name}: ${k.factor} from ${k.from} to ${k.to} in ${k.seconds} s (${k.mode}), now ${item.anim.value.toFixed(3)}, ${item.anim.playing ? "playing" : item.anim.finished ? "finished" : "paused"}`;
      })
      .join("\n");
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
    for (const windowId of [...this.sets.keys()]) {
      const set = this.setOf(windowId);
      this.items(windowId); // drops animations of removed curves
      for (const item of set.tick(dt)) this.apply(windowId, item);
      if (set.playing) any = true;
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
  const list = h("div", { class: "anim-list", id: "anim_list" });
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

  /** The animation the form belongs to: the factor chosen here, on the current curve. */
  const mine = () => anim.itemFor(manager.currentCurve, factor.value);
  const same = (): boolean => {
    const e = mine();
    if (!e) return false;
    const k = e.anim.config;
    return k.from === Number(from.value) && k.to === Number(to.value) && k.seconds === Number(seconds.value) && k.mode === mode.value;
  };
  const start = () => anim.control.start(factor.value, Number(from.value), Number(to.value), Number(seconds.value), mode.value as AnimMode);
  const play = h("button", { class: "primary", title: "Play this factor (it is added next to the others), or resume it after a pause" }, "Play");
  play.addEventListener("click", () => attempt(() => (mine() && same() ? anim.control.play(factor.value) : start())));
  const pause = h("button", { title: "Pause this factor" }, "Pause");
  pause.addEventListener("click", () => attempt(() => anim.control.pause(factor.value)));
  const stop = h("button", { title: "Stop this factor and go back to its start value" }, "Stop");
  stop.addEventListener("click", () => attempt(() => anim.control.stop(factor.value)));
  const back = h("button", { title: "One step back (a twentieth of a pass)" }, "◀ Step");
  back.addEventListener("click", () => attempt(() => anim.control.step(-1, factor.value)));
  const fwd = h("button", { title: "One step forward (a twentieth of a pass)" }, "Step ▶");
  fwd.addEventListener("click", () => attempt(() => anim.control.step(1, factor.value)));
  const allBtn = (label: string, title: string, fn: () => string) => {
    const b = h("button", { title }, label);
    b.addEventListener("click", () => attempt(fn));
    return b;
  };
  const allRow = h(
    "div",
    { class: "buttons", id: "anim_all" },
    allBtn("Play all", "Play or resume every animation of this window", () => anim.control.play()),
    allBtn("Pause all", "Pause every animation of this window", () => anim.control.pause()),
    allBtn("Stop all", "Stop every animation of this window", () => anim.control.stop()),
    allBtn("Remove all", "End every animation of this window; the factors keep their values", () => anim.control.remove()),
  );

  let listSig = "";
  /** The list of everything that runs in the active window, rebuilt only when its content changes. */
  function renderList(): void {
    const rows = anim.items();
    const sig = rows.map((r) => `${r.curve.id}:${r.curve.name}:${r.item.anim.config.factor}:${r.item.anim.playing}:${JSON.stringify(r.item.anim.config)}`).join("|") + `|${manager.currentCurve?.id}|${factor.value}`;
    const values = rows.map((r) => r.item.anim.value.toFixed(3));
    for (const [i, el] of [...list.querySelectorAll<HTMLElement>(".anim-val")].entries()) if (sig === listSig && values[i] !== undefined) el.textContent = values[i]!;
    if (sig === listSig) return;
    listSig = sig;
    clear(list);
    allRow.style.display = rows.length > 1 ? "" : "none";
    if (!rows.length) {
      list.appendChild(h("div", { class: "status" }, "Nothing is animated in this window."));
      return;
    }
    rows.forEach(({ item, curve }, i) => {
      const k = item.anim.config;
      const sel = curve === manager.currentCurve && k.factor === factor.value;
      const btn = (label: string, title: string, fn: () => string) => {
        const b = h("button", { class: "mini", title }, label);
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          manager.setCurrentCurve(curve);
          factor.value = k.factor;
          attempt(fn);
          renderList();
        });
        return b;
      };
      const row = h(
        "div",
        { class: "anim-row" + (sel ? " sel" : ""), title: `${curve.name}: ${k.factor} from ${k.from} to ${k.to} in ${k.seconds} s (${k.mode}) – click to edit`, "data-curve": curve.name, "data-factor": k.factor },
        h("span", { class: "anim-name" }, `${curve.name} · ${k.factor}`),
        h("span", { class: "anim-val" }, values[i]!),
        h("span", { class: "anim-state" }, item.anim.playing ? "▶" : item.anim.finished ? "■" : "❚❚"),
        btn(item.anim.playing ? "Pause" : "Play", item.anim.playing ? "Pause this animation" : "Play this animation", () => (item.anim.playing ? anim.control.pause(k.factor) : anim.control.play(k.factor))),
        btn("Stop", "Stop and go back to the start value", () => anim.control.stop(k.factor)),
        btn("✕", "End this animation (the factor keeps its value)", () => anim.control.remove(k.factor)),
      );
      row.addEventListener("click", () => {
        manager.setCurrentCurve(curve);
        factor.value = k.factor;
        refresh();
      });
      list.appendChild(row);
    });
  }

  /** The form shows what runs for this factor, or sensible start values for the current curve. */
  function refresh(): void {
    const c = manager.currentCurve;
    const keep = factor.value;
    clear(factor);
    if (!c) {
      factor.appendChild(h("option", { value: "" }, "(no curve)"));
      play.disabled = true;
      say("Add a curve first.");
      renderList();
      return;
    }
    play.disabled = false;
    for (const p of factorsOf(c.definition)) factor.appendChild(h("option", { value: p.name }, p.name));
    if (keep && factorsOf(c.definition).some((p) => p.name === keep)) factor.value = keep;
    fillForm();
    renderList();
  }
  function fillForm(): void {
    const c = manager.currentCurve;
    if (!c) return;
    const e = mine();
    if (e) {
      const k = e.anim.config;
      from.value = String(k.from);
      to.value = String(k.to);
      seconds.value = String(k.seconds);
      mode.value = k.mode;
      say(anim.control.status().split("\n").find((l) => l.startsWith(`${c.name}: ${k.factor} `)) ?? "");
      return;
    }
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
    say(`Animates a factor of ${c.name}. Play adds it next to the others.`);
  }
  /** Settings changed while this factor is animated: take them over at once. */
  const live = () => {
    if (!mine()) return;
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
    if (mine()) {
      fillForm(); // this factor already runs: show its settings
    } else if (pd) {
      from.value = String(Math.max(pd.min ?? -5, -5));
      to.value = String(Math.min(pd.max ?? 5, 5));
      say(`Play adds ${factor.value} of ${c!.name} next to the others.`);
      remember();
    }
    renderList();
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
    h("h4", {}, "Running in this window"),
    allRow,
    list,
  );
  manager.addListener({ currentCurveChanged: refresh, curveRemoved: refresh });
  anim.onChange(() => {
    if (!panel.isOpen) return;
    const e = mine();
    const c = manager.currentCurve;
    if (e && c) say(anim.control.status().split("\n").find((l) => l.startsWith(`${c.name}: ${e.anim.config.factor} `)) ?? "");
    renderList();
  });
  panel.onShow = refresh;
  refresh();
}
