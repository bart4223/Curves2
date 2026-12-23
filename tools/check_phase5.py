"""Phase 5 browser check: console, commands, completion, scripts, restore, modern look, reset all, log, Mac menu."""
import asyncio, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
OUT = "/tmp/shots"; os.makedirs(OUT, exist_ok=True)
FAKE = open(os.path.join(os.path.dirname(__file__), "check_phase3.py")).read().split('FAKE = """')[1].split('"""')[0]
FAKE = FAKE.replace("JSON.parse(sessionStorage.getItem('fakedb') || '{}')", "JSON.parse(window.name || '{}')")
FAKE = FAKE.replace("    return null; } };", """    if (n === 'desktop') { return { Menu: { setApplicationMenu: async (t) => { window.__menus.push(t); } },
      app: { dock: { setIcon: async (u) => { window.__icon = u; } } } }; }
    return null; } }; window.__menus = [];""")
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
        ok(await ev("window.__curves.manager.all.length") == 2, S + "fresh start: Parabola and Line")

        # control panel docked along the top, windows below it
        cb = await pg.locator("[data-panel=control]").bounding_box()
        ok(cb["x"] == 0 and cb["y"] == 0 and cb["width"] >= 1279, S + f"control docked full width at the top {cb}")
        wt = await ev("document.getElementById('windows').getBoundingClientRect().top")
        ok(abs(wt - cb["height"]) <= 1, S + f"graph windows start below the control panel ({wt})")

        # arrange: tiles the windows over the free area without overlap
        await ev("window.__curves.windows.newWindow('A'); window.__curves.windows.newWindow('B'); window.__curves.windows.newWindow('C')")
        await pg.click("[data-panel=control] button:text-is('Arrange')")
        bs = await ev("window.__curves.ws.windows.map(w=>window.__curves.windows.of(w).bounds())")
        area = await ev("(()=>{const b=document.getElementById('windows');return [b.clientWidth,b.clientHeight]})()")
        inside = all(b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["w"] <= area[0] and b["y"] + b["h"] <= area[1] for b in bs)
        def overlap(a, b): return a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"] and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"]
        free = not any(overlap(bs[i], bs[j]) for i in range(len(bs)) for j in range(i + 1, len(bs)))
        ok(len(bs) == 4 and inside and free, S + f"Arrange tiles 4 windows inside the area, no overlap")
        await pg.screenshot(path=f"{OUT}/p5_arrange_{scheme}.png")
        await ev("(async()=>{const c=window.__curves; while (c.ws.windows.length>1) c.windows.close(c.ws.windows[c.ws.windows.length-1]);})()")
        await pg.wait_for_timeout(100)
        await run_cmd_early("window.arrange") if False else None

        # console panel
        await pg.click("[data-panel=control] button:text-is('Console')")
        ok(await pg.is_visible("[data-panel=console]"), S + "console opens")
        box = await pg.locator("[data-panel=console]").bounding_box()
        ok(box["x"] == 0 and box["width"] >= 1279 and abs(box["y"] + box["height"] - 800) <= 1, S + f"console docked full width at the bottom {box}")
        wb = await ev("document.getElementById('windows').getBoundingClientRect().bottom")
        ok(abs(wb - (800 - box["height"])) <= 1, S + f"graph windows end above the console ({wb})")
        inp = "[data-panel=console] input.cin"
        async def run_cmd(t):
            await pg.fill(inp, t)
            await pg.press(inp, "Enter")
            await pg.wait_for_timeout(60)
        async def log():
            return await pg.inner_text("[data-panel=console] .clog")
        await run_cmd("curve.add poly2 Hill")
        ok(await ev("window.__curves.manager.all.length") == 3, S + "curve.add works")
        await run_cmd("curve.color Hill red")
        ok(await ev("window.__curves.manager.currentCurve.color") == "red", S + "curve.color works")
        await run_cmd("window.add Second")
        ok(await ev("window.__curves.ws.active.name") == "Second", S + "window.add selects the new window")
        await run_cmd("curve.add poly1 Only")
        ok(await ev("window.__curves.ws.windows[1].manager.all.length") == 1 and await ev("window.__curves.ws.windows[0].manager.all.length") == 3, S + "commands act on the active window")
        await run_cmd("grid.alt on")
        ok(await ev("window.__curves.stage.getGrid().alt") is True, S + "grid.alt on")
        await run_cmd("nonsense.thing")
        ok("unknown" in (await log()).lower(), S + "unknown command gives an error in the log")
        await run_cmd("help curve.add")
        ok("curve.add" in await log(), S + "help <command>")

        # completion and ghost
        await pg.fill(inp, "curve.ad")
        ghost = await pg.inner_text("[data-panel=console] .sug")
        ok(ghost.startswith("d"), S + f"grey suggestion {ghost!r}")
        await pg.press(inp, "Tab")
        ok((await pg.input_value(inp)).startswith("curve.add"), S + "Tab completes")
        await pg.fill(inp, "")
        await pg.press(inp, "ArrowUp")
        ok(await pg.input_value(inp) == "help curve.add", S + "history with arrow up")
        await pg.fill(inp, "")

        # script: stops at first error with line number
        await ev("window.__curves.cons.exec('window.select Window1\\n// a comment\\ncurve.add poly1 S1\\ncurve.select Nope\\ncurve.add poly1 S2')")
        await pg.wait_for_timeout(100)
        t = await log()
        names = await ev("window.__curves.manager.all.map(c=>c.name)")
        ok("line 4" in t, S + "script error names line 4")
        ok("S1" in names and "S2" not in names, S + f"script stops at first error ({names})")
        await ev("window.__curves.cons.exec('window.select Window1\\ncurve.add poly1 Q1\\ncurve.nope\\n')")
        await pg.wait_for_timeout(100)
        ok("Q1" not in await ev("window.__curves.manager.all.map(c=>c.name)"), S + "pre-check: nothing runs when a line is invalid")

        # log save
        await run_cmd("log.save")
        sv = await ev("window.__saved")
        ok(sv and sv[-1]["filename"].endswith(".txt") and "curve.add" in str(sv[-1]["data"]), S + "log saved as .txt")
        await run_cmd("log.clear")
        ok((await log()).strip() == "" or "log.clear" not in (await log()), S + "log.clear empties the log")
        await pg.screenshot(path=f"{OUT}/p5_console_{scheme}.png")

        # dark mode command: forces the scheme whatever the system says
        await run_cmd("app.dark dark")
        ok(await ev("document.documentElement.classList.contains('dark')") and await ev("getComputedStyle(document.body).getPropertyValue('--stage').trim()") == "#1b1b1b", S + "app.dark dark")
        ok(await ev("window.__curves.stage.getGrid() && document.querySelector('.panel').style.display !== undefined"), S + "still alive")
        await pg.screenshot(path=f"{OUT}/p5_forcedark_{scheme}.png")
        await run_cmd("app.dark light")
        ok(await ev("getComputedStyle(document.body).getPropertyValue('--stage').trim()") == "#ffffff", S + "app.dark light")
        await run_cmd("app.dark toggle")
        ok(await ev("document.documentElement.classList.contains('dark')"), S + "app.dark toggle")
        await run_cmd("app.dark auto")
        ok(not await ev("document.documentElement.classList.contains('dark') || document.documentElement.classList.contains('light')"), S + "app.dark auto follows the system")
        await pg.select_option("[data-panel=manager] select >> nth=2", "dark") if False else None

        # modern look
        await pg.click("[data-panel=control] button:text-is('Props')")
        await pg.check("#appModern")
        ok(await ev("document.body.classList.contains('modern')"), S + "modern look on")
        bg1 = await ev("getComputedStyle(document.querySelector('[data-panel=manager]')).borderRadius")
        ok(bg1 == "14px", S + f"modern radius {bg1}")
        await pg.screenshot(path=f"{OUT}/p5_modern_{scheme}.png")
        await run_cmd("app.modern off")
        ok(not await ev("document.body.classList.contains('modern')") and not await pg.is_checked("#appModern"), S + "app.modern off updates checkbox")
        await run_cmd("app.modern on")

        # restore: off = fresh start, on = last session
        await ev("window.__curves.windows.toData()")
        await pg.wait_for_timeout(300)
        await ev("window.__curves.store.flush()")
        await pg.wait_for_timeout(1200)
        await ev("window.name = JSON.stringify(window.__store)")  # the fake db travels with the tab
        await pg.reload()
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        ok(await ev("window.__curves.ws.windows.length") == 1 and await ev("window.__curves.manager.all.length") == 2, S + "restore off: fresh start")
        ok(await ev("document.body.classList.contains('modern')"), S + "modern look remembered")
        if not await pg.is_visible("[data-panel=console]"):
            await pg.click("[data-panel=control] button:text-is('Console')")
        await run_cmd("window.add Keep")
        await run_cmd("app.restore on")
        await pg.wait_for_timeout(300)
        await ev("window.__curves.store.flush()")
        await pg.wait_for_timeout(1200)
        await ev("window.name = JSON.stringify(window.__store)")  # the fake db travels with the tab
        await pg.reload()
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        ok(await ev("window.__curves.ws.windows.length") == 2, S + "restore on: windows come back")

        # reset all
        await pg.click("[data-panel=control] button:text-is('Console')") if not await pg.is_visible("[data-panel=console]") else None
        await pg.click("[data-panel=control] button:text-is('Props')") if not await pg.is_visible("[data-panel=manager]") else None
        await pg.click("[data-panel=manager] button:text-is('Reset all')")
        await pg.wait_for_timeout(100)
        ok(await ev("window.__curves.ws.windows.length") == 1 and await ev("window.__curves.manager.all.length") == 2, S + "Reset all")

        # Mac menu
        menus = await ev("window.__menus")
        ok(len(menus) >= 1, S + "menu set")
        m = menus[-1]
        labels = [i.get("label") or i.get("role") for i in m]
        ok(labels == ["File", "editMenu", "View", "Window"], S + f"menu groups {labels}")
        flat = [x for i in m for x in (i.get("submenu") or [])]
        accs = [x["accelerator"] for x in flat if "accelerator" in x]
        ok(all(a.startswith("CmdOrCtrl+") and a[-1] in "123456789" for a in accs) and len(accs) >= 7, S + f"only Cmd+1-9 {accs}")
        ok(not any("Q" in a for a in accs) and not any(i.get("role") in ("quit", "appMenu") for i in m), S + "no quit")
        ok(str(await ev("window.__icon")).startswith("data:image/png"), S + "dock icon set")
        # a menu item runs its command
        item = next(x for x in flat if x.get("label") == "New Window")
        n0 = await ev("window.__curves.ws.windows.length")
        # click handler is a function in the page: not serialised, so test through the exposed menu
        ok(await ev("typeof window.__menus[0][0].submenu[0].click") == "function", S + "menu items have handlers")
        await ev("window.__menus[window.__menus.length-1][3].submenu.find(x=>x.label==='New Window').click()")
        await pg.wait_for_timeout(100)
        ok(await ev("window.__curves.ws.windows.length") == n0 + 1, S + "menu item New Window runs window.add")
        ok(await ev("window.__menus[window.__menus.length-1][2].submenu.find(x=>x.label==='Modern Look').checked") is True, S + "menu checkbox follows setting")

        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
