// Tiny DOM helper: h("div", {class: "x", onclick: fn}, child, "text")
export type Child = Node | string | number | null | undefined | false;

export function append(el: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k === "dataset" && typeof v === "object") Object.assign(el.dataset, v);
    else if (k === "for") el.setAttribute("for", String(v));
    else if (k in el && k !== "list") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** ResizeObserver whose reaction runs in the next frame, so that layout changes made in it
 *  cannot trigger "ResizeObserver loop completed with undelivered notifications". */
export function observeResize(el: Element, cb: () => void): ResizeObserver {
  let queued = false;
  const ro = new ResizeObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      cb();
    });
  });
  ro.observe(el);
  return ro;
}

/** Drag by a title bar. Ends safely on every way the mouse button can get lost (release elsewhere, lost capture,
 *  window blur, a move without a pressed button), so nothing stays stuck to the cursor. */
export function makeDraggable(
  title: HTMLElement,
  canStart: (e: PointerEvent) => boolean,
  onMove: (dx: number, dy: number) => void,
  onEnd: () => void,
): { cancel(): void } {
  let drag: { id: number; px: number; py: number } | null = null;
  const end = () => {
    if (!drag) return;
    const id = drag.id;
    drag = null;
    title.classList.remove("dragging");
    window.removeEventListener("blur", end);
    window.removeEventListener("pointerup", onUp, true);
    try {
      title.releasePointerCapture(id);
    } catch {
      /* already released */
    }
    onEnd();
  };
  const onUp = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.id) end();
  };
  title.addEventListener("pointerdown", (e) => {
    if (drag) end(); // a button that was lost earlier
    if (e.button !== 0 || !canStart(e)) return;
    drag = { id: e.pointerId, px: e.clientX, py: e.clientY };
    title.setPointerCapture(e.pointerId);
    title.classList.add("dragging");
    window.addEventListener("blur", end);
    window.addEventListener("pointerup", onUp, true);
  });
  title.addEventListener("pointermove", (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    if (e.buttons === 0) return end();
    onMove(e.clientX - drag.px, e.clientY - drag.py);
    drag.px = e.clientX;
    drag.py = e.clientY;
  });
  title.addEventListener("pointerup", onUp);
  title.addEventListener("pointercancel", onUp);
  title.addEventListener("lostpointercapture", onUp);
  return { cancel: end };
}
