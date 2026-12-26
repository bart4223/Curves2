// Open, save and samples as actions that return a message (used by the buttons and by the commands).
import type { CurveManager, ExportScheme } from "../core/index.ts";
import { applyCurveSet, checkCurveSet, checkWorkspace, curveSetFromManager, fileKind, isSettingsFile, safeFileName, samples, stringifyCurveSet, stringifyWorkspace } from "../core/index.ts";
import type { Editor } from "./editor.ts";
import { pickFile, saveText } from "./fileio.ts";
import type { WindowsUi } from "./windows.ts";

export interface FileActions {
  open(asNew: boolean): Promise<string>;
  save(): Promise<string>;
  saveAll(): Promise<string>;
  /** Saves the visible part of the active window as PNG or SVG. */
  exportImage(format: "png" | "svg", scale: number, scheme: ExportScheme): Promise<string>;
  /** Throws an Error with a readable message when the sample is unknown. */
  openSample(idOrName: string, asNew: boolean): string;
}

export function createFileActions(windows: WindowsUi, manager: CurveManager, editor: Editor): FileActions {
  const ws = windows.ws;
  return {
    async open(asNew) {
      const f = await pickFile();
      if (!f) return "";
      if (isSettingsFile(f.text)) return "That is a settings file. Use Open settings… (Props) or settings.open.";
      if (fileKind(f.text) === "workspace") {
        if (asNew) return "That is a workspace file. Use Open… to replace all windows with it.";
        const r = checkWorkspace(f.text);
        if (!r.workspace) {
          const e = r.errors[0];
          return `${f.name}: ${e.path} ${e.message}${r.errors.length > 1 ? ` (and ${r.errors.length - 1} more)` : ""}`;
        }
        windows.applyWorkspace(r.workspace);
        editor.refresh();
        return `Opened workspace ${f.name} with ${r.workspace.windows.length} window(s)`;
      }
      const r = checkCurveSet(f.text);
      if (!r.set) {
        editor.loadText(f.text);
        return `${f.name} has errors, see the editor`;
      }
      let msg: string;
      if (asNew) {
        const entry = windows.newWindow(ws.uniqueName(safeFileName(f.name.replace(/\.json$/i, ""), "Window")), r.set);
        msg = entry ? `Opened ${f.name} in a new window` : "";
      } else {
        applyCurveSet(manager, r.set);
        msg = `Opened ${f.name}`;
      }
      editor.refresh();
      return msg;
    },
    async save() {
      const name = `${safeFileName(ws.active.name, "Curves")}.json`;
      const err = await saveText(name, stringifyCurveSet(curveSetFromManager(manager)));
      return err ?? `Saved ${name}`;
    },
    async exportImage(format, scale, scheme) {
      const stage = windows.of(ws.active).stage;
      const name = `${safeFileName(ws.active.name, "Curves")}.${format}`;
      try {
        const data = format === "png" ? await stage.exportPng(scale, scheme) : new Blob([stage.exportSvg(scheme)], { type: "image/svg+xml" });
        const err = await saveText(name, data);
        return err ?? `Saved ${name}`;
      } catch (e) {
        return `Export failed: ${(e as Error).message ?? e}`;
      }
    },
    async saveAll() {
      const err = await saveText("Workspace.json", stringifyWorkspace(windows.toData()));
      return err ?? "Saved Workspace.json";
    },
    openSample(idOrName, asNew) {
      const key = idOrName.toLowerCase();
      const s = samples.find((x) => x.id.toLowerCase() === key || x.name.toLowerCase() === key) ?? samples.find((x) => x.id.toLowerCase().startsWith(key));
      if (!s) throw new Error(`unknown sample "${idOrName}", use ${samples.map((x) => x.id).join(", ")}`);
      if (asNew) {
        if (!windows.newWindow(ws.uniqueName(s.name), structuredClone(s.set))) throw new Error("the window could not be opened");
      } else applyCurveSet(manager, structuredClone(s.set));
      editor.refresh();
      return s.description;
    },
  };
}
