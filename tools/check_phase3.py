"""Phase 3 browser check: panels, add/preview, props, editor, samples, files, saved layout."""
import asyncio, json, sys, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
OUT = "/tmp/shots"; os.makedirs(OUT, exist_ok=True)
FAKE = """
(() => {
  const store = window.__store = JSON.parse(sessionStorage.getItem('fakedb') || '{}');
  window.__saved = [];
  window.claude = { use: async (n) => {
    if (n === 'user') return { id: async () => 'u1' };
    if (n === 'downloads') return { save: async (a) => { window.__saved.push(a); } };
    if (n === 'db') return { doc: (p) => ({
      get: async () => ({ exists: p in store, data: () => store[p] }),
      set: async (d) => { store[p] = JSON.parse(JSON.stringify(d)); sessionStorage.setItem('fakedb', JSON.stringify(store)); } }) };
    return null; } };
})();
"""
fails = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: fails.append(m)

async def run(scheme):
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, color_scheme=scheme)
        await ctx.add_init_script(FAKE)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        await pg.goto(URL)
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        n = lambda: pg.evaluate("window.__curves.manager.all.length")
        ok(await n() == 2, f"[{scheme}] start with 2 default curves")
        ok(await pg.is_visible("[data-panel=control]"), "control panel visible")
        # Add panel with preview
        await pg.click("text=Add >> nth=0")
        ok(await pg.is_visible("[data-panel=add]"), "add panel opens")
        await pg.fill("[data-panel=add] input[type=text]", "Mine")
        await pg.select_option("[data-panel=add] select", "poly3")
        sliders = pg.locator("[data-panel=add] input[type=range]")
        ok(await sliders.count() == 4, "cubic has 4 factor sliders")
        await sliders.nth(1).fill("2")
        txt = await pg.inner_text("[data-panel=add] .formula")
        ok("2.00" in txt, f"live formula shows factor ({txt})")
        await pg.screenshot(path=f"{OUT}/p3_{scheme}_add.png")
        await pg.click("[data-panel=add] button.primary")
        ok(await n() == 3 and not await pg.is_visible("[data-panel=add]"), "Add adds curve and closes panel")
        ok(await pg.evaluate("window.__curves.manager.currentCurve.name") == "Mine", "new curve named and current")
        # Curve props
        await pg.click("button[title='Properties of the current curve']")
        ok(await pg.is_visible("[data-panel=curve]"), "curve panel opens")
        await pg.locator("[data-panel=curve] input[type=range]").first.fill("-3")
        v = await pg.evaluate("window.__curves.manager.currentCurve.getParam('a')")
        ok(abs(v + 3) < 1e-9, "slider changes factor live")
        await pg.click("[data-panel=curve] .swatch >> nth=2")
        ok(await pg.evaluate("window.__curves.manager.currentCurve.color") == "green", "swatch sets colour")
        await pg.fill("[data-panel=curve] input.hex", "#112233"); await pg.press("[data-panel=curve] input.hex", "Enter")
        ok(await pg.evaluate("window.__curves.manager.currentCurve.color") == "#112233", "hex colour")
        a = pg.locator("[data-panel=curve] .field:has(label:text('x areas')) input")
        await a.fill("-5..-1; 1..5"); await a.press("Enter"); await a.blur()
        ok(await pg.evaluate("window.__curves.manager.currentCurve.areas.length") == 2, "areas text applied")
        # Manager props
        await pg.click("button[title='Properties of the active window: line size, grid, scale']")
        await pg.check("#mgrAlt")
        ok((await pg.evaluate("window.__curves.stage.getGrid().alt")) is True, "alternate grid on")
        await pg.select_option("[data-panel=manager] select[title^=Scale]", "10")
        ok(abs(await pg.evaluate("window.__curves.manager.view.pxPerUnit") - 0.1) < 1e-9, "scale preset 10")
        await pg.click("text=Reset view")
        # Samples
        await pg.select_option("[data-panel=control] select[title='Ready-made curve sets']", index=2)
        ok(await n() >= 1, "sample applied")
        # Editor
        await pg.click("button[title='Edit the curve set as form or JSON']")
        ok(await pg.is_visible("[data-panel=editor]"), "editor opens")
        t = await pg.input_value("textarea.etext")
        ok(json.loads(t)["format"] == "curves", "editor shows JSON of app")
        await pg.fill("textarea.etext", t.replace('"lineSize": 2', '"lineSize": "x"', 1))
        ok(await pg.is_disabled("button:text-is('Apply')"), "errors disable Apply")
        ok("error" in await pg.inner_text(".status"), "status shows error")
        await pg.fill("textarea.etext", t)
        ok(await pg.is_enabled("button:text-is('Apply')"), "valid text enables Apply")
        # form edit changes text
        nm = pg.locator(".eform .erow >> nth=1").locator("input[type=text]").first
        await nm.fill("Renamed"); await nm.press("Tab")
        ok("Renamed" in await pg.input_value("textarea.etext"), "form edit updates text")
        await pg.click("button:text-is('Apply')")
        ok(await pg.evaluate("window.__curves.manager.all.map(c=>c.name).includes('Renamed')"), "Apply uses edited set")
        await pg.click("button:text-is('Hide text')")
        ok(not await pg.is_visible("textarea.etext"), "text hidden")
        await pg.click("button:text-is('Show text')")
        # hint on focus
        await pg.locator(".eform .erow input.areas").first.focus()
        ok("min..max" in await pg.inner_text(".hint"), "hint shown for focused field")
        # sample click updates open editor
        await pg.select_option("[data-panel=control] select[title='Ready-made curve sets']", index=1)
        ok("Renamed" not in await pg.input_value("textarea.etext"), "sample updates open editor")
        # Save
        await pg.click("[data-panel=control] button:text-is('Save')")
        await pg.wait_for_timeout(100)
        sv = await pg.evaluate("window.__saved")
        ok(len(sv) == 1 and sv[0]["filename"] == "Window1.json" and json.loads(sv[0]["data"])["format"] == "curves", "Save sends Window1.json")
        # drag panel + persist
        box = await pg.locator("[data-panel=editor] .panel-title").bounding_box()
        before = await pg.evaluate("window.__curves.host.get('editor').x")
        await pg.mouse.move(box["x"] + 40, box["y"] + 10); await pg.mouse.down()
        await pg.mouse.move(box["x"] + 140, box["y"] + 90, steps=5); await pg.mouse.up()
        after = await pg.evaluate("window.__curves.host.get('editor').x")
        ok(after - before > 80, f"panel dragged ({before}->{after})")
        await pg.wait_for_timeout(900)
        saved = await pg.evaluate("window.__store['data/users/u1/settings']")
        ok(saved and abs(saved["layout"]["editor"]["x"] - after) <= 1 and saved["layout"]["editor"]["open"], "layout saved to db")
        ok(saved["workspace"]["windows"][0]["grid"]["alt"] is True, "grid option saved")
        await pg.screenshot(path=f"{OUT}/p3_{scheme}_all.png")
        # reload restores
        await pg.evaluate("window.__curves.app.set(\"restore\", true)")
        await pg.wait_for_timeout(100)
        await pg.reload()
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        ok(abs(await pg.evaluate("window.__curves.host.get('editor').x") - after) <= 1, "layout restored after reload")
        ok(await pg.is_visible("[data-panel=editor]"), "open state restored")
        ok(await pg.evaluate("window.__curves.stage.getGrid().alt") is True, "grid option restored")
        # open invalid file shows editor with issues
        await pg.evaluate("window.__curves.editor.loadText('{\"format\":\"nope\"}')")
        ok("error" in await pg.inner_text(".status"), "loadText invalid shows issues")
        # window resize clamps panels
        await pg.set_viewport_size({"width": 700, "height": 500})
        await pg.wait_for_timeout(200)
        r = await pg.locator("[data-panel=editor]").bounding_box()
        ok(r["x"] < 700 - 60, "panel pulled back after shrink")
        ok(not errs, f"no console errors {errs}")
        await b.close()

async def nofake():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": 1000, "height": 700})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto(URL)
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        ok(await pg.is_visible("button:text-is('Save')"), "no claude runtime: Save still offered (browser download)")
        ok(not errs, f"no runtime errors without claude {errs}")
        await b.close()

async def main():
    for s in ("light", "dark"): await run(s)
    await nofake()
    print("ALL OK" if not fails else f"{len(fails)} FAILED"); sys.exit(1 if fails else 0)
asyncio.run(main())
