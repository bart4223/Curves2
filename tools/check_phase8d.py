"""Phase 8d browser check: several animations at once (two factors of one curve, factors of two curves)."""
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
        P = "[data-panel=animation]"
        await ev("() => window.__curves.manager.removeAll()")
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(120)
        par = lambda name, f: ev(f"window.__curves.manager.all.find(c => c.name === '{name}').params['{f}']")
        count = lambda: ev("window.__curves.animUi.items().length")

        await cmd("curve.add poly2 P")
        await cmd("curve.add sin S")
        await cmd("curve.select P")
        await cmd("anim.start a -2 2 100 pingpong")
        await cmd("anim.start b 0 4 100 loop")
        ok(await count() == 2, S + "two factors of one curve run side by side")
        ok("2 animations in this window" in await log(), S + "start reports the number")
        a0, b0 = await par("P", "a"), await par("P", "b")
        await pg.wait_for_timeout(600)
        a1, b1 = await par("P", "a"), await par("P", "b")
        ok(a1 != a0 and b1 != b0, S + f"both factors move ({a0:.3f}->{a1:.3f}, {b0:.3f}->{b1:.3f})")
        await cmd("curve.select S")
        await cmd("anim.start a 0.5 2 100 once")
        ok(await count() == 3, S + "a third animation on another curve")
        await cmd("anim.status")
        t = await log()
        ok(t.count("playing") >= 3 and "P: a from -2 to 2" in t and "S: a from 0.5 to 2" in t, S + "anim.status lists all")
        # restarting the same factor of the same curve does not add another one
        await cmd("anim.start a 0.5 2 50 once")
        ok(await count() == 3, S + "same curve and factor is restarted, not doubled")

        # pause one factor, the others go on
        await cmd("curve.select P")
        await cmd("anim.pause b")
        await pg.wait_for_timeout(100)
        b2 = await par("P", "b"); a2 = await par("P", "a")
        await pg.wait_for_timeout(500)
        ok(await par("P", "b") == b2 and await par("P", "a") != a2, S + "pause b stops only b")
        await cmd("anim.stop b")
        ok(await par("P", "b") == 0, S + "stop b goes back to the start value")
        await cmd("anim.play b")
        await pg.wait_for_timeout(300)
        ok(await par("P", "b") != 0, S + "play b runs again")
        await cmd("anim.play z")
        ok("no animation for factor" in await log(), S + "a factor without animation is refused")

        # panel list
        await pg.click("[data-panel=control] button:text-is('Animate')")
        await pg.wait_for_timeout(300)
        rows = await pg.locator(P + " .anim-row").count()
        ok(rows == 3, S + f"panel lists three animations ({rows})")
        ok(await pg.is_visible(P + " #anim_all"), S + "the all-buttons show with several animations")
        await pg.screenshot(path=f"{OUT}/p8d_panel_{scheme}.png")
        names = await pg.eval_on_selector_all(P + " .anim-row .anim-name", "e => e.map(x => x.textContent)")
        ok(names == ["P · a", "P · b", "S · a"], S + f"rows name curve and factor {names}")
        # row buttons: pause the S row
        row = pg.locator(P + " .anim-row[data-curve=S]")
        await row.locator("button:text-is('Pause')").click()
        await pg.wait_for_timeout(200)
        ok(await ev("window.__curves.animUi.items().find(x => x.curve.name === 'S').item.anim.playing") is False, S + "row Pause pauses that animation")
        ok(await ev("window.__curves.animUi.items().filter(x => x.item.anim.playing).length") == 2, S + "the other two still run")
        await pg.locator(P + " #anim_all button:text-is('Pause all')").click()
        await pg.wait_for_timeout(150)
        ok(await ev("window.__curves.animUi.items().every(x => !x.item.anim.playing)"), S + "Pause all")
        await pg.locator(P + " #anim_all button:text-is('Stop all')").click()
        await pg.wait_for_timeout(150)
        ok(await par("P", "a") == -2 and await par("P", "b") == 0, S + "Stop all goes back to the start values")
        await pg.locator(P + " .anim-row[data-curve=S] button:text-is('✕')").click()
        await pg.wait_for_timeout(200)
        ok(await count() == 2 and await pg.locator(P + " .anim-row").count() == 2, S + "✕ removes a row")
        # clicking a row selects its curve and factor in the form
        await pg.locator(P + " .anim-row[data-factor=b]").click()
        await pg.wait_for_timeout(200)
        ok(await pg.input_value(P + " select >> nth=0") == "b" and await pg.input_value(P + " input >> nth=1") == "4", S + "clicking a row loads its settings into the form")
        # editing while it exists is live
        await pg.fill(P + " input >> nth=2", "50"); await pg.wait_for_timeout(200)
        ok((await ev("window.__curves.animUi.itemFor(window.__curves.manager.currentCurve, 'b').anim.config"))["seconds"] == 50, S + "changing a setting takes effect on the selected animation")
        ok((await ev("window.__curves.animUi.itemFor(window.__curves.manager.currentCurve, 'a').anim.config"))["seconds"] == 100, S + "the other animation is untouched")
        await cmd("anim.remove")
        ok(await count() == 0 and "Nothing is animated" in await pg.inner_text(P + " #anim_list"), S + "remove without factor ends all")
        await cmd("anim.status")
        ok("nothing is animated in this window" in await log(), S + "status after remove")

        # animations belong to their window; a removed curve takes its animations along
        await cmd("curve.select P"); await cmd("anim.start a -1 1 100")
        await cmd("window.add Other")
        await cmd("curve.add poly1 L"); await cmd("anim.start a -1 1 100"); await cmd("anim.start b 0 3 100")
        ok(await ev("window.__curves.animUi.items().length") == 2, S + "the second window has its own two")
        await cmd("curve.remove L")
        await pg.wait_for_timeout(300)
        ok(await ev("window.__curves.animUi.items().length") == 0, S + "removing the curve ends its animations")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
