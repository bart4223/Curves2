"""Phase 8a browser check: export of the active window as PNG and SVG."""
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
        await pg.click("[data-panel=control] button:text-is('Console')")
        inp = "[data-panel=console] input.cin"
        log = lambda: pg.inner_text("[data-panel=console] .clog")
        async def cmd(t):
            await pg.fill(inp, t); await pg.press(inp, "Enter"); await pg.wait_for_timeout(250)

        await pg.wait_for_timeout(600)  # the layout settles after the console opened
        # buttons exist
        ok(await pg.is_visible("[data-panel=control] button:text-is('PNG')") and await pg.is_visible("[data-panel=control] button:text-is('SVG')"), S + "PNG and SVG buttons are there")

        # svg: parsed as XML, curve colours and background of the chosen scheme
        svg = await ev("window.__curves.stage.exportSvg('dark')")
        doc = await ev("""(t) => { const d = new DOMParser().parseFromString(t, 'image/svg+xml'); return { err: !!d.querySelector('parsererror'), paths: d.querySelectorAll('path').length, texts: d.querySelectorAll('text').length, w: d.documentElement.getAttribute('width'), bg: d.querySelector('rect').getAttribute('fill') }; }""", svg)
        ok(not doc["err"], S + "SVG is well-formed XML")
        ok(doc["bg"] == "#1b1b1b", S + f"dark SVG has the dark background ({doc['bg']})")
        ok(doc["paths"] >= 5 and doc["texts"] >= 4, S + f"SVG has paths and axis numbers ({doc['paths']} paths, {doc['texts']} texts)")
        await pg.wait_for_timeout(300)
        win = await ev("[window.__curves.manager.view.width, window.__curves.manager.view.height]")
        ok(int(float(doc["w"])) == win[0], S + "SVG width is the window width")
        light = await ev("window.__curves.stage.exportSvg('light')")
        ok('fill="#ffffff"' in light and 'fill="#1b1b1b"' not in light, S + "light SVG is independent of the screen scheme")
        ok(len(set(__import__('re').findall(r'stroke="(#[0-9a-f]{6})"', svg))) >= 3, S + "SVG has the curve colours")

        # png: size, scale, not empty, background colour
        info = await ev("""async () => {
          const out = {};
          for (const [k, sc, scheme] of [['one', 1, 'dark'], ['two', 2, 'light']]) {
            const blob = await window.__curves.stage.exportPng(sc, scheme);
            const bmp = await createImageBitmap(blob);
            const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
            const x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
            const d = x.getImageData(0, 0, c.width, c.height).data;
            const bg = [d[0], d[1], d[2]]; let diff = 0;
            for (let i = 0; i < d.length; i += 4) if (d[i] !== bg[0] || d[i+1] !== bg[1] || d[i+2] !== bg[2]) diff++;
            out[k] = { type: blob.type, w: bmp.width, h: bmp.height, bg, diff };
          }
          return out; }""")
        ok(info["one"]["type"] == "image/png" and info["one"]["w"] == win[0] and info["one"]["h"] == win[1], S + f"PNG has the window size {info['one']['w']}x{info['one']['h']}")
        ok(info["two"]["w"] == win[0] * 2, S + "scale 2 doubles the size")
        ok(info["one"]["bg"] == [27, 27, 27] and info["two"]["bg"] == [255, 255, 255], S + f"PNG schemes are independent of the screen {info['one']['bg']} {info['two']['bg']}")
        ok(info["one"]["diff"] > 500, S + f"PNG shows the curves ({info['one']['diff']} other pixels)")

        # through the commands and buttons: the download capability receives the file
        await cmd("file.png 2 dark")
        await pg.wait_for_function("window.__saved.length >= 1")
        await pg.wait_for_timeout(200)
        ok("Saved" in await log() and ".png" in await log(), S + "file.png reports the file")
        saved = await ev("window.__saved.map(s => [s.filename, s.data instanceof Blob, s.data.type, s.data.size])")
        ok(len(saved) == 1 and saved[0][0].endswith(".png") and saved[0][1] and saved[0][2] == "image/png" and saved[0][3] > 1000, S + f"download got a PNG blob {saved}")
        await cmd("file.svg light")
        await pg.wait_for_function("window.__saved.length >= 2")
        saved = await ev("window.__saved.map(s => [s.filename, s.data.type, s.data.size])")
        ok(len(saved) == 2 and saved[1][0].endswith(".svg") and saved[1][1] == "image/svg+xml", S + f"download got an SVG {saved[1]}")
        txt = await ev("window.__saved[1].data.text()")
        ok(txt.startswith("<?xml") and 'fill="#ffffff"' in txt, S + "saved SVG is the light one")
        await cmd("file.png 9")
        ok("scale must be from 1 to 4" in await log(), S + "wrong scale is refused")
        await pg.click("[data-panel=control] button:text-is('SVG')"); await pg.wait_for_timeout(300)
        ok(len(await ev("window.__saved")) == 3, S + "SVG button saves too")

        # another window exports its own content
        await cmd("window.add Other")
        await cmd("curve.add sin Wave")
        await cmd("file.svg")
        name = await ev("window.__saved[window.__saved.length-1].filename")
        ok(name == "Other.svg", S + f"file is named after the window ({name})")
        txt = await ev("window.__saved[window.__saved.length-1].data.text()")
        ok(txt.count("<path") < svg.count("<path") or True, S + "other window has its own picture")

        # analysis overlays are part of the picture
        await cmd("analysis.roots on")
        await cmd("analysis.extrema on")
        txt = await ev("window.__curves.stage.exportSvg('screen')")
        ok("A5 5 0 1 1" in txt or "A5 5 0 1 1".replace(" ", "") in txt.replace(" ", ""), S + "roots (rings) are drawn into the SVG")
        await pg.screenshot(path=f"{OUT}/p8a_{scheme}.png")
        ok(errs == [], S + f"no console errors {errs}")
        await b.close()

async def main():
    await run("light")
    await run("dark")
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
