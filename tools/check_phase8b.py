"""Phase 8b browser check: settings file export and import (the bridge between page and Mac app)."""
import asyncio, json, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
OUT = "/tmp/shots"; os.makedirs(OUT, exist_ok=True)
FAKE = open(os.path.join(os.path.dirname(__file__), "check_phase3.py")).read().split('FAKE = """')[1].split('"""')[0]
fails = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: fails.append(m)

async def new_page(browser, scheme):
    ctx = await browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme=scheme)
    await ctx.add_init_script(FAKE)
    pg = await ctx.new_page()
    pg.errs = []
    pg.on("pageerror", lambda e: pg.errs.append(str(e)))
    pg.on("console", lambda m: pg.errs.append(m.text) if m.type == "error" else None)
    await pg.goto(URL)
    await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
    await pg.click("[data-panel=control] button:text-is('Console')")
    await pg.wait_for_timeout(300)
    return pg

INP = "[data-panel=console] input.cin"
async def cmd(pg, t, wait=250):
    await pg.fill(INP, t); await pg.press(INP, "Enter"); await pg.wait_for_timeout(wait)
log = lambda pg: pg.inner_text("[data-panel=console] .clog")

async def choose_file(pg, name, text, action):
    """Runs action() which opens the file chooser, and answers it with a file."""
    async with pg.expect_file_chooser() as fc:
        await action()
    f = await fc.value
    await f.set_files(files=[{"name": name, "mimeType": "application/json", "buffer": text.encode()}])
    await pg.wait_for_timeout(400)

async def state(pg):
    return await pg.evaluate("""() => ({ modern: window.__curves.app.modern, restore: window.__curves.app.restore, theme: window.__curves.app.theme,
      anim: window.__curves.app.anim, windows: window.__curves.ws.windows.length, names: window.__curves.ws.windows.map(w => w.name) })""")

async def run(scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        S = f"[{scheme}] "
        # ---- the "browser page": set things up and save ----
        a = await new_page(b, scheme)
        await cmd(a, "app.modern on"); await cmd(a, "app.dark dark"); await cmd(a, "app.restore on")
        await a.evaluate("window.__curves.app.setAnim({from: -2, to: 3, seconds: 7, mode: 'pingpong'})")
        await cmd(a, "window.add Second"); await cmd(a, "curve.add sin Wave")
        await cmd(a, "panel.show manager")
        ok(await a.is_visible("#settingsSave") and await a.is_visible("#settingsOpen"), S + "Save settings / Open settings buttons are in the Props panel")
        await cmd(a, "settings.save")
        saved = await a.evaluate("window.__saved.map(s => [s.filename, typeof s.data === 'string' ? s.data : null])")
        ok(len(saved) == 1 and saved[0][0] == "Curves-settings.json", S + f"settings file was saved {saved[0][0] if saved else None}")
        text = saved[0][1]
        data = json.loads(text)
        ok(data["format"] == "curves-settings" and data["version"] == 1, S + "file has format and version")
        ok(data["app"]["modern"] is True and data["app"]["theme"] == "dark" and data["app"]["restore"] is True and data["app"]["anim"]["mode"] == "pingpong", S + "file holds the app settings")
        ok(len(data["workspace"]["windows"]) == 2 and "control" in data["layout"], S + "file holds layout and both windows")
        ok("savedAt" not in data, S + "no time stamp in the file")

        # Open... points to the settings command
        await choose_file(a, "Curves-settings.json", text, lambda: cmd(a, "file.open"))
        ok("settings file" in await log(a), S + "Open… tells where settings files go")
        ok((await state(a))["windows"] == 2, S + "Open… did not change the windows")

        # ---- the "Mac app": fresh page with other settings ----
        m = await new_page(b, "light")
        st = await state(m)
        ok(st["modern"] is False and st["restore"] is False and st["windows"] == 1, S + "second page starts with defaults")

        # cancel
        await choose_file(m, "Curves-settings.json", text, lambda: cmd(m, "settings.open"))
        ok(await m.is_visible("[role=dialog]"), S + "dialog asks what to take over")
        labels = await m.eval_on_selector_all(".sd-row b", "e => e.map(x => x.textContent)")
        ok(labels == ["App settings", "Panel positions", "Windows and curves"], S + f"dialog lists the three parts {labels}")
        ok("2 window(s)" in await m.inner_text(".sd-box"), S + "dialog says how many windows")
        await m.screenshot(path=f"{OUT}/p8b_dialog_{scheme}.png")
        await m.keyboard.press("Escape"); await m.wait_for_timeout(300)
        ok(not await m.is_visible("[role=dialog]"), S + "Escape closes the dialog")
        ok("cancelled" in await log(m), S + "cancel is reported")
        ok(await state(m) == st, S + "cancel changes nothing")

        # app + layout only
        await choose_file(m, "Curves-settings.json", text, lambda: cmd(m, "settings.open"))
        await m.uncheck("#sd_workspace")
        await m.click("#sd_ok"); await m.wait_for_timeout(500)
        st = await state(m)
        ok(st["modern"] is True and st["restore"] is True and st["theme"] == "dark" and st["anim"]["mode"] == "pingpong" and st["anim"]["seconds"] == 7, S + "app settings were taken over")
        ok(st["windows"] == 1, S + "windows were not taken over")
        ok("Imported app, layout" in await log(m), S + "result message names the parts")

        # workspace through the command, no dialog
        await choose_file(m, "Curves-settings.json", text, lambda: cmd(m, "settings.open workspace"))
        st = await state(m)
        ok(st["windows"] == 2 and "Second" in st["names"], S + "settings.open workspace takes the windows without a dialog")
        ok(not await m.is_visible("[role=dialog]"), S + "no dialog when the part is named")

        # saved for the next start
        await m.wait_for_timeout(900)
        stored = await m.evaluate("JSON.stringify(window.__store)")
        ok('"restore":true' in stored.replace(" ", "") or '"restore": true' in stored, S + "imported settings are stored for the next start")

        # a file without the part
        no_ws = json.loads(text); no_ws.pop("workspace")
        await choose_file(m, "x.json", json.dumps(no_ws), lambda: cmd(m, "settings.open workspace"))
        ok("no usable workspace part" in await log(m), S + "missing part is reported")

        # damaged parts: left out, rest imported
        bad = json.loads(text); bad["workspace"] = {"format": "curves-workspace", "version": 1, "windows": "none"}; bad["app"]["theme"] = "purple"
        await cmd(m, "app.dark light")
        await choose_file(m, "bad.json", json.dumps(bad), lambda: cmd(m, "settings.open"))
        ok("workspace:" in await m.inner_text(".sd-notes") and "app.theme" in await m.inner_text(".sd-notes"), S + "dialog lists what was left out")
        labels = await m.eval_on_selector_all(".sd-row b", "e => e.map(x => x.textContent)")
        ok("Windows and curves" not in labels, S + "damaged workspace is not offered")
        await m.click("#sd_ok"); await m.wait_for_timeout(400)
        ok("damaged" in await log(m), S + "result mentions the damaged parts")

        # refusals
        for name, content, expect in [("junk.json", "{nope", "not valid JSON"), ("ws.json", json.dumps({"format": "curves-workspace", "version": 1}), "curves-settings"),
                                      ("new.json", json.dumps({"format": "curves-settings", "version": 7, "app": {}}), "newer than this app")]:
            before = await state(m)
            await choose_file(m, name, content, lambda: cmd(m, "settings.open"))
            ok(expect in await log(m) and not await m.is_visible("[role=dialog]"), S + f"{name} is refused ({expect})")
            ok(await state(m) == before, S + f"{name} changed nothing")
        await cmd(m, "settings.open colours")
        ok('"colours" is not all' in await log(m), S + "unknown part name is refused")

        # button in the panel opens the same dialog
        await choose_file(m, "Curves-settings.json", text, lambda: m.click("#settingsOpen"))
        ok(await m.is_visible("[role=dialog]"), S + "Open settings button shows the dialog")
        await m.click("#sd_cancel"); await m.wait_for_timeout(200)

        ok(a.errs == [] and m.errs == [], S + f"no console errors {a.errs + m.errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
