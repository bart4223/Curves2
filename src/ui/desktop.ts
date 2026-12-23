// Mac app: application menu (from the command table) and Dock icon. Does nothing outside the installed app.
import { menuEntries } from "../core/index.ts";
import type { AppState } from "./appstate.ts";
import type { Console } from "./console.ts";

interface MenuItem {
  label?: string;
  role?: string;
  type?: "normal" | "separator" | "checkbox";
  accelerator?: string;
  checked?: boolean;
  submenu?: MenuItem[];
  click?: () => void;
}
interface Desktop {
  Menu?: { setApplicationMenu(t: MenuItem[] | null): Promise<void> };
  app?: { dock?: { setIcon(png: string): Promise<unknown> } };
}

/** An original icon: a parabola and its axes on a blue tile. */
export function drawIcon(): string {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  if (!g) return "";
  const bg = g.createLinearGradient(0, 0, 256, 256);
  bg.addColorStop(0, "#3d7bf0");
  bg.addColorStop(1, "#1c3f9e");
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(16, 16, 224, 224, 48);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 2;
  for (let i = 56; i <= 200; i += 36) {
    g.beginPath();
    g.moveTo(i, 40);
    g.lineTo(i, 216);
    g.moveTo(40, i);
    g.lineTo(216, i);
    g.stroke();
  }
  g.strokeStyle = "#ffffff";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(128, 36);
  g.lineTo(128, 220);
  g.moveTo(36, 160);
  g.lineTo(220, 160);
  g.stroke();
  g.strokeStyle = "#ffb454";
  g.lineWidth = 9;
  g.lineCap = "round";
  g.beginPath();
  for (let x = -60; x <= 60; x += 2) {
    const px = 128 + x * 1.35;
    const py = 160 - 120 + (x * x) / 30;
    if (x === -60) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.stroke();
  return c.toDataURL("image/png");
}

export async function setupDesktop(console: Console, app: AppState): Promise<void> {
  const api = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
  if (!api || typeof api.use !== "function") return;
  let desktop: Desktop | null = null;
  try {
    desktop = (await api.use("desktop")) as Desktop | null;
  } catch {
    return;
  }
  if (!desktop?.Menu) return;
  const menu = desktop.Menu;

  const template = (): MenuItem[] => {
    const group = (name: "File" | "View" | "Window"): MenuItem[] =>
      menuEntries()
        .filter((e) => e.group === name)
        .map((e) => ({
          label: e.label,
          // only Cmd+1 to Cmd+9; Cmd+Q is not offered, the app has no Quit
          ...(e.accel ? { accelerator: `CmdOrCtrl+${e.accel}` } : {}),
          ...(e.check ? { type: "checkbox" as const, checked: app.get(e.check) } : {}),
          click: () => void console.exec(e.line),
        }));
    return [
      { label: "File", submenu: group("File") },
      { role: "editMenu" },
      { label: "View", submenu: group("View") },
      { label: "Window", submenu: group("Window") },
    ];
  };

  const apply = () => menu.setApplicationMenu(template()).catch((e) => console.print(`Menu: ${(e as Error).message}`, "inf"));
  await apply();
  app.onChange(() => void apply());
  try {
    await desktop.app?.dock?.setIcon(drawIcon());
  } catch {
    /* the icon is optional */
  }
}
