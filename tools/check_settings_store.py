"""Browser check: settings (Restore on start …) survive failing database reads and writes."""
import asyncio, os
from playwright.async_api import async_playwright

URL = "file://" + os.path.abspath("dist/Curves.html")
fails = []
def ok(c, m):
    print(("ok   " if c else "FAIL ") + m)
    if not c: fails.append(m)

FAKE = """(() => {
  const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || d); } catch { return JSON.parse(d); } };
  const store = window.__store = ls('fakedb', '{}');
  const fail = window.__fail = ls('fakefail', '{}');
  window.claude = { use: async (n) => {
    if (n === 'user') return { id: async () => 'u1' };
    if (n === 'db') return { doc: (p) => ({
      get: async () => { if (fail.get) throw new Error('read failed'); return { exists: p in store, data: () => store[p] }; },
      set: async (d) => { if (fail.set) throw new Error('write failed'); store[p] = JSON.parse(JSON.stringify(d)); localStorage.setItem('fakedb', JSON.stringify(store)); } }) };
    return null; } };
})();"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1280, "height": 800})
        await ctx.add_init_script(FAKE)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        async def open_page():
            await pg.goto(URL)
            await pg.wait_for_function("document.documentElement.dataset.ready==='1'")
        async def setflags(**kw):
            await pg.evaluate("(k) => localStorage.setItem('fakefail', JSON.stringify(k))", kw)
        ev = pg.evaluate

        # 1. normal: Restore on start is kept over a reload
        await open_page()
        await ev("window.__curves.app.set('restore', true)")
        await pg.wait_for_timeout(1000)
        await open_page()
        ok(await ev("window.__curves.app.restore") is True, "restore on start is kept after a reload")

        # 2. the database write fails: the browser copy is newer and wins, the database is healed afterwards
        await setflags(set=True)
        await open_page()
        await ev("window.__curves.app.set('modern', true)")
        await pg.wait_for_timeout(1000)
        await setflags()
        await open_page()
        ok(await ev("window.__curves.app.modern") is True, "a setting whose database write failed is not lost")
        ok(await ev("window.__curves.app.restore") is True, "restore on start still on")
        await pg.wait_for_timeout(1000)
        healed = await ev("JSON.parse(localStorage.getItem('fakedb'))['data/users/u1/settings'].app")
        ok(healed["modern"] is True and healed["restore"] is True, "the database was written again")

        # 3. the database cannot be read: defaults are not written over the good copy
        before = await ev("localStorage.getItem('fakedb')")
        await setflags(get=True)
        await open_page()
        ok(await ev("window.__curves.app.restore") is True, "restore on start comes from the browser copy while the database is unreadable")
        await ev("window.__curves.app.set('modern', false)")
        await pg.wait_for_timeout(1000)
        ok(await ev("localStorage.getItem('fakedb')") == before, "the database copy is not overwritten while it could not be read")
        await setflags()
        await open_page()
        ok(await ev("window.__curves.app.restore") is True and await ev("window.__curves.app.modern") is False, "next start: newer browser copy wins and keeps both settings")
        ok(errs == [], f"no errors {errs}")
        await b.close()
    print("ALL OK" if not fails else f"{len(fails)} FAILED")
asyncio.run(main())
