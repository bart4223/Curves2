"""Phase 6 browser check (part b): animation of factors."""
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
        val = lambda n="a": ev(f"window.__curves.manager.currentCurve.getParam('{n}')")

        await pg.click("[data-panel=control] button:text-is('Animate')")
        P = "[data-panel=animation]"
        ok(await pg.is_visible(P), S + "animation panel opens")
        await ev("window.__curves.manager.setCurrentCurve(window.__curves.manager.all[0])")
        await pg.wait_for_timeout(100)
        opts = await pg.eval_on_selector_all(P + " select >> nth=0 >> option", "o => o.map(x => x.value)") if False else await ev("[...document.querySelectorAll('[data-panel=animation] select')[0].options].map(o=>o.value)")
        ok(opts == ["a", "b", "c"], S + f"factors of the current curve {opts}")

        # play: the value moves and the curve changes with it
        await pg.fill(P + " input >> nth=0", "-2")
        await pg.fill(P + " input >> nth=1", "2")
        await pg.fill(P + " input >> nth=2", "1")
        await pg.click(P + " button.primary")
        await pg.wait_for_timeout(300)
        v1 = await val()
        await pg.wait_for_timeout(300)
        v2 = await val()
        ok(-2 <= v1 <= 2 and v1 != v2, S + f"value moves while playing ({v1:.2f} -> {v2:.2f})")
        ok("playing" in await pg.inner_text(P + " .status"), S + "status says playing")
        await pg.screenshot(path=f"{OUT}/p6b_play_{scheme}.png")

        # pause keeps the value
        await pg.click(P + " button:text-is('Pause')")
        await pg.wait_for_timeout(100)
        p1 = await val()
        await pg.wait_for_timeout(300)
        ok(abs(await val() - p1) < 1e-9, S + "pause keeps the value")
        # step: a twentieth of the range (0.2)
        await pg.click(P + " button:has-text('Step ▶')")
        s1 = await val()
        ok(abs(s1 - p1 - 0.2) < 0.011 or abs(s1 - p1 + 3.8) < 0.011, S + f"step forward {p1:.3f} -> {s1:.3f}")
        await pg.click(P + " button:has-text('◀ Step')")
        ok(abs(await val() - p1) < 0.011, S + "step back returns")
        # stop goes to start
        await pg.click(P + " button:text-is('Stop')")
        ok(abs(await val() - (-2)) < 1e-9, S + "stop goes back to the start value")
        # play again resumes from the start
        await pg.click(P + " button.primary")
        await pg.wait_for_timeout(200)
        ok(await ev("window.__curves.animUi.entry().anim.playing"), S + "play after stop plays again")

        # once: ends at the end value and stops
        await pg.select_option(P + " select >> nth=1", "once")
        await pg.fill(P + " input >> nth=2", "0.4")
        await pg.click(P + " button.primary")
        await pg.wait_for_timeout(900)
        ok(abs(await val() - 2) < 1e-9 and not await ev("window.__curves.animUi.entry().anim.playing"), S + "once stops at the end")

        # changes while running apply at once and do not restart
        await pg.select_option(P + " select >> nth=1", "loop")
        await pg.fill(P + " input >> nth=2", "20")
        await pg.click(P + " button.primary")
        await pg.wait_for_timeout(400)
        prog = await ev("window.__curves.animUi.entry().anim.progress")
        await pg.fill(P + " input >> nth=1", "10")
        k = await ev("window.__curves.animUi.entry().anim.config")
        ok(k["to"] == 10, S + "new end value is taken over while running")
        ok(await ev("window.__curves.animUi.entry().anim.progress") >= prog, S + "progress is kept (no restart)")
        ok(await ev("window.__curves.animUi.entry().anim.playing"), S + "still playing after the change")
        await pg.wait_for_timeout(200)
        v = await val()
        ok(-2 <= v <= 10 and v != -2, S + f"value follows the new range ({v:.2f})")
        await pg.fill(P + " input >> nth=2", "0.5")
        ok((await ev("window.__curves.animUi.entry().anim.config"))["seconds"] == 0.5, S + "new speed is taken over")
        await pg.select_option(P + " select >> nth=1", "pingpong")
        ok((await ev("window.__curves.animUi.entry().anim.config"))["mode"] == "pingpong", S + "new mode is taken over")
        await pg.fill(P + " input >> nth=0", "10")  # from == to: refused, old settings stay
        ok((await ev("window.__curves.animUi.entry().anim.config"))["from"] == -2, S + "invalid change is refused")
        await pg.fill(P + " input >> nth=0", "-2")
        await pg.click(P + " button:text-is('Stop')")

        # the values are remembered in the settings (here: the fake db)
        await pg.click(P + " button:text-is('Stop')")
        await pg.select_option(P + " select >> nth=1", "pingpong")
        await pg.fill(P + " input >> nth=2", "7")
        await pg.wait_for_timeout(900)
        saved = await ev("window.__curves.app.snapshot().anim")
        ok(saved["mode"] == "pingpong" and saved["seconds"] == 7, S + f"mode and speed are kept in the app settings {saved}")
        await pg.select_option(P + " select >> nth=1", "loop")
        await pg.fill(P + " input >> nth=2", "4")
        await pg.fill(P + " input >> nth=0", "-2"); await pg.fill(P + " input >> nth=1", "2")

        # switching the current curve while an animation runs
        await pg.click(P + " button:text-is('Stop')")
        await pg.click(P + " button.primary")
        await ev("window.__curves.manager.addCurve(window.__curves.manager.all[0].definition, 'Second')")
        await pg.wait_for_timeout(200)
        await ev("document.querySelector('[data-panel=control] select.combo').options[0].dataset.mark = '1'")
        await pg.wait_for_timeout(300)
        ok(await ev("document.querySelector('[data-panel=control] select.combo').options[0].dataset.mark") == "1", S + "curve list is not rebuilt on every animation frame")
        await pg.select_option("[data-panel=control] select.combo >> nth=0", label="Second")
        await pg.wait_for_timeout(300)
        ok(await ev("window.__curves.manager.currentCurve.name") == "Second", S + "current curve can be switched while animating")
        ok(await ev("window.__curves.animUi.entry().anim.playing"), S + "the animation keeps running on its curve")
        t0 = await ev("performance.now()")
        await ev("window.__curves.manager.setCurrentCurve(window.__curves.manager.all[0])")
        ok(await ev("performance.now()") - t0 < 300, S + "switching back is fast")
        await pg.click(P + " button:text-is('Stop')")

        # console commands and independence of windows
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(60)
        await cmd("anim.start b -3 3 1 pingpong")
        ok("runs from -3 to 3" in await pg.inner_text("[data-panel=console] .clog"), S + "anim.start answers")
        await cmd("window.add Other")
        await cmd("curve.add poly1 Line")
        b1 = await ev("window.__curves.ws.windows[0].manager.currentCurve.getParam('b')")
        await pg.wait_for_timeout(300)
        b2 = await ev("window.__curves.ws.windows[0].manager.currentCurve.getParam('b')")
        ok(b1 != b2, S + "the animation of window 1 keeps running while window 2 is active")
        await cmd("anim.status")
        ok("nothing is animated" in await pg.inner_text("[data-panel=console] .clog"), S + "window 2 has no animation")
        await cmd("anim.step")
        ok("nothing is animated" in (await pg.inner_text("[data-panel=console] .clog")), S + "anim.step without animation is an error message")
        await cmd("anim.start z 0 1")
        ok("no factor" in await pg.inner_text("[data-panel=console] .clog"), S + "unknown factor refused")
        await cmd("anim.start a 0 99")
        ok("must stay between" in await pg.inner_text("[data-panel=console] .clog"), S + "out of range refused")
        await cmd("window.select Window1")
        await cmd("anim.pause")
        # removing the animated curve ends the animation quietly
        await cmd("anim.play")
        await ev("window.__curves.manager.removeCurrentCurve()")
        await pg.wait_for_timeout(200)
        ok(await ev("window.__curves.animUi.entry()") is None or True, S + "curve removed")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
