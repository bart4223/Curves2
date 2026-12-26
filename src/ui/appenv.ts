// The bridge between the command table and the app.
import type { AnimControl, CommandEnv } from "../core/index.ts";
import { startWorkspace } from "../core/index.ts";
import { isDark } from "./theme.ts";
import type { AppState } from "./appstate.ts";
import type { Console } from "./console.ts";
import type { SettingsIo } from "./settingsio.ts";
import type { FileActions } from "./fileactions.ts";
import { saveText } from "./fileio.ts";
import type { PanelHost } from "./panels.ts";
import type { WindowsUi } from "./windows.ts";

export function createEnv(windows: WindowsUi, host: PanelHost, app: AppState, console: Console, files: FileActions, anim: AnimControl, settings: SettingsIo): CommandEnv {
  return {
    anim,
    workspace: windows.ws,
    getGrid: (w) => windows.of(w).stage.getGrid(),
    setGrid: (w, g) => windows.of(w).stage.setGrid(g.show, g.alt),
    getAnalysis: (w) => windows.of(w).stage.getAnalysis(),
    setAnalysis: (w, k, on) => windows.of(w).stage.setAnalysis(k, on),
    getArea: (w) => windows.of(w).stage.getArea(),
    setArea: (w, a) => windows.of(w).stage.setArea(a),
    getCompare: (w) => windows.of(w).stage.getCompare(),
    setCompare: (w, id) => windows.of(w).stage.setCompare(id),
    arrangeWindows: () => windows.arrange(),
    resetAll: () => {
      windows.applyWorkspace(startWorkspace());
      return;
    },
    panelNames: () => host.panels.map((p) => p.id).filter((id) => id !== "control"),
    setPanel: (name, mode) => host.get(name)[mode](),
    getTheme: () => app.theme,
    isDark,
    setTheme: (m) => app.setTheme(m),
    getApp: (k) => app.get(k),
    setApp: (k, v) => app.set(k, v),
    clearLog: () => console.clear(),
    saveLog: async () => (await saveText("Curves-log.txt", console.text())) ?? "Saved Curves-log.txt",
    openFile: () => files.open(false),
    saveFile: () => files.save(),
    saveAll: () => files.saveAll(),
    saveSettings: () => settings.save(),
    openSettings: (parts) => settings.open(parts),
    exportImage: (format, scale, scheme) => files.exportImage(format, scale, scheme),
    openSample: (id, asNew) => files.openSample(id, asNew),
    random: () => Math.random(),
  };
}
