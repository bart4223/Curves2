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

## Phase 4 – Several windows  (done, tested)

Decision: independent windows (variant B). Every graph window has its own curve set (own manager), own view, own grid options, own files. Dropped: "one stage with extra view panels over the same curves" (variant A).

- [x] Core: `Workspace` holds several managers (windows), the active one; add / remove / rename / move / replaceAll; unique names, ids per workspace (`w1`…), at most 12 windows, the last window cannot be closed; listeners for added, removed, renamed, moved, active changed
- [x] Graph windows as floating, movable (title) and resizable (corner handle) boxes with their own three canvas layers and stage; the full-window stage is the first window; new windows start below the Control panel; the active window has an accent frame and title
- [x] Control, Add, Curve props, Manager props and Editor always act on the active window (click a window or use the window list); Add preview disappears when the window changes
- [x] Control panel has two rows: curves (Add, Remove, curve list, …, Props, Editor, Samples + "new window", Help) and windows/files (window list, New, Close, Rename, Open…, Open as new…, Save, Save all); rename also by double click on the window title (inline)
- [x] Files: Save writes `<window name>.json` (curve set), Save all writes `Workspace.json` (`curves-workspace`: all windows with name, position, size, grid and curve set); Open… takes a curve set (into the active window) or a workspace file (replaces all windows); Open as new… puts a curve set in a new window named after the file; files with errors show the first issue (curve sets open the editor with all issues)
- [x] Saved layout: all windows with positions, sizes, views, grid options and curve sets (`db` + `user`, `localStorage` fallback), active window; window options (line size, scale, grid) are per window
- [x] Tests: 84 (workspace, workspace file, settings); `tools/check_phase4.py` with two and three windows (independent zoom and curves, activation, editor follows, grid per window, rename, duplicate name refused, move, sample in new window, close, Save all, saved and restored layout, last window stays)

## Phase 5 – Console and app  (done, tested)

- [x] One command table as the single source: console, buttons, Mac menu, help, shortcuts, tab completion, grey suggestion
- [x] Commands also address windows: `window.add`, `window.remove`, `window.select`; the other commands act on the active window
- [x] Commands: `curve.add`, `curve.remove`, `curve.rename`, `curve.color`, `curve.param`, `curve.size`, `view.zoom`, `view.scale`, `grid.toggle`, `log.*`, `help`, `reset.all`
- [x] Script lines `Object.Method params`, `//` comments, stops at the first error with the line number
- [x] Restore on start for curve sets (checkbox, default off); off = fresh start with one window, Parabola and Line; on = windows and curves of the last session. State per user via `db`, `localStorage` as fallback
- [x] Modern look checkbox, Reset all
- [x] Command `app.dark` (dark, light, auto, toggle) and a colour scheme choice in Properties (remembered)
- [x] Control panel docked along the whole top edge; Arrange button and `window.arrange` (Mac menu Cmd+9) tile all windows over the free area
- [x] Console docked along the whole bottom edge, graph windows and panels end above it
- [x] Mac app: menu, Dock icon, no Cmd+Q, shortcuts only Cmd+1–9
- [x] Log in the console, save log as `.txt`

## Phase 6 – Extras  (in four parts, each delivered and tested on its own)

### 6a – More families and own formula  (done, tested)

- [x] More families: sine, cosine, exponential, logarithm, 1/x (with pole), absolute value; no line across a pole
- [x] Own formula: safe expression parser (no `eval`), live check with error position, letters other than x and e become factors with sliders
- [x] Own formulas in files (`formula:<expression>`), console (`curve.add "formula:a*sin(b*x)"`), three new samples

### 6b – Animation  (done, tested)

- [x] Core: `Animator` (factor, range, seconds, loop / ping-pong / once, step), checks, tests
- [x] One animation per graph window, shared ticker that runs only while something plays, time jumps capped
- [x] Animation panel (factor, from, to, seconds, mode, Play / Pause / Stop / Step), Animate button in Control
- [x] Mode, speed and range of the panel are remembered between visits (app settings, no Restore on start needed)
- [x] Changes in the panel apply at once to a running animation (progress and play state are kept)
- [x] Console: `anim.start`, `anim.play`, `anim.pause`, `anim.stop`, `anim.step`, `anim.status`; View menu entry

### 6c – Analysis  (done, tested)

- [x] Core `analysis.ts`: roots (sign changes and touching points, poles are no roots), extrema, derivative (five point formula), tangent, tests
- [x] Per window switches: roots (rings), extrema (diamonds), derivative (dashed), tangent at the mouse position with a readout
- [x] Analysis panel with switches and a list of roots and extrema of the visible part; Analyze button in Control; View menu entry
- [x] Console: `analysis.roots|extrema|derivative|tangent [on|off]`, `analysis.list`, `analysis.at <x>`

### 6a+ – Edit own formulas  (done, tested)

- [x] The Curve panel shows the expression of an own formula curve; Enter or leaving the field applies it, wrong text is marked with its position
- [x] Factors with the same letter keep their value, new letters start at their default
- [x] Console: `curve.formula <curve> <expression>`

### Fix – settings are not lost  (done, tested)

- [x] The newer copy (database or browser) wins at the start; a failed database write is repeated with the next save
- [x] An unreadable database is never overwritten with defaults

### 6d – History and compare  (done, tested)

- [x] Step back / forward for factor changes (`FactorHistory`, buttons Undo / Redo, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, `history.undo|redo [count]`, Window menu); quick changes of one factor merge into one step, animation frames are not recorded
- [x] Compare two curves: "Compare with" in the Analysis panel / `analysis.compare [curve]`, difference curve (dotted), intersections (crosses and list)
- [x] Browser check `tools/check_phase6d.py`; the settings check is served over http (file:// lost localStorage on reload now and then)

## Phase 7 – Wiki  (done, tested)

- [x] One short GIF per phase in `wiki/` (`phase1.gif` … `phase6d.gif`, 640x480, 48 colours, one shared palette per GIF, shot at a 4:3 viewport of 800x600), dark mode and Modern look
- [x] `wiki/wiki.md` with English headings (`## Phase 1 – Core` ...) and picture links
- [x] `tools/make_gifs.py` kept in the project (`npm run gifs`)
- [x] Frozen clock (Playwright clock, time moves only in steps), simulated `window.claude` services (empty database, no samples of a real user); repeated runs give the same pictures, only the animation GIF can differ in single frames

## Phase 8 – Ideas  (open, nothing started)

Each part is delivered and tested on its own and starts only on Bart4223's go. Order from small to large; it can be changed.

### 8a – Export as picture  (done, tested)

- [x] One drawing code for screen, PNG and SVG: `SvgContext` (core, no DOM) understands the canvas calls the graph window uses; the stage draws grid, axes, numbers, curves and analysis overlays into any such context
- [x] PNG export of the active window (window size, scale 1 to 4), SVG export (paths, text as text); colours "screen" (as shown), "light" or "dark" independent of the screen
- [x] Without the mouse info (position, scale pills, tangent) and without the Add preview
- [x] Console `file.png [scale] [screen|light|dark]` and `file.svg [colours]`, buttons PNG / SVG in the Control panel (hidden where saving is not possible), Mac menu File entries "Export PNG…" and "Export SVG…", file named after the window
- [x] Downloads take a Blob now (PNG is binary); tests (SVG context, commands), `tools/check_phase8a.py` (XML valid, size, scale, colours, download receives the file)

### 8b – Settings export and import  (done, tested)

- [x] Core `settingsfile.ts`: format `curves-settings` (version 1; app settings, panel layout, optional windows), check with messages, damaged parts are left out and reported, files of a newer version or other format are refused, `mergeSettings` takes chosen parts only
- [x] Console `settings.save` and `settings.open [all|app|layout|workspace]` (several with commas), buttons "Save settings…" / "Open settings…" in the Props panel, Mac menu File entries
- [x] Import asks what to take over (dialog with the parts the file holds and the number of windows, damaged parts listed); with a part named in the command no dialog; nothing is changed on refusal or cancel
- [x] Imported settings are saved for the next start; "Open…" on a settings file points to the settings command
- [x] Tests (round trip, damaged file, wrong version, merge, commands), `tools/check_phase8b.py` (two pages as browser page and Mac app), README note: browser file and Mac app keep separate storage, this is the bridge

### 8c – Area under a curve  (done, tested)

- [x] Core `integral.ts`: numeric integral between two limits (adaptive Simpson, split at the roots so above and below the axis are told apart), poles and gaps reported instead of a wrong number, only over the x areas of the curve, tests against known integrals
- [x] Switch "Area" in the Analysis panel with limits "Area from" / "Area to" (empty = edge of the window), hatching between curve and x axis, above in the curve colour and below in the text colour, limits as dotted lines (part of PNG and SVG export)
- [x] Value in the panel and in the window (pill), console `analysis.area [from to]` (also reversed limits) and `analysis.integral on|off`
- [x] Between two curves (current and compare curve): checkbox "Area between curves", console `analysis.between on|off`
- [x] Browser check (light and dark), help, README

### 8d – Several animations at once  (done, tested)

- [x] Core: `AnimatorSet` per window (any number of factor animations, one per curve and factor, each with own range, time and mode), tests
- [x] Animation panel: list "Running in this window" with Play/Pause, Stop and remove per row, Play all / Pause all / Stop all / Remove all; the form still edits one factor (clicking a row loads it), changes apply live
- [x] Console: `anim.start` can be called repeatedly (other factors or curves run side by side, same curve and factor restarts), `anim.status` lists all, `anim.play|pause|stop|remove [factor]`, `anim.step [steps] [factor]` (without factor: all of the window)
- [x] History: frames still not recorded; saved animation defaults unchanged, so old settings stay compatible
- [x] Browser check (two factors of one curve, factors of two curves, own window), help, README

### 8e – Polar and parametric curves  (in progress, itself in steps)

- [x] 8e1 Core (done, tested): parameter `t` (kind "t", default range 0 to 2π, the definition areas of such a curve are ranges of t), `parametricDefinition` for pairs (x(t), y(t)), `Curve.pointAt(t)`, sampling that splits every piece longer than 4 px or bending more than a third of a pixel from its chord (cusps stay sharp, far-off parts are not refined, poles are not bridged), tests; nothing new to see in the app yet
- [x] 8e2 Families (done, waiting for test): circle, ellipse, Lissajous, spiral, cardioid and rose; `polarDefinition` converts r(θ) to the same form; the definition areas are ranges of t (panel label "t range", short numbers); Add panel, `curve.add circle`, files and the editor list them; analysis of these curves is cleaned up in 8e5 (until then it finds nothing and does not break)
- [ ] 8e3 Own formulas: `x=...; y=...` and `r=...` in the safe parser (extra letters become factors as before), editable afterwards, files and console (`curve.add "param:cos(t);sin(t)"`)
- [ ] 8e4 Panels: Add and Curve panels show t range and both formulas, sliders for factors, JSON editor and file format (version bump, old files still open)
- [ ] 8e5 What does not apply to them: analysis (roots, extrema, derivative as dy/dx) either supported or switched off with a clear message; animation of factors works
- [ ] 8e6 Samples (circle, Lissajous, spiral), browser check, help, README

### 8f – Wiki after publishing  (open)

- [ ] Upload the pictures to the GitHub wiki and change the links in `wiki/wiki.md` (relative links of the repository or raw URLs, your choice)
- [ ] New GIFs for 8a–8e in `tools/make_gifs.py` and new sections in `wiki/wiki.md`
