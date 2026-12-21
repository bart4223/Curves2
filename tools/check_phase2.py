"""Browser check for Phase 2 (graph window). Run: python3 tools/check_phase2.py [outdir]"""
import sys, pathlib
from playwright.sync_api import sync_playwright

out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/check2")
out.mkdir(parents=True, exist_ok=True)
url = (pathlib.Path(__file__).resolve().parent.parent / "dist" / "Curves.html").as_uri()
fails = []

def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)

def state(pg):
    return pg.evaluate("""() => { const v = window.__curves.manager.view;
      return {cx: v.cx, cy: v.cy, ppu: v.pxPerUnit, w: v.width, h: v.height, n: window.__curves.manager.all.length} }""")

def nonblank(pg, layer):
    return pg.evaluate("""(id) => { const c = document.getElementById(id); const d = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n }""", layer)

with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme in ("light", "dark"):
        ctx = b.new_context(viewport={"width": 1100, "height": 760}, color_scheme=scheme, device_scale_factor=2)
        pg = ctx.new_page()
        errors = []
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(url)
        pg.wait_for_timeout(200)
        s = state(pg)
        check(s["n"] == 0, f"[{scheme}] starts without curves")
        dims = pg.evaluate("""() => { const c = document.getElementById('layerGrid'), st = document.getElementById('stage');
          return [c.width, c.height, st.clientWidth, st.clientHeight, devicePixelRatio] }""")
        check(dims[0] == dims[2] * 2 and dims[1] == dims[3] * 2, f"[{scheme}] canvas follows stage size and dpr {dims}")
        check(abs(s["w"] - dims[2]) < 1 and abs(s["h"] - dims[3]) < 1, f"[{scheme}] view size = stage size")
        check(nonblank(pg, "layerGrid") > 100000, f"[{scheme}] grid layer is filled")
        check(nonblank(pg, "layerCurves") == 0, f"[{scheme}] curve layer empty without curves")
        pg.screenshot(path=str(out / f"{scheme}_empty.png"))

        for bid in ("btnLine", "btnParabola", "btnCubic"):
            pg.click("#" + bid)
        pg.wait_for_timeout(100)
        check(state(pg)["n"] == 3, f"[{scheme}] three curves added")
        check(nonblank(pg, "layerCurves") > 500, f"[{scheme}] curves are drawn")
        check(pg.inner_text("#lblCount") == "3 curves", f"[{scheme}] count label")
        # a pixel on the line y = x at x = 2 (first sample line a=1,b=0)
        px = pg.evaluate("""() => { const m = window.__curves.manager, v = m.view, P = v.toPixel(2, 2), c = document.getElementById('layerCurves');
          const d = c.getContext('2d').getImageData(Math.round(P.x*2)-1, Math.round(P.y*2)-1, 3, 3).data; let a = 0; for (let i=3;i<d.length;i+=4) a = Math.max(a, d[i]); return a }""")
        check(px > 0, f"[{scheme}] line y=x passes through (2,2)")
        pg.mouse.move(600, 400)
        pg.wait_for_timeout(100)
        pg.screenshot(path=str(out / f"{scheme}_curves.png"))

        # wheel zoom keeps the unit under the cursor
        box = pg.locator("#layerTop").bounding_box()
        mx, my = box["x"] + 300, box["y"] + 200
        before = pg.evaluate(f"() => window.__curves.manager.view.toUnit(300, 200)")
        pg.mouse.move(mx, my)
        pg.mouse.wheel(0, -300)
        pg.wait_for_timeout(100)
        after = pg.evaluate(f"() => window.__curves.manager.view.toUnit(300, 200)")
        s2 = state(pg)
        check(s2["ppu"] > 40 * 1.1, f"[{scheme}] wheel up zooms in ({s2['ppu']:.1f} px/unit)")
        check(abs(before["x"] - after["x"]) < 1e-6 and abs(before["y"] - after["y"]) < 1e-6, f"[{scheme}] zoom keeps point under cursor")
        check(pg.input_value("#selScale") == "custom", f"[{scheme}] scale select shows custom")
        pg.screenshot(path=str(out / f"{scheme}_zoomed.png"))

        # drag pans
        c0 = state(pg)
        pg.mouse.move(mx, my)
        pg.mouse.down()
        pg.mouse.move(mx + 100, my + 50, steps=5)
        pg.mouse.up()
        c1 = state(pg)
        check(abs((c0["cx"] - c1["cx"]) - 100 / c0["ppu"]) < 1e-6, f"[{scheme}] drag right moves view left by 100 px")
        check(abs((c1["cy"] - c0["cy"]) - 50 / c0["ppu"]) < 1e-6, f"[{scheme}] drag down moves view up by 50 px")

        # double click resets
        pg.mouse.dblclick(mx, my)
        s3 = state(pg)
        check(s3["cx"] == 0 and s3["cy"] == 0 and s3["ppu"] == 40, f"[{scheme}] double click resets view")

        # scale presets
        pg.select_option("#selScale", "0.1")
        check(state(pg)["ppu"] == 10, f"[{scheme}] scale 0.1 = 10 px/unit")
        pg.screenshot(path=str(out / f"{scheme}_scale01.png"))
        pg.select_option("#selScale", "10")
        check(abs(state(pg)["ppu"] - 0.1) < 1e-12, f"[{scheme}] scale 10 = 0.1 px/unit")
        pg.screenshot(path=str(out / f"{scheme}_scale10.png"))
        pg.click("#btnReset")

        # grid toggles
        g_on = nonblank(pg, "layerGrid")
        pg.uncheck("#chkGrid")
        pg.wait_for_timeout(80)
        pg.screenshot(path=str(out / f"{scheme}_nogrid.png"))
        pg.check("#chkGrid")
        pg.check("#chkAlt")
        pg.wait_for_timeout(80)
        pg.screenshot(path=str(out / f"{scheme}_altgrid.png"))
        pg.uncheck("#chkAlt")

        # resize
        pg.set_viewport_size({"width": 800, "height": 600})
        pg.wait_for_timeout(200)
        s4 = state(pg)
        dims2 = pg.evaluate("() => [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight]")
        check(abs(s4["w"] - dims2[0]) < 1 and abs(s4["h"] - dims2[1]) < 1, f"[{scheme}] resize updates the view {s4['w']}x{s4['h']}")

        # remove
        pg.click("#btnRemove"); pg.click("#btnRemove"); pg.click("#btnRemove")
        pg.wait_for_timeout(80)
        check(state(pg)["n"] == 0 and nonblank(pg, "layerCurves") == 0, f"[{scheme}] all curves removed, layer cleared")
        check(pg.inner_text("#lblCount") == "0 curves", f"[{scheme}] count label after removal")
        check(not errors, f"[{scheme}] no console errors {errors}")
        ctx.close()
    b.close()

print("\nFAILED: %d" % len(fails) if fails else "\nALL OK")
sys.exit(1 if fails else 0)
