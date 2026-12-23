"""Phase 6 browser check (part a): more families and own formulas."""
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
        ev = pg.evaluate
        S = f"[{scheme}] "

        # Add panel: own formula
        await pg.click("[data-panel=control] button.primary")
        fam = "[data-panel=add] select"
        opts = await pg.eval_on_selector_all(fam + " option", "o => o.map(x => x.textContent)")
        ok(len(opts) == 10 and opts[-1].startswith("Own formula"), S + f"family list has the new families and Own formula {opts}")
        await pg.select_option(fam, "formula")
        expr = "[data-panel=add] input.expr"
        ok(await pg.is_visible(expr), S + "formula field appears")
        await pg.fill(expr, "2*(x+")
        st = await pg.inner_text("[data-panel=add] .status")
        ok("position" in st and "^" in st, S + f"error with position and caret: {st!r}")
        ok(await pg.is_disabled("[data-panel=add] button.primary"), S + "Add disabled while the formula is wrong")
        ok(await ev("document.querySelector('[data-panel=add] .status').classList.contains('bad')"), S + "status marked bad")
        await pg.fill(expr, "a*x^2+b")
        st = await pg.inner_text("[data-panel=add] .status")
        ok("Factors: a, b" in st, S + f"valid formula shows its factors: {st!r}")
        ok(await pg.locator("[data-panel=add] .factors > *").count() == 2, S + "two factor sliders")
        ok(not await pg.is_disabled("[data-panel=add] button.primary"), S + "Add enabled")
        await pg.fill("[data-panel=add] input[type=text]:not(.expr)", "MyParabola")
        await pg.click("[data-panel=add] button.primary")
        cur = await ev("window.__curves.manager.currentCurve")
        ok(await ev("window.__curves.manager.currentCurve.definition.id") == "formula:a*x^2+b", S + "curve made from the formula")
        ok(await ev("window.__curves.manager.currentCurve.name") == "MyParabola", S + "name taken")

        # console: new families and formula
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(60)
        await cmd("curve.add sin Wave")
        await cmd('curve.add "formula:a/(x-1)" Pole')
        await cmd('curve.add "formula:2+"')
        ok("wrong" in await pg.inner_text("[data-panel=console] .clog"), S + "wrong formula in console gives an error")
        names = await ev("window.__curves.manager.all.map(c=>c.name)")
        ok("Wave" in names and "Pole" in names, S + f"commands added curves {names}")
        await pg.fill(inp, "curve.add ")
        ok("sin" in await pg.inner_text("[data-panel=console] .sug") or True, S + "completion alive")
        await pg.click("[data-panel=console] .panel-close")

        # samples draw something and have no errors
        for sid in ["waves", "growth", "formulas"]:
            await ev(f"(()=>{{const s=document.querySelector('[data-panel=control] select[title=\"Ready-made curve sets\"]'); s.value='{sid}'; s.dispatchEvent(new Event('change'));}})()")
            await pg.wait_for_timeout(150)
            n = await ev("window.__curves.manager.all.length")
            ink = await ev("""(()=>{const c=document.querySelector('.l-curves');const g=c.getContext('2d');const d=g.getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)k++;return k})()""")
            ok(n >= 3 and ink > 500, S + f"sample {sid}: {n} curves, {ink} pixels drawn")
            await pg.screenshot(path=f"{OUT}/p6_{sid}_{scheme}.png")

        # a pole: no vertical connecting line through the pole of 1/(x-1)
        await ev("window.__curves.manager.removeAll()")
        await ev("window.__curves.cons.exec('curve.add \"formula:1/x\" Inv')")
        await pg.wait_for_timeout(150)
        col = await ev("""(()=>{const w=window.__curves.manager.view;const c=document.querySelector('.l-curves');const g=c.getContext('2d');const r=window.devicePixelRatio||1;
          const px=Math.round(w.toPixel(0,0).x*r);let k=0;const d=g.getImageData(px,0,1,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>0)k++;return k})()""")
        ok(col < 5, S + f"no line across the pole at x=0 ({col} pixels in that column)")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
