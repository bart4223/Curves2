// Console panel: log, input with a grey suggestion, Tab completion, history, pasted scripts.
import type { CommandEnv } from "../core/index.ts";
import { applyTab, complete, runLine, runScript, scan, suggestion } from "../core/index.ts";
import { h } from "./dom.ts";
import type { Panel } from "./panels.ts";

export type LogKind = "cmd" | "out" | "err" | "inf";

export interface Console {
  setEnv(env: CommandEnv): void;
  /** Runs a line or a pasted script and writes the result into the log. */
  exec(text: string): Promise<void>;
  print(text: string, kind?: LogKind): void;
  clear(): void;
  /** The log as plain text, for log.save. */
  text(): string;
  lineCount(): number;
  focus(): void;
}

const MAX_LINES = 2000;

export function setupConsole(panel: Panel): Console {
  let env: CommandEnv | null = null;
  const lines: Array<{ kind: LogKind; text: string }> = [];
  const log = h("div", { class: "clog", tabIndex: 0 });
  const typed = h("span", { class: "typed" });
  const sug = h("span", { class: "sug" });
  const ghost = h("div", { class: "cghost" }, typed, sug);
  const input = h("input", { type: "text", class: "cin", spellcheck: false, autocomplete: "off", placeholder: "Type a command, help lists them" });
  const row = h("div", { class: "cinput" }, h("span", { class: "prompt" }, ">"), h("div", { class: "cfield" }, ghost, input));
  panel.body.append(log, row);
  const history: string[] = [];
  let hpos = 0;

  function print(text: string, kind: LogKind = "out"): void {
    if (text === "") return;
    for (const t of text.split("\n")) {
      lines.push({ kind, text: t });
      log.appendChild(h("div", { class: `cline ${kind}` }, t));
    }
    while (lines.length > MAX_LINES) {
      lines.shift();
      log.firstChild?.remove();
    }
    log.scrollTop = log.scrollHeight;
  }

  function clear(): void {
    lines.length = 0;
    while (log.firstChild) log.firstChild.remove();
  }

  async function exec(text: string): Promise<void> {
    if (!env) return;
    const multi = /\r?\n/.test(text.trim());
    if (!multi) {
      const line = text.trim();
      if (!scan(line).tokens.length) return;
      print(`> ${line}`, "cmd");
      try {
        print(await runLine(env, line), "out");
      } catch (e) {
        print((e as Error).message, "err");
      }
      return;
    }
    const res = await runScript(env, text);
    for (const o of res.output) {
      print(`> ${o.text}`, "cmd");
      print(o.out, "out");
    }
    if (res.error) {
      print(`> ${res.error.text}`, "cmd");
      print(`line ${res.error.line}: ${res.error.message}${res.executed ? ` (${res.executed} line(s) ran before)` : " (nothing ran)"}`, "err");
    } else print(`script done, ${res.executed} line(s)`, "inf");
  }

  function refreshGhost(): void {
    typed.textContent = input.value;
    sug.textContent = "";
    if (!env || input.value === "" || input.selectionStart !== input.value.length) return;
    sug.textContent = suggestion(input.value, complete(env, input.value));
  }

  input.addEventListener("input", refreshGhost);
  input.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") refreshGhost();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const v = input.value;
      if (v.trim() && history[history.length - 1] !== v) history.push(v);
      hpos = history.length;
      input.value = "";
      refreshGhost();
      void exec(v);
    } else if (e.key === "Tab") {
      e.preventDefault();
      if (!env) return;
      const c = complete(env, input.value);
      const next = applyTab(input.value, c);
      if (next !== null) input.value = next;
      else if (c.candidates.length > 1) print(c.candidates.join("   "), "inf");
      refreshGhost();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (history.length === 0) return;
      hpos = Math.max(0, hpos - 1);
      input.value = history[hpos] ?? "";
      refreshGhost();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      hpos = Math.min(history.length, hpos + 1);
      input.value = history[hpos] ?? "";
      refreshGhost();
    } else if (e.key === "Escape") {
      input.value = "";
      refreshGhost();
    } else if (e.key === "ArrowRight" && input.selectionStart === input.value.length && sug.textContent) {
      // accept the grey suggestion with the right arrow, like a shell
      e.preventDefault();
      input.value += sug.textContent;
      refreshGhost();
    }
  });
  input.addEventListener("paste", (e) => {
    const t = e.clipboardData?.getData("text") ?? "";
    if (/\r?\n/.test(t.trim())) {
      e.preventDefault();
      void exec(t);
    }
  });

  panel.onShow = () => {
    if (lines.length === 0 && env) print("Curves console. Type help for the commands, Tab completes.", "inf");
    input.focus();
  };

  return {
    setEnv: (e) => (env = e),
    exec,
    print,
    clear,
    text: () => lines.map((l) => (l.kind === "inf" ? `# ${l.text}` : l.text)).join("\n") + "\n",
    lineCount: () => lines.length,
    focus: () => input.focus(),
  };
}
