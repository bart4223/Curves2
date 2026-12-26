"""Phase 6 browser check (part c): analysis (roots, extrema, derivative, tangent)."""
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
        # a clean parabola y = x^2 - 4 as the only curve
        await ev("""() => { const m = window.__curves.manager; m.removeAll(); }""")
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(80)
        await cmd("curve.add poly2 P")
        await cmd("curve.param P a 1")
        await cmd("curve.param P b 0")
        await cmd("curve.param P c -4")
        await cmd("analysis.list")
        t = await log()
        ok("roots: -2, 2" in t and "min at 0 / -4" in t, S + "analysis.list finds roots and the minimum")
        await cmd("analysis.at 3")
        ok("slope 6" in await log(), S + "analysis.at")

        pix = lambda: ev("""() => { const cs=[...document.querySelectorAll('canvas')]; return cs.map(c=>{const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<x.length;i+=4) if(x[i]) n++; return n;}); }""")
        before = await pix()
        await cmd("analysis.roots on"); await cmd("analysis.extrema on"); await cmd("analysis.derivative on"); await cmd("analysis.tangent on")
        await pg.wait_for_timeout(200)
        after = await pix()
        ok(sum(after) > sum(before), S + f"overlays draw pixels {sum(before)} -> {sum(after)}")
        # tangent follows the mouse
        box = await pg.evaluate("(()=>{const c=[...document.querySelectorAll('canvas')].pop().getBoundingClientRect();return [c.x,c.y,c.width,c.height]})()")
        await pg.mouse.move(box[0] + box[2] * 0.7, box[1] + box[3] * 0.5)
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{OUT}/p6c_overlays_{scheme}.png")
        a = await ev("window.__curves.stage.getAnalysis()")
        ok(all(a[k] for k in ("roots","extrema","derivative","tangent")), S + f"four switched on {a}")

        # panel shows the switches and the list
        await pg.click("[data-panel=control] button:text-is('Analyze')")
        await pg.wait_for_timeout(300)
        ok(await pg.is_visible(P), S + "analysis panel opens")
        checks = await pg.eval_on_selector_all(P + " input[type=checkbox]", "e => e.map(x => x.checked)")
        ok(checks == [True, True, True, True, False, False, False, False], S + f"panel boxes follow the commands {checks}")
        txt = await pg.inner_text(P + " .analysis-out")
        ok("x = -2" in txt and "x = 2" in txt and "min" in txt, S + "panel lists roots and extrema")
        await pg.uncheck(P + " #ana_tangent")
        ok(not (await ev("window.__curves.stage.getAnalysis().tangent")), S + "unchecking switches the stage")
        # a zoom changes the visible part: roots at +-2 leave the view
        await cmd("view.center 20 0")
        await pg.wait_for_timeout(300)
        txt = await pg.inner_text(P + " .analysis-out")
        ok("Roots: none" in txt, S + "list follows the visible part")
        await cmd("view.reset")

        # per window: another window has its own switches
        await cmd("window.add Other")
        ok(not any((await ev("window.__curves.stage.getAnalysis()")).values()), S + "new window starts without overlays")
        await cmd("window.select Window1")
        ok((await ev("window.__curves.stage.getAnalysis()"))["roots"], S + "first window kept its overlays")

        # no curve: no error
        await ev("window.__curves.manager.removeAll()")
        await pg.wait_for_timeout(200)
        ok("No curve" in await pg.inner_text(P + " .analysis-out"), S + "no curve is handled")
        await cmd("analysis.list")
        ok("no current curve" in await log(), S + "analysis.list without a curve gives a message")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
