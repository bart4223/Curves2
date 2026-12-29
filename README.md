# Curves

Curves visualizes and animates mathematical functions. It is the rebuild of the
2015 Java/JavaFX application (github.com/bart4223/Curves) as a single-file web
app that also runs as a Mac app (Claude artifact), in the same style as
Grids, Clocks, Classify and Evolution.

Author: Bart4223

## What the original did

- Three curve families: first, second and third degree polynomials
  (`y=ax+b`, `y=ax^2+bx+c`, `y=ax^3+bx^2+cx+d`)
- One Cartesian stage (800x800 px) with grid, axes with ticks and a mouse position display
- Add / remove curves, pick the current curve, rename it, change its colour,
  change its factors with sliders
- Global line size, grid toggle and scale (0.1 / 1 / 10)
- Console with the log, help window
- "Animate" was in the project description but was never built

## What the new version does (target)

- The same three families plus more (sine, cosine, exponential, logarithm, 1/x, ...), and parametric and polar families (circle, ellipse, Lissajous, spiral, cardioid, rose)
  and curves from your own formula
- Several independent graph windows, each with its own curve set, view and files
- Real math coordinates with zoom and pan instead of pixel units
- Floating point drawing (the original cut every point to whole pixels), HiDPI, light and dark mode
- Curve sets saved and loaded as JSON (the original had an empty `CurveComposition` and a "ToDo load")
- Console with suggestions, Modern look, restore on start, JSON editor with live check
- Animation of parameters (play, pause, step, speed, loop, ping-pong), several at once per window
- Analysis: roots, extrema, derivative and tangent at the mouse

## Stack

- TypeScript, esbuild builds one file: `dist/Curves.html`
- Core without DOM (`core/`), tested with `node:test`
- UI separate (`ui.ts`, `page.html`), canvas with an offscreen cache for grid and axes
- Browser checks with Playwright against the local file
- Capabilities: `desktop`, `db`, `user`, `downloads`

## Project layout

```
README.md
ToDo.md
package.json, tsconfig.json
src/core/        params, definition, palette, curve, view, sampler, grid, manager, files, samples, settings, workspace, workspacefile, commands, formula, animation, analysis, history, svgcontext, settingsfile, integral
src/ui.ts        entry point
src/ui/          stage, graphwindow, windows, active, panels, storage, fileio, control, add, curveprops, managerprops, editor, help (console follows in Phase 5)
src/page.html    page and styles
test/*.test.ts   core tests
dist/Curves.html built app
wiki/            wiki.md and one GIF per phase (made by tools/make_gifs.py, `npm run gifs`)
build.mjs        esbuild: src/page.html + src/ui.ts -> dist/Curves.html
tools/check_phase3.py  browser check (panels, editor, files, saved layout)
tools/check_phase4.py  browser check (several windows)
tools/check_phase5.py  browser check (console, commands, modern look, restore, Mac menu)
tools/check_phase6.py  browser check (more families, own formula)
tools/check_phase6b.py browser check (animation)
tools/check_phase6c.py browser check (analysis)
tools/check_phase6d.py browser check (undo/redo, compare)
tools/check_phase8a.py browser check (PNG and SVG export)
tools/check_phase8b.py browser check (settings file export and import)
tools/check_phase8c.py browser check (area under a curve)
tools/check_phase8d.py browser check (several animations at once)
tools/check_phase8e2.py browser check (parametric and polar families)
tools/make_gifs.py     makes the wiki GIFs
```

## Configuration (replaces config.acf / config.amcf)

| Old key | New place |
|---|---|
| `Debuglevel`, `ConsoleShowLog`, `ConsoleShowLogEntrySource` | Console commands `log.level`, `log.source`, `log.show` |
| `AlternateGridColor` | Option "Alternate grid colour" in Props, saved with the settings |
| `DefinitionFilename` (`.adf`, `.amdf`, Java XMLDecoder) | not needed, curve families are built in |

## Develop

```
npm install
npm test        # node:test, core only
npm run check   # tsc --noEmit
npm run build   # writes dist/Curves.html
npm run browser # Chromium check of dist/Curves.html (Playwright, Python)
```

## Version history

| Date | Note |
|---|---|
| 2026-12-21 | Plan (Phase 0) |
| 2026-12-21 | Core: definitions, curves, sampler, view, manager, 44 tests (Phase 1) |
| 2026-12-21 | Graph window: layers, grid and axes, zoom, pan, dark mode, `dist/Curves.html` (Phase 2) |
| 2026-12-21 | Panels, curve sets as JSON, editor with live check, samples, saved layout, 70 tests (Phase 3) |
| 2026-12-21 | Several independent graph windows, workspace file, saved windows, 84 tests (Phase 4) |
| 2026-12-22 | Command table, console with Tab completion and scripts, Modern look, Restore on start, Reset all, Mac menu and Dock icon, `app.dark`, docked control panel and console, Arrange, 100 tests (Phase 5) |
| 2026-12-23 | Six more curve families, own formulas with a safe parser, three samples, 110 tests (Phase 6a) |
| 2026-12-23 | Animation of factors: panel, console commands, one animation per window, 117 tests (Phase 6b) |
| 2026-12-23 | Analysis: roots, extrema, derivative, tangent at the mouse, panel and console commands, ResizeObserver fix, 127 tests (Phase 6c) |
| 2026-12-24 | Own formula curves are editable (panel field, `curve.formula`), 129 tests |
| 2026-12-24 | Animation settings changed in the panel apply at once to a running animation, 130 tests |
| 2026-12-24 | Dragging panels and windows can no longer get stuck (also after Arrange), curve list is not rebuilt per animation frame |
| 2026-12-24 | Animation mode, speed and range are saved with the app settings, 131 tests |
| 2026-12-24 | Settings store: newer copy wins, failed writes are repeated, unreadable database is not overwritten (Restore on start was getting lost), 132 tests |
| 2026-12-24 | Undo / Redo of factor changes (buttons, Ctrl/Cmd+Z, `history.*`), compare two curves: difference and intersections, 139 tests (Phase 6d) |
| 2026-12-24 | Wiki: `wiki/wiki.md` and one GIF per phase, `tools/make_gifs.py` (Phase 7) |
| 2026-12-24 | Export of the active window as PNG (scale 1-4) or SVG, colours as shown, light or dark, `file.png`, `file.svg`, buttons, 145 tests (Phase 8a) |
| 2026-12-25 | Settings file: `settings.save`, `settings.open`, dialog for the parts to take over, buttons in Props, 152 tests (Phase 8b) |
| 2026-12-26 | Several animations at once per window (list in the panel, `anim.play/pause/stop/remove [factor]`), 161 tests (Phase 8d) |
| 2026-12-27 | Core for parametric and polar curves: parameter t, points (x(t), y(t)), adaptive sampling, 170 tests (Phase 8e1, nothing visible yet) |
| 2026-12-27 | Families circle, ellipse, Lissajous, spiral, cardioid, rose (parametric and polar), `t range` in the curve panel, 171 tests (Phase 8e2) |

Note: the browser page and the Mac app keep separate storage. Use `settings.save` in one and `settings.open` in the other to carry app settings, panel positions and windows over.
