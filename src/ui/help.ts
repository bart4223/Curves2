// Help panel (the old welcome text plus the new controls).
import { h } from "./dom.ts";
import type { Panel } from "./panels.ts";

export function setupHelpPanel(panel: Panel): void {
  panel.body.append(
    h("p", {}, "Welcome to Curves..."),
    h("p", {}, "Curves is a project to visualize and animate some mathematical functions."),
    h("p", {}, "To show a new curve press Add and select a curve family."),
    h("h4", {}, "Graph window"),
    h("ul", {},
      h("li", {}, "Mouse wheel: zoom around the pointer"),
      h("li", {}, "Drag: move the view"),
      h("li", {}, "Double click: back to the start view"),
    ),
    h("h4", {}, "Panels"),
    h("ul", {},
      h("li", {}, "Add: new curve with live preview"),
      h("li", {}, "…: name, colour, line size, factors and x areas of the current curve"),
      h("li", {}, "Props: line size of all curves, grid, scale"),
      h("li", {}, "Editor: edit the whole curve set as a form or as JSON"),
      h("li", {}, "Open / Save: curve sets as JSON files; Samples: ready-made sets"),
      h("li", {}, "Drag a panel by its title bar; positions are remembered"),
    ),
    h("p", { class: "dim" }, "Have fun...  (C) by NG MMXV"),
  );
}
