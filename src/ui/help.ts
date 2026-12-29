// Help panel (the old welcome text plus the new controls).
import { helpText } from "../core/index.ts";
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
      h("li", {}, "Add: new curve with live preview; choose Own formula… to type y = f(x), letters other than x and e become factors. Circle, ellipse, Lissajous figure, spiral, cardioid and rose are drawn from a parameter t (θ for polar curves): their areas are a t range, y(x) does not exist for them"),
      h("li", {}, "…: name, colour, line size, factors and x areas of the current curve"),
      h("li", {}, "Props: line size of all curves, grid, scale"),
      h("li", {}, "Animate: let a factor of the current curve run from a start to an end value (loop, ping-pong or once); Step moves a twentieth of a pass. Several factors or curves can run at the same time; the panel lists them with Play, Pause, Stop and remove for each and for all (anim.start again for the next one, anim.play / pause / stop / remove with or without a factor)"),
      h("li", {}, "Analyze: mark roots and extrema of the current curve, draw its derivative, show the tangent at the mouse position; compare it with another curve (difference, intersections); hatch the area under the curve between two limits and show its value (analysis.area, also between two curves)"),
      h("li", {}, "Undo / Redo (Ctrl+Z, Ctrl+Shift+Z, Cmd on the Mac): step back and forward through factor changes; animation frames are not recorded"),
      h("li", {}, "Editor: edit the whole curve set as a form or as JSON"),
      h("li", {}, "Open / Save: curve sets as JSON files; Samples: ready-made sets"),
      h("li", {}, "PNG / SVG (console: file.png [scale 1-4] [screen|light|dark], file.svg [colours]): the visible part of the active window as a picture; without the mouse info and the tangent"),
      h("li", {}, "Drag a panel by its title bar; positions are remembered"),
    ),
    h("p", { class: "dim" }, "Have fun...  (C) by NG MMXV"),
    h("h4", {}, "Console"),
    h("p", {}, "Open the Console and type a command, Tab completes it, Up and Down bring back earlier lines. Pasting several lines runs them as a script: // starts a comment, the first error stops it and names its line. The same commands are in the Mac menu."),
    h("pre", { class: "cmdhelp" }, helpText()),
  );
}
