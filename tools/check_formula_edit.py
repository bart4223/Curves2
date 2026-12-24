"""Browser check: own formula curves are editable in the Curve panel."""
import asyncio, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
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
        await ev("window.__curves.manager.removeAll()")
        await ev("""() => { const m = window.__curves.manager; const d = window.__curves.env; }""")
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(80)
        await cmd('curve.add "formula:a*x+b" F')
        await cmd('panel.show curve')
        P = "[data-panel=curve]"
        await pg.wait_for_timeout(200)
        ok(await pg.is_visible(P + " input.expr"), S + "formula curves show the expression field")
        await pg.fill(P + " input.expr", "a*x^")
        ok("invalid" in (await pg.get_attribute(P + " input.expr", "class")), S + "wrong text is marked while typing")
        ok("position" in await pg.inner_text(P), S + "error with position is shown")
        await pg.fill(P + " input.expr", "a*x^2+c")
        await pg.press(P + " input.expr", "Enter")
        await pg.wait_for_timeout(300)
        ok(await ev("window.__curves.manager.currentCurve.definition.id") == "formula:a*x^2+c", S + "valid text is applied on Enter")
        factors = await pg.eval_on_selector_all(P + " .factors .factor", "e => e.length") if False else await ev("Object.keys(window.__curves.manager.currentCurve.params)")
        ok(factors == ["a", "c"], S + f"factors follow the formula {factors}")
        ok("c" in (await pg.inner_text(P + " .factors")), S + "panel rebuilt with the new factor")
        await cmd("curve.formula F a*sin(x)")
        ok(await ev("window.__curves.manager.currentCurve.definition.id") == "formula:a*sin(x)", S + "curve.formula works")
        await cmd("curve.add poly1 L")
        await pg.wait_for_timeout(200)
        ok(not await pg.is_visible(P + " input.expr"), S + "families have no expression field")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light"); await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
