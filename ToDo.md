# Curves – ToDo

Owner: Bart4223. Status: `open`, `wip`, `done`. Every phase is delivered, tested by Bart4223, then the next one starts.

## Decisions (open for changes)

1. Same stack and way of working as Grids, Clocks, Classify and Evolution.
2. Panels (stage, control, add, curve props, manager props, console, help) are movable panels in one window. Quit is dropped.
3. Real math units with zoom and pan. The old "Scale" (0.1 / 1 / 10 = 10 / 1 / 0.1 px per unit) stays as the console command `view.scale` and as zoom presets.
4. Factors may be negative (old sliders ran only from 0 to 400). Defaults are sensible values per family, not random.
5. Colours come from a named palette with light and dark variants plus "Other...", not random with random transparency.
6. Dark mode automatically after the system setting from the start, no checkbox. Modern look as checkbox, saved.
7. README and ToDo in English, answers in German, file paths listed under every delivery.

## Old behaviour that is not ported on purpose

| Old | New |
|---|---|
| `getMin()/getMax()` of a definition area start at 0, so they never return negative areas | Computed correctly |
| `setCurveNewName` / `setCurveLineColor` fire the change event for the *current* curve, not the changed one | Event for the changed curve |
| `getFormula()` uses `replaceAll` with the factor name, which also replaces letters inside other text | Formula is a template with `{a}` slots |
| Points are cut to whole pixels (`getXAsInt`) | Float coordinates |
| Stage 800x800 and info text position hard-coded | Layout follows the panel size |
| Initial factor is a random part of the slider maximum | Defaults per family, random only via command |
| Random alpha in the line colour | Fixed palette |

## Phase 0 – Plan  (done)

- [x] Read the old code (35 Java files, 3 families, no saved data, no file formats to import)
- [x] README.md, ToDo.md

## Phase 1 – Core  (done, tested)

- [x] Parameter model: kind (x, y, factor), range, default, description
- [x] Definitions: first, second, third degree polynomial with formula template and description
- [x] Definition areas for x (several intervals, gaps for 1/x later), `NaN` and infinity break the line
- [x] Evaluator: sampling per pixel column of the current view, not a fixed step
- [x] Curve and CurveManager: add, remove, rename, colour, line size, current curve, events with the right curve
- [x] View: zoom, pan, unit/pixel conversion, scale presets of the old version
- [x] Tests: values against the old formulas (a few fixed cases), areas, view maths, manager events

## Phase 2 – Graph window  (done, tested)

- [x] Canvas layers: grid, axes with ticks (every second tick longer as before), curves, info
- [x] Static layers (grid, axes) redraw only when view, size, theme or grid options change; one shared ticker that sleeps when nothing is dirty, `devicePixelRatio`
- [x] Mouse position in units, mouse wheel zoom, drag to pan, double click resets the view
- [x] Dark mode palette by `matchMedia`, redraw on change
- [x] Grid toggle and alternate grid colour (every second grid line in a second colour)
- [x] Grid maths in the core (`grid.ts`: 1-2-5 steps, ticks, number format) with tests
- [x] `build.mjs` builds `dist/Curves.html` (esbuild, single file); checked in Chromium (light and dark)
- [x] Temporary toolbar (+ Line / + Parabola / + Cubic, Remove, Scale presets, Reset view) so the window can be tried; Phase 3 replaces it with the real panels

## Phase 3 – Curves, panels, files  (done, tested)

- [x] Control panel: Add, Remove, curve combo, "…" (curve props), Props, Editor, Open…, Save, Samples, Help
- [x] Add panel: family, name (placeholder shows the next default name), live formula, one slider per factor (negative allowed), dashed live preview on the stage
- [x] Curve props panel: name, description, colour palette + `#rrggbb`, line size, formula in the curve colour, factor sliders (live), x areas as text
- [x] Manager props panel: line size for all, grid, alternate grid colour, scale presets, reset view
- [x] Movable panels (drag by the title, bring to front, kept inside the window); positions, open state and grid options saved per user (`db` + `user`, `localStorage` as fallback, load first, then save only on change)
- [x] JSON curve sets: save as `Curves.json` (`downloads`, Save is hidden if unavailable), open (a file with errors opens the editor with the issues instead of being applied), 6 samples
- [x] JSON editor: form rows and JSON text, hint per field (shown on focus), live check (errors block Apply and Save, notes inform), Sample click and Open update the open editor, follows the app while nothing was edited, Hide/Show text
- [x] Tests: 70 (files, samples, settings, manager); `tools/check_phase3.py` checks the page in Chromium (light and dark, fake `db`/`user`/`downloads`, and without the runtime)

## Phase 4 – Several windows  (open)

Decision: independent windows (variant B). Every graph window has its own curve set (own manager), own view, own files. Dropped: "one stage with extra view panels over the same curves" (variant A).

- [ ] Core: a `Workspace` that holds several managers (windows), the active one, add / remove / rename / reorder; ids per workspace; listeners for window added, removed, active changed
- [ ] Graph windows as floating, movable and resizable panels with their own three canvas layers, shared ticker, own grid options; the full-window stage becomes the first window
- [ ] Control, Add, Curve props, Manager props and Editor always act on the active window (click or focus a window to activate it; title shows which one); window combo and New window / Close window in Control
- [ ] Open, Save, Samples and Editor Apply work per window (file name per window); Save all / Open as new window
- [ ] Saved layout: all windows with their positions, sizes, views and curve sets (`db` + `user`, `localStorage` fallback), per-window grid options
- [ ] Tests for the workspace; browser check with two windows (independent zoom, curves, active window, close, saved layout); samples open in a new window on request
- [ ] Open question for the test: should each window also keep its own Props values (line size for all, scale), or share them? Plan: own per window

## Phase 5 – Console and app  (open)

- [ ] One command table as the single source: console, buttons, Mac menu, help, shortcuts, tab completion, grey suggestion
- [ ] Commands also address windows: `window.add`, `window.remove`, `window.select`; the other commands act on the active window
- [ ] Commands: `curve.add`, `curve.remove`, `curve.rename`, `curve.color`, `curve.param`, `curve.size`, `view.zoom`, `view.scale`, `grid.toggle`, `log.*`, `help`, `reset.all`
- [ ] Script lines `Object.Method params`, `//` comments, stops at the first error with the line number
- [ ] Restore on start (checkbox, default off), state per user via `db`, `localStorage` as fallback
- [ ] Modern look checkbox, Reset all
- [ ] Mac app: menu, Dock icon, no Cmd+Q, shortcuts only Cmd+1–9
- [ ] Log in the console, save log as `.txt`

## Phase 6 – Extras  (open, order to be agreed)

- [ ] Animation: choose a factor, range, speed, play / pause / step, loop, ping-pong, shared ticker, core gets a timestamp
- [ ] More families: sine, cosine, exponential, logarithm, 1/x (with gap), absolute value
- [ ] Own formula: safe expression parser (no `eval`), live check with error position
- [ ] Analysis: roots, extrema, derivative, tangent at the mouse position
- [ ] Step back / forward for factor changes, compare two curves (difference, intersections)

## Phase 7 – Wiki  (open)

- [ ] One short GIF per phase (640x480, shot at 4:3 viewport, 48 colours), dark and Modern look
- [ ] `wiki/wiki.md` with English headings (`## Phase 1 – Core` ...) and picture links
- [ ] `tools/make_gifs.py` kept in the project
- [ ] Browser checks with frozen clock, samples simulated beforehand
