"""Phase 8c browser check: area under a curve (hatching, limits, panel, between two curves)."""
import asyncio, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
OUT = "/tmp/shots"; os.makedirs(OUT, exist_ok=True)
FAKE = open(os.path.join(os.path.dirname(__file__), "check_phase3.py")).read().split('FAKE = """')[1].split('"""')[0]
fails = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: fails.append(m)

async def run(scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1280, "height": 800}, color_scheme=scheme)
        await ctx.add_init_script(FAKE)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await pg.goto(URL)
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        S = f"[{scheme}] "
        ev = pg.evaluate
        P = "[data-panel=analysis]"
        await ev("() => window.__curves.manager.removeAll()")
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(120)
        # y = x^2 - 4
        await cmd("curve.add poly2 P")
        await cmd("curve.param P a 1"); await cmd("curve.param P b 0"); await cmd("curve.param P c -4")
        pix = lambda: ev("""() => { const c=document.querySelectorAll('canvas')[1]; const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<x.length;i+=4) if(x[i]) n++; return n; }""")
        before = await pix()
        await cmd("analysis.area -2 2")
        await pg.wait_for_timeout(250)
        t = await log()
        ok("integral -10.667" in t and "area 10.667" in t, S + "console reports the integral and the area of x²−4 on [-2,2]")
        ok((await ev("window.__curves.stage.getAnalysis()"))["integral"] is True, S + "area switch is on")
        after = await pix()
        ok(after > before + 500, S + f"hatching draws pixels {before} -> {after}")
        r = await ev("window.__curves.stage.areaResult()")
        ok(abs(r["result"]["value"] + 32 / 3) < 1e-6 and abs(r["result"]["negative"] + 32 / 3) < 1e-6, S + "stage result matches 32/3 below the axis")
        svg = await ev("window.__curves.stage.exportSvg('screen')")
        ok(svg.count("<path") > 40 or svg.count("<line") > 40 or svg.count("stroke-opacity") > 20, S + "hatching is part of the SVG")
        await pg.screenshot(path=f"{OUT}/p8c_area_{scheme}.png")

        # visible part, reversed limits, one limit refused
        await cmd("analysis.area")
        ok("x from -" in await log(), S + "without limits the visible part is used")
        await cmd("analysis.area 2 -2")
        ok("integral 10.667" in await log(), S + "reversed limits change the sign")
        await cmd("analysis.area 1")
        ok("give both limits" in await log(), S + "one limit is refused")

        # panel
        await cmd("analysis.area 0 3")
        await pg.click("[data-panel=control] button:text-is('Analyze')")
        await pg.wait_for_timeout(300)
        ok(await pg.is_visible(P + " #ana_from") and await pg.is_visible(P + " #ana_to") and await pg.is_visible(P + " #ana_between"), S + "panel has the area fields")
        ok(await pg.input_value(P + " #ana_from") == "0" and await pg.input_value(P + " #ana_to") == "3", S + "fields show the limits")
        ok(await pg.is_checked(P + " #ana_integral"), S + "Area switch is checked")
        txt = await pg.inner_text(P + " .analysis-out")
        ok("Area from x = 0 to 3" in txt and "integral -3, area 7.6667" in txt, S + "panel lists the value")
        await pg.fill(P + " #ana_to", "2"); await pg.press(P + " #ana_to", "Enter"); await pg.wait_for_timeout(300)
        txt = await pg.inner_text(P + " .analysis-out")
        ok("to 2" in txt and "integral -5.3333" in txt, S + "editing a limit updates the value")
        await pg.fill(P + " #ana_from", ""); await pg.press(P + " #ana_from", "Enter"); await pg.wait_for_timeout(300)
        ok((await ev("window.__curves.stage.getArea()"))["from"] is None, S + "empty field means the window edge")
        await pg.fill(P + " #ana_from", "abc"); await pg.press(P + " #ana_from", "Enter"); await pg.wait_for_timeout(300)
        ok(await pg.input_value(P + " #ana_from") == "", S + "a wrong entry is cleared")

        # pole
        await cmd("curve.add inv R")
        await cmd("analysis.area -1 1")
        ok("no value: " in await log(), S + "a pole gives no number")
        txt = await pg.inner_text(P + " .analysis-out")
        ok("no value: " in txt, S + "the panel says so too")
        await pg.screenshot(path=f"{OUT}/p8c_pole_{scheme}.png")

        # between two curves: x + 2 above x^2 from -1 to 2 => 4.5
        await cmd("curve.select P")
        await cmd("curve.param P b 0"); await cmd("curve.param P c 0")
        await cmd("curve.add poly1 L")
        await cmd("curve.param L b 2")
        await cmd("curve.select L")
        await cmd("analysis.compare P")
        await cmd("analysis.between on")
        await cmd("analysis.area -1 2")
        ok("L − P" in await log() and "area between 4.5" in await log(), S + "area between two curves is 4.5")
        await pg.wait_for_timeout(250)
        await pg.screenshot(path=f"{OUT}/p8c_between_{scheme}.png")
        ok(await pg.is_checked(P + " #ana_between"), S + "panel checkbox follows the command")
        await cmd("analysis.between off"); await cmd("analysis.integral off")
        ok((await ev("window.__curves.stage.getAnalysis()"))["integral"] is False, S + "switch off")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
