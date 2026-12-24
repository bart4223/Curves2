"""Browser check: a drag of a window or panel never stays stuck to the cursor."""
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
        await pg.goto(URL)
        await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        S = f"[{scheme}] "
        ev = pg.evaluate
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        await pg.fill(inp, "window.add Other"); await pg.press(inp, "Enter")
        await pg.fill(inp, "window.add Third"); await pg.press(inp, "Enter")
        await pg.wait_for_timeout(200)
        titles = await ev("[...document.querySelectorAll('.gwin .title, .gwin .gtitle, .gwin header')].length")
        sel = await ev("""() => { const w=document.querySelector('#windows').children[0]; return [...w.children].map(c=>c.className).join('|'); }""")
        # find the title element of the first window through the app
        tsel = await ev("""() => { const t = window.__curves.windows.of(window.__curves.ws.windows[0]).titleEl; t.id='t0'; return '#t0'; }""")
        box = await pg.locator(tsel).bounding_box()
        x, y = box["x"] + 20, box["y"] + box["height"] / 2
        bounds = lambda: ev("window.__curves.windows.of(window.__curves.ws.windows[0]).bounds()")
        b0 = await bounds()
        await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 60, y + 40)
        b1 = await bounds()
        ok(b1["x"] > b0["x"], S + "window follows the mouse while dragging")
        # Arrange in the middle of the drag (like the shortcut)
        await ev("window.__curves.windows.arrange()")
        ba = await bounds()
        await pg.mouse.move(x + 200, y + 100)
        bb = await bounds()
        ok(bb["x"] == ba["x"] and bb["y"] == ba["y"], S + "after Arrange the drag is over, the window does not follow the cursor")
        await pg.mouse.up()
        ok(not await ev("document.querySelector('.dragging')"), S + "no element is left in dragging state")

        # button lost (no pointerup arrives): the next move without a button ends the drag
        box = await pg.locator(tsel).bounding_box()
        x, y = box["x"] + 20, box["y"] + box["height"] / 2
        await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 30, y + 10)
        await ev("""() => { const t=document.querySelector('#t0'); t.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,buttons:0,clientX:500,clientY:500,bubbles:true})); }""")
        ok(not await ev("document.querySelector('.dragging')"), S + "a move without a pressed button ends the drag")
        await pg.mouse.up()

        # panels: same
        await pg.fill(inp, "panel.show help"); await pg.press(inp, "Enter")
        await pg.wait_for_timeout(200)
        pb = await pg.locator("[data-panel=help] .panel-title").first.bounding_box()
        px, py = pb["x"] + 30, pb["y"] + pb["height"] / 2
        await pg.mouse.move(px, py); await pg.mouse.down(); await pg.mouse.move(px + 50, py + 30)
        moved = await pg.locator("[data-panel=help]").bounding_box()
        await pg.mouse.up()
        await pg.mouse.move(px + 300, py + 200)
        after = await pg.locator("[data-panel=help]").bounding_box()
        ok(abs(after["x"] - moved["x"]) < 1 and abs(after["y"] - moved["y"]) < 1, S + "panel is released with the mouse button")
        ok(errs == [], S + f"no errors {errs}")
        await b.close()

async def main():
    await run("light"); await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
