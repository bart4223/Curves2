// Settings to a file and back (the bridge between the browser page and the Mac app, which keep separate storage).
import type { Settings, SettingsPart } from "../core/index.ts";
import { checkSettings, mergeSettings, stringifySettings } from "../core/index.ts";
import type { AppState } from "./appstate.ts";
import type { Editor } from "./editor.ts";
import { pickFile, saveText } from "./fileio.ts";
import type { PanelHost } from "./panels.ts";
import { askSettingsParts } from "./settingsdialog.ts";
import type { WindowsUi } from "./windows.ts";

export interface SettingsIo {
  save(): Promise<string>;
  /** null: ask in a dialog, "all": everything the file holds, or exactly the given parts. */
  open(parts: SettingsPart[] | "all" | null): Promise<string>;
}

export function createSettingsIo(windows: WindowsUi, host: PanelHost, app: AppState, editor: Editor, save: () => void): SettingsIo {
  const current = (): Settings => ({ layout: host.layout(), app: app.snapshot(), workspace: windows.toData() });
  return {
    async save() {
      const err = await saveText("Curves-settings.json", stringifySettings(current()));
      return err ?? "Saved Curves-settings.json";
    },
    async open(wanted) {
      const f = await pickFile();
      if (!f) return "";
      const check = checkSettings(f.text);
      if (!check.settings) {
        const e = check.errors[0];
        return `${f.name}: ${e.path} ${e.message}`;
      }
      let take: SettingsPart[];
      if (wanted === "all") take = check.parts;
      else if (wanted) {
        const missing = wanted.filter((p) => !check.parts.includes(p));
        if (missing.length) return `${f.name} has no usable ${missing.join(", ")} part (it holds: ${check.parts.join(", ")})`;
        take = wanted;
      } else {
        const chosen = await askSettingsParts(f.name, check);
        if (!chosen) return "Import cancelled";
        if (chosen.length === 0) return "Nothing chosen, nothing imported";
        take = chosen;
      }
      const merged = mergeSettings(current(), check.settings, take);
      if (take.includes("app")) app.load(merged.app.modern, merged.app.restore, merged.app.theme, merged.app.anim);
      if (take.includes("layout")) host.applyLayout(merged.layout);
      if (take.includes("workspace") && merged.workspace) {
        windows.applyWorkspace(merged.workspace);
        editor.refresh();
      }
      save();
      const left = check.notes.length ? ` (${check.notes.length} damaged part(s) left out: ${check.notes[0]})` : "";
      return `Imported ${take.join(", ")} from ${f.name}${left}`;
    },
  };
}
