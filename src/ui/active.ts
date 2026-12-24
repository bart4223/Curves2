// Presents the active window's manager and stage as one object, so the panels keep working unchanged
// when the active window changes. Events come only from the active window.
import type { CurveListener, CurveManager, WindowEntry, Workspace } from "../core/index.ts";
import type { Stage } from "./stage.ts";

export interface ActiveFacade {
  manager: CurveManager;
  stage: Stage;
  /** Called after the active window changed (editor refresh and so on). */
  onSwitch(cb: () => void): void;
  /** Called after any change in any window (saving). */
  onAnyChange(cb: () => void): void;
}

export function createActive(ws: Workspace, stageOf: (w: WindowEntry) => Stage): ActiveFacade {
  const listeners: CurveListener[] = [];
  const gridCbs: Array<() => void> = [];
  const analysisCbs: Array<() => void> = [];
  const switchCbs: Array<() => void> = [];
  const anyCbs: Array<() => void> = [];
  const attached = new Set<string>();

  function attach(w: WindowEntry): void {
    if (attached.has(w.id)) return;
    attached.add(w.id);
    const live = () => ws.active === w;
    const any = () => anyCbs.forEach((c) => c());
    w.manager.addListener({
      curveAdded: (c) => {
        if (live()) listeners.forEach((l) => l.curveAdded?.(c));
        any();
      },
      curveChanged: (c) => {
        if (live()) listeners.forEach((l) => l.curveChanged?.(c));
        any();
      },
      curveRemoved: (c) => {
        if (live()) listeners.forEach((l) => l.curveRemoved?.(c));
        any();
      },
      currentCurveChanged: (c) => {
        if (live()) listeners.forEach((l) => l.currentCurveChanged?.(c));
        any();
      },
      historyChanged: () => {
        if (live()) listeners.forEach((l) => l.historyChanged?.());
      },
      viewChanged: (v) => {
        if (live()) listeners.forEach((l) => l.viewChanged?.(v));
        any();
      },
    });
    // the stage may not exist yet while the windows are being built
    queueMicrotask(() => {
      try {
        stageOf(w).onGridChange(() => {
          if (live()) gridCbs.forEach((c) => c());
        });
        stageOf(w).onAnalysisChange(() => {
          if (live()) analysisCbs.forEach((c) => c());
        });
      } catch {
        /* window already gone */
      }
    });
  }

  for (const w of ws.windows) attach(w);
  ws.addListener({
    windowAdded: attach,
    activeChanged: (w) => {
      const m = w.manager;
      listeners.forEach((l) => {
        l.currentCurveChanged?.(m.currentCurve);
        l.viewChanged?.(m.view);
      });
      gridCbs.forEach((c) => c());
      analysisCbs.forEach((c) => c());
      switchCbs.forEach((c) => c());
    },
  });

  const manager = new Proxy({} as CurveManager, {
    get(_t, key) {
      if (key === "addListener") return (l: CurveListener) => listeners.push(l);
      const m = ws.active.manager as unknown as Record<string | symbol, unknown>;
      const v = m[key];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(m) : v;
    },
  });

  const stage = new Proxy({} as Stage, {
    get(_t, key) {
      if (key === "onGridChange") return (cb: () => void) => gridCbs.push(cb);
      if (key === "onAnalysisChange") return (cb: () => void) => analysisCbs.push(cb);
      if (key === "setPreview") {
        // clearing reaches every window, so a preview can never stay behind
        return (c: unknown) => {
          if (c === null) for (const w of ws.windows) stageOf(w).setPreview(null);
          else stageOf(ws.active).setPreview(c as never);
        };
      }
      const s = stageOf(ws.active) as unknown as Record<string | symbol, unknown>;
      const v = s[key];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(s) : v;
    },
  });

  return { manager, stage, onSwitch: (cb) => switchCbs.push(cb), onAnyChange: (cb) => anyCbs.push(cb) };
}
