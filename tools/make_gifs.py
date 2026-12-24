"""Phase 7: makes one short GIF per phase for the wiki (wiki/phaseN.gif, 640x480, 48 colours).

The page is shot at a 4:3 viewport (800x600) in dark mode with the Modern look. The clock is frozen
(Playwright clock): time only moves when a scene calls step(), so every run gives the same pictures.
The window.claude services are simulated (empty database), so no samples or settings of a real user show up.
Usage: npm run build && python3 tools/make_gifs.py [scene ...]
"""
import asyncio, io, os, sys
from PIL import Image
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "file://" + os.path.join(ROOT, "dist", "Curves.html")
OUT = os.path.join(ROOT, "wiki")
FAKE = open(os.path.join(ROOT, "tools", "check_phase3.py")).read().split('FAKE = """')[1].split('"""')[0]
W, H, COLORS = 640, 480, 48
FRAME_MS, HOLD_MS = 120, 900
CIN = "[data-panel=console] input.cin"
CTRL = "[data-panel=control]"

class Rec:
    """Collects frames of one scene."""
    def __init__(self, pg):
        self.pg, self.frames = pg, []
    async def step(self, ms=60):
        await self.pg.clock.run_for(ms)
        await asyncio.sleep(0.08)  # real time for things the fake clock does not drive (ResizeObserver, layout)
        await self.pg.clock.run_for(16)
    async def snap(self, hold=False):
        await self.step(60)
        await self.step(60)
        png = await self.pg.screenshot(type="png")
        im = Image.open(io.BytesIO(png)).convert("RGB").resize((W, H), Image.LANCZOS)
        self.frames.append((im, HOLD_MS if hold else FRAME_MS))
    async def cmd(self, text, hold=False):
        """Types a command into the console and runs it (one frame before, one after)."""
        await self.pg.fill(CIN, text)
        await self.snap()
        await self.pg.press(CIN, "Enter")
        await self.snap(hold)
    async def quiet(self, text):
        await self.pg.fill(CIN, text); await self.pg.press(CIN, "Enter"); await self.step(60)
    async def toggle_console(self):
        await self.pg.click(CTRL + " button:text-is('Console')"); await self.step(60)
    async def reveal(self):
        """Hides the console for a moment so the graph is seen large, then brings it back."""
        await self.toggle_console(); await self.snap(True); await self.toggle_console()
    async def click(self, sel, hold=False):
        await self.pg.click(sel); await self.snap(hold)

async def scene_phase1(r):  # core: curves, factors, ranges - driven through the console
    await r.quiet("log.clear")
    await r.snap(True)
    await r.cmd("curve.list")
    await r.cmd("curve.add poly2 Hill")
    for v in (-1, -0.5, 0.5, 1):
        await r.cmd(f"curve.param Hill a {v}")
    await r.cmd("curve.areas Hill -3..3")
    await r.reveal()

async def scene_phase2(r):  # graph window: zoom, centre, grid, scale, colours
    await r.snap(True)
    for t in ("view.zoom 2", "view.center 3 2", "grid.toggle", "grid.alt", "view.reset"):
        await r.cmd(t)
        if t in ("view.zoom 2", "grid.alt"): await r.reveal()
    await r.snap(True)

async def scene_phase3(r):  # panels: Add, curve properties, samples, editor
    await r.click(CTRL + " button:text-is('Add')")
    await r.snap(True)
    await r.quiet("panel.hide add")
    await r.quiet("sample.open roots")
    await r.snap()
    await r.click(CTRL + " button:text-is('…')", True)
    await r.click(CTRL + " button:text-is('Editor')", True)

async def scene_phase4(r):  # several windows
    await r.snap(True)
    await r.cmd("window.add Cubics")
    await r.cmd("sample.open cubics")
    await r.cmd("window.add Waves")
    await r.cmd("sample.open waves")
    await r.cmd("window.arrange", True)

async def scene_phase5(r):  # console, Tab completion, looks
    await r.snap(True)
    await r.pg.fill(CIN, "app.mo"); await r.pg.press(CIN, "Tab"); await r.snap(True)
    await r.pg.press(CIN, "Enter"); await r.snap(True)
    await r.cmd("app.modern on")
    await r.cmd("app.dark light", True)
    await r.cmd("app.dark dark")
    await r.cmd("help", True)

async def scene_phase6a(r):  # families and an own formula
    await r.quiet("curve.remove Parabola")
    await r.quiet("curve.remove Line")
    await r.cmd("curve.add sin Wave")
    await r.cmd("curve.add exp Growth")
    await r.cmd("curve.add formula:sin(x)*x/2 Mine")
    await r.reveal()
    await r.cmd("curve.formula Mine cos(x)^2*3")
    await r.reveal()

async def scene_phase6b(r):  # animation of a factor, frame by frame with the frozen clock
    await r.quiet("curve.select Parabola")
    await r.cmd("anim.start a -2 2 3")
    await r.toggle_console()
    for _ in range(20):
        await r.pg.clock.run_for(150)
        await r.snap()

async def scene_phase6c(r):  # analysis: roots, extrema, derivative, tangent at the mouse
    await r.quiet("curve.select Parabola")
    await r.quiet("curve.param Parabola c -4")
    await r.snap(True)
    for k in ("roots", "extrema", "derivative", "tangent"):
        await r.cmd(f"analysis.{k} on")
    await r.toggle_console()
    box = await r.pg.evaluate("(()=>{const c=[...document.querySelectorAll('canvas')].pop().getBoundingClientRect();return [c.x,c.y,c.width,c.height]})()")
    for fx in (0.35, 0.45, 0.55, 0.65, 0.75):
        await r.pg.mouse.move(box[0] + box[2] * fx, box[1] + box[3] * 0.5)
        await r.snap()
    await r.toggle_console()
    await r.cmd("analysis.list", True)

async def scene_phase6d(r):  # undo/redo and compare
    await r.quiet("curve.select Line")
    for v in (2, 3, 4):
        await r.quiet(f"curve.param Line a {v}")
        await r.pg.clock.run_for(900)
    await r.snap(True)
    await r.cmd("history.undo", True)
    await r.cmd("history.undo")
    await r.cmd("history.redo", True)
    await r.cmd("analysis.compare Parabola")
    await r.cmd("analysis.difference on")
    await r.cmd("analysis.intersections on")
    await r.reveal()

SCENES = {"phase1": scene_phase1, "phase2": scene_phase2, "phase3": scene_phase3, "phase4": scene_phase4,
          "phase5": scene_phase5, "phase6a": scene_phase6a, "phase6b": scene_phase6b, "phase6c": scene_phase6c,
          "phase6d": scene_phase6d}

def save_gif(frames, path):
    """One shared palette of 48 colours for the whole GIF (no flicker), no dithering."""
    sheet = Image.new("RGB", (W, H * min(len(frames), 8)))
    pick = [frames[int(i * (len(frames) - 1) / max(1, min(len(frames), 8) - 1))][0] for i in range(min(len(frames), 8))]
    for i, im in enumerate(pick): sheet.paste(im, (0, i * H))
    pal = sheet.quantize(colors=COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = [im.quantize(palette=pal, dither=Image.Dither.NONE) for im, _ in frames]
    out[0].save(path, save_all=True, append_images=out[1:], duration=[d for _, d in frames], loop=0, optimize=False, disposal=1)

async def make(name, p):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={"width": 800, "height": 600}, color_scheme="dark")
    await ctx.add_init_script(FAKE)
    pg = await ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.clock.install(time="2026-12-24T12:00:00")
    await pg.goto(URL)
    await pg.clock.run_for(500)
    await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
    r = Rec(pg)
    await pg.click(CTRL + " button:text-is('Console')")
    await r.quiet("app.dark dark"); await r.quiet("app.modern on"); await r.quiet("log.clear")
    await r.step(200)
    await SCENES[name](r)
    save_gif(r.frames, os.path.join(OUT, name + ".gif"))
    print(f"{name}: {len(r.frames)} frames, {os.path.getsize(os.path.join(OUT, name + '.gif')) // 1024} KB", "ERRORS " + str(errs) if errs else "")
    if os.environ.get("KEEP_FRAMES"):
        r.frames[-1][0].save(f"/tmp/{name}_last.png"); r.frames[len(r.frames)//2][0].save(f"/tmp/{name}_mid.png")
    await b.close()

async def main():
    names = sys.argv[1:] or list(SCENES)
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        for n in names:
            await make(n, p)

asyncio.run(main())
