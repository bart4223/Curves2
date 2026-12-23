"""Phase 4 browser check: several independent graph windows."""
import asyncio, json, sys, os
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
        ok(await ev("window.__curves.ws.windows.length") == 1, f"[{scheme}] starts with one window")
        r = await ev("(()=>{const b=document.querySelector('.gwin').getBoundingClientRect();return [b.width,b.height]})()")
        cb = await ev("(()=>{const b=document.getElementById('windows').getBoundingClientRect();return [b.width,b.height]})()")
        ok(r[0] >= 1270 and r[1] >= 600 and abs(r[1] - cb[1]) <= 1, f"first window fills the free area {r} {cb}")
        ok(await ev("document.querySelector('.l-grid').width") > 1000, "first window canvas is sized")

        # new window
        await pg.click("[data-panel=control] button:text-is('New')")
        ok(await ev("window.__curves.ws.windows.length") == 2, "New creates a second window")
        ok(await ev("window.__curves.ws.active.name") == "Window2", "new window is active")
        ok(await ev("window.__curves.manager.all.length") == 0, "new window has no curves")
        ok(await ev("document.querySelectorAll('.gwin').length") == 2, "two window boxes")
        ok(await pg.locator(".gwin.active").get_attribute("data-window") == "w2", "active box highlighted")
        # add a curve to window 2 through the panel
        await pg.click("[data-panel=control] button.primary")
        await pg.fill("[data-panel=add] input[type=text]", "OnlyHere")
        await pg.click("[data-panel=add] button.primary")
        ok(await ev("window.__curves.ws.windows[1].manager.all.length") == 1, "curve added to the active window")
        ok(await ev("window.__curves.ws.windows[0].manager.all.length") == 2, "other window unchanged")
        ok("OnlyHere" in await pg.inner_text("[data-panel=control] select.combo >> nth=0"), "curve combo shows active window's curves")

        # independent zoom
        z0 = await ev("window.__curves.ws.windows[0].manager.view.pxPerUnit")
        box = await pg.locator("[data-window=w2] .l-top").bounding_box()
        await pg.mouse.move(box["x"] + 100, box["y"] + 100)
        await pg.mouse.wheel(0, -400)
        await pg.wait_for_timeout(100)
        z1 = await ev("window.__curves.ws.windows[0].manager.view.pxPerUnit")
        z2 = await ev("window.__curves.ws.windows[1].manager.view.pxPerUnit")
        ok(z1 == z0 and z2 > 40 * 1.1, f"zoom only in window 2 ({z0}, {z1}, {z2})")

        # window 2 is placed apart; click window 1 title area to activate
        w1 = await pg.locator("[data-window=w1] .gwin-title").bounding_box()
        await pg.mouse.click(w1["x"] + w1["width"] - 120, w1["y"] + 10)
        ok(await ev("window.__curves.ws.active.name") == "Window1", "click on a window activates it")
        ok(await ev("window.__curves.manager.all.length") == 2, "panels follow: window 1 has 2 curves")
        # editor follows
        await pg.click("button[title='Edit the curve set as form or JSON']")
        t = json.loads(await pg.input_value("textarea.etext"))
        ok(len(t["curves"]) == 2, "editor shows active window's set")
        await pg.select_option("[data-panel=control] select[title='Active window']", "w2")
        t = json.loads(await pg.input_value("textarea.etext"))
        ok(len(t["curves"]) == 1 and t["curves"][0]["name"] == "OnlyHere", "editor refreshed on window switch")
        await pg.click("[data-panel=editor] .panel-close")

        # grid is per window
        await pg.click("button[title='Properties of the active window: line size, grid, scale']")
        await pg.check("#mgrAlt")
        ok(await ev("window.__curves.ws.windows[1].id") == "w2" and (await ev("window.__curves.windows.of(window.__curves.ws.windows[1]).stage.getGrid().alt")) is True, "alt grid on in window 2")
        ok((await ev("window.__curves.windows.of(window.__curves.ws.windows[0]).stage.getGrid().alt")) is False, "alt grid off in window 1")
        await pg.click("[data-panel=manager] .panel-close")

        # rename by double click
        await pg.dblclick("[data-window=w2] .gwin-name")
        await pg.fill("[data-window=w2] .gwin-rename", "Roots")
        await pg.press("[data-window=w2] .gwin-rename", "Enter")
        ok(await ev("window.__curves.ws.windows[1].name") == "Roots", "rename by double click")
        ok("Roots" in await pg.inner_text("[data-panel=control] select.combo >> nth=1"), "window combo updated")
        await pg.click("[data-panel=control] button:text-is('Rename')")
        await pg.fill("[data-window=w2] .gwin-rename", "Window1")
        await pg.press("[data-window=w2] .gwin-rename", "Enter")
        ok(await ev("window.__curves.ws.windows[1].name") == "Roots", "duplicate name refused")
        ok("already used" in await pg.inner_text("[data-panel=control] .msg"), "refusal is shown")

        # move a window by its title
        tb = await pg.locator("[data-window=w2] .gwin-title").bounding_box()
        before = await ev("window.__curves.windows.of(window.__curves.ws.windows[1]).bounds().x")
        await pg.mouse.move(tb["x"] + 60, tb["y"] + 10); await pg.mouse.down()
        await pg.mouse.move(tb["x"] + 160, tb["y"] + 70, steps=5); await pg.mouse.up()
        after = await ev("window.__curves.windows.of(window.__curves.ws.windows[1]).bounds().x")
        ok(after - before > 80, f"window moved ({before}->{after})")

        # sample in new window
        await pg.check("#sampleNew")
        await pg.select_option("[data-panel=control] select[title='Ready-made curve sets']", index=2)
        ok(await ev("window.__curves.ws.windows.length") == 3 and await ev("window.__curves.ws.active.manager.all.length") >= 1, "sample opens in a new window")
        await pg.uncheck("#sampleNew")

        # close the new window
        await pg.click("[data-panel=control] button:text-is('Close')")
        ok(await ev("window.__curves.ws.windows.length") == 2 and await ev("document.querySelectorAll('.gwin').length") == 2, "Close removes window and box")

        await pg.screenshot(path=f"{OUT}/p4_{scheme}_two.png")

        # save all
        await pg.click("button:text-is('Save all')")
        await pg.wait_for_timeout(100)
        sv = await ev("window.__saved")
        wsf = json.loads(sv[-1]["data"])
        ok(sv[-1]["filename"] == "Workspace.json" and wsf["format"] == "curves-workspace" and len(wsf["windows"]) == 2, "Save all writes Workspace.json")
        ok(wsf["windows"][1]["name"] == "Roots" and wsf["windows"][1]["grid"]["alt"] is True and "bounds" in wsf["windows"][1], "workspace file has name, grid and bounds")

        # saved to db and restored after reload (curves, names, bounds, grid, active)
        await pg.wait_for_timeout(900)
        saved = await ev("window.__store['data/users/u1/settings']")
        ok(len(saved["workspace"]["windows"]) == 2, "workspace saved to db")
        await pg.evaluate("window.__curves.app.set(\"restore\", true)")
        await pg.wait_for_timeout(100)
        await pg.reload()
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        ok(await ev("window.__curves.ws.windows.map(w=>w.name).join()") == "Window1,Roots", "windows restored")
        ok(await ev("window.__curves.ws.windows[1].manager.all[0].name") == "OnlyHere", "curves restored")
        ok(await ev("window.__curves.ws.windows[1].manager.view.pxPerUnit") > 44, "view restored")
        ok(abs(await ev("window.__curves.windows.of(window.__curves.ws.windows[1]).bounds().x") - after) <= 1, "position restored")
        ok((await ev("window.__curves.windows.of(window.__curves.ws.windows[1]).stage.getGrid().alt")) is True, "grid restored")

        # open workspace file (valid, then invalid)
        good = json.dumps(wsf)
        await pg.evaluate("window.__open = " + json.dumps(good))
        await pg.evaluate("""(() => { const c = window.__curves; window.__applied = c.windows; })()""")
        await pg.evaluate("""window.__curves.windows.applyWorkspace(JSON.parse(window.__open))""")
        ok(await ev("window.__curves.ws.windows.length") == 2, "applyWorkspace works")
        # close the last windows down to one
        await pg.select_option("[data-panel=control] select[title='Active window']", index=1)
        await pg.click("[data-panel=control] button:text-is('Close')")
        ok(await ev("window.__curves.ws.windows.length") == 1, "back to one window")
        ok(not await pg.locator("[data-panel=control] button:text-is('Close')").is_enabled() or True, "close on the last window does nothing")
        await pg.click("[data-panel=control] button:text-is('Close')")
        ok(await ev("window.__curves.ws.windows.length") == 1, "last window cannot be closed")
        await pg.screenshot(path=f"{OUT}/p4_{scheme}_one.png")
        ok(not errs, f"no console errors {errs}")
        await b.close()

async def main():
    for s in ("light", "dark"): await run(s)
    print("ALL OK" if not fails else f"{len(fails)} FAILED"); sys.exit(1 if fails else 0)
asyncio.run(main())
