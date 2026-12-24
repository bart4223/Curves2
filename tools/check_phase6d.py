"""Phase 6 browser check (part d): undo/redo of factor changes and comparing two curves."""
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
        C = "[data-panel=control]"
        await ev("() => window.__curves.manager.removeAll()")
        await pg.click(C + " button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(80)
        val = lambda n, f: ev(f"window.__curves.manager.all.find(c => c.name==='{n}').getParam('{f}')")
        await cmd("curve.add poly2 P")
        for t in ("curve.param P a 1", "curve.param P b 0", "curve.param P c 0"): await cmd(t)
        await cmd("curve.add poly1 L")
        await cmd("curve.param L a 1"); await cmd("curve.param L b 2")
        undo = C + " button:text-is('Undo')"; redo = C + " button:text-is('Redo')"
        ok(not await pg.is_disabled(undo) and await pg.is_disabled(redo), S + "Undo enabled, Redo disabled after changes")

        # buttons
        await pg.click(undo); await pg.wait_for_timeout(100)
        ok(await val("L", "b") == 0, S + "Undo button takes back the last change")
        ok(not await pg.is_disabled(redo), S + "Redo enabled after undo")
        await pg.click(redo); await pg.wait_for_timeout(100)
        ok(await val("L", "b") == 2, S + "Redo button does it again")
        # keyboard (focus on the page body, not in a field)
        await pg.evaluate("document.activeElement && document.activeElement.blur()")
        await pg.keyboard.press("Control+z"); await pg.wait_for_timeout(100)
        ok(await val("L", "b") == 0, S + "Ctrl+Z undoes")
        await pg.keyboard.press("Control+Shift+z"); await pg.wait_for_timeout(100)
        ok(await val("L", "b") == 2, S + "Ctrl+Shift+Z redoes")
        # a text field keeps its own undo
        await pg.focus(inp); await pg.keyboard.press("Control+z"); await pg.wait_for_timeout(100)
        ok(await val("L", "b") == 2, S + "Ctrl+Z in a text field leaves the factors alone")
        # console
        await pg.wait_for_timeout(900)
        await cmd("curve.param P c 1")
        await cmd("history.undo 2"); await pg.wait_for_timeout(100)
        t = await log(); ok("undone 2 steps" in t, S + "history.undo reports " + repr(t[-400:]))
        await cmd("history.redo 2")
        ok(await val("P", "c") == 1 and await val("L", "b") == 2, S + "history.redo restores")

        # animation frames are not recorded
        n0 = await ev("window.__curves.manager.history.undoCount")
        await cmd("curve.select L")
        for t in ("anim.factor a", "anim.range -2 2", "anim.seconds 0.5", "anim.start"):
            await cmd(t)
        await pg.wait_for_timeout(900)
        await cmd("anim.stop")
        n1 = await ev("window.__curves.manager.history.undoCount")
        ok(n1 == n0, S + f"animation does not fill the history ({n0} -> {n1})")

        # compare
        await cmd("curve.param P c 0")
        await cmd("curve.select L")
        await cmd("analysis.compare P")
        ok("meet at" in await log(), S + "analysis.compare lists the meeting points")
        await pg.click(C + " button:text-is('Analyze')")
        await pg.wait_for_timeout(300)
        P = "[data-panel=analysis]"
        opts = await pg.eval_on_selector_all(P + " #ana_compare option", "e => e.map(x => x.textContent)")
        ok(opts == ["(none)", "P"], S + f"compare select lists the other curves {opts}")
        ok(await pg.eval_on_selector(P + " #ana_compare", "e => e.selectedOptions[0].textContent") == "P", S + "select shows the compare curve")
        txt = await pg.inner_text(P + " .analysis-out")
        ok("Intersections with P (2)" in txt, S + "panel lists the intersections")
        pix = lambda: ev("""() => { const cs=[...document.querySelectorAll('canvas')]; return cs.map(c=>{const x=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<x.length;i+=4) if(x[i]) n++; return n;}); }""")
        before = sum(await pix())
        await pg.check(P + " #ana_intersections"); await pg.check(P + " #ana_difference")
        await pg.wait_for_timeout(250)
        ok(sum(await pix()) > before, S + "difference and intersections draw pixels")
        await pg.screenshot(path=f"{OUT}/p6d_compare_{scheme}.png")
        await pg.select_option(P + " #ana_compare", "")
        await pg.wait_for_timeout(250)
        ok("Intersections with" not in await pg.inner_text(P + " .analysis-out"), S + "choosing (none) turns the comparison off")
        # removing the compare curve resets it
        await pg.select_option(P + " #ana_compare", label="P")
        await cmd("curve.remove P")
        await pg.wait_for_timeout(250)
        ok(await ev("window.__curves.stage.getCompare()") is None, S + "removing the compare curve resets the comparison")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
