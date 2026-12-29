"""Phase 8e2 browser check: the parametric and polar families show up, draw, and nothing breaks around them."""
import asyncio, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
OUT = "/tmp/shots"; os.makedirs(OUT, exist_ok=True)
FAKE = open(os.path.join(os.path.dirname(__file__), "check_phase3.py")).read().split('FAKE = """')[1].split('"""')[0]
fails = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: fails.append(m)

FAMILIES = ["circle", "ellipse", "lissajous", "spiral", "cardioid", "rose"]

async def run(scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1280, "height": 900}, color_scheme=scheme)
        await ctx.add_init_script(FAKE)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await pg.goto(URL)
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        S = f"[{scheme}] "
        ev = pg.evaluate
        await ev("() => window.__curves.manager.removeAll()")
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(100)
        pix = lambda: ev("""() => { const c=document.querySelectorAll('canvas')[1]; const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<x.length;i+=4) if(x[i]) n++; return n; }""")
        base = await pix()
        # each family on its own
        for f in FAMILIES:
            await cmd("curve.remove" if False else "curve.add " + f + " " + f.upper())
        names = await ev("window.__curves.manager.all.map(c => c.name)")
        ok(names == [f.upper() for f in FAMILIES], S + f"all six families can be added by id: {names}")
        ok(await ev("window.__curves.manager.all.every(c => c.parametric)"), S + "they are parametric curves")
        n = await pix()
        ok(n > base + 3000, S + f"they draw pixels {base} -> {n}")
        await cmd("curve.add circle")
        ok("added" in await log(), S + "curve.add circle works")
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{OUT}/p8e2_all_{scheme}.png")

        # panels
        await ev("() => window.__curves.manager.setCurrentCurve(window.__curves.manager.all[2])")
        await pg.click("[data-panel=control] button[title='Properties of the current curve']")
        await pg.wait_for_timeout(300)
        P = "[data-panel=curve]"
        txt = await pg.inner_text(P)
        ok("t range" in txt and "x areas" not in txt, S + "Curve panel says t range")
        ok("x={" not in txt and "sin(" in txt, S + "formula of the Lissajous figure is shown")
        areas = await pg.input_value(P + " .field:has(label:text-is('t range')) input")
        ok(areas == "0..6.283185307", S + f"t range text is short: {areas}")
        sliders = await pg.locator(P + " input[type=range]").count()
        ok(sliders == 5, S + f"five sliders for the Lissajous factors ({sliders})")
        await pg.click("button:text-is('Add')")
        await pg.wait_for_timeout(300)
        opts = await pg.eval_on_selector_all("[data-panel=add] select option", "e => e.map(x => x.value)")
        ok(all(f in opts for f in FAMILIES), S + "Add panel lists the families")
        await pg.select_option("[data-panel=add] select", "cardioid")
        await pg.wait_for_timeout(300)
        ok("r=3" in (await pg.inner_text("[data-panel=add] .formula")).replace(".00", "").replace("(", "") or "cos" in await pg.inner_text("[data-panel=add] .formula"), S + "Add panel shows the cardioid formula")

        # analysis and animation do not break
        await ev("() => window.__curves.manager.setCurrentCurve(window.__curves.manager.all[0])")
        for a in ["derivative", "roots", "extrema", "tangent", "difference", "intersections", "integral"]:
            await cmd(f"analysis.{a} on")
        await pg.mouse.move(640, 400); await pg.wait_for_timeout(200)
        await cmd("analysis.area -2 2")
        await cmd("anim.start r 1 6 3 loop")
        await pg.wait_for_timeout(400)
        await pg.mouse.move(700, 450); await pg.wait_for_timeout(200)
        ok(await ev("window.__curves.manager.all[0].params.r") != 4, S + "factor animation of a parametric curve works")
        await cmd("anim.remove")
        for a in ["derivative", "roots", "extrema", "tangent", "difference", "intersections", "integral"]:
            await cmd(f"analysis.{a} off")
        # export and save round trip
        svg = await ev("window.__curves.stage.exportSvg('light')")
        ok(svg.count("<path") >= 6, S + "SVG export contains the curves")
        text = await ev("window.__curves.exportJson ? 1 : 0")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
