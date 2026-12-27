import asyncio, base64, sys, time
from playwright.async_api import async_playwright
BASE = sys.argv[3] if len(sys.argv) > 3 else 'http://127.0.0.1:8765/tools/ring-viewer/hero/index.html'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
async def main(scene, out):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS)
        pg = await (await b.new_context(viewport={'width': 400, 'height': 400})).new_page()
        t = time.time()
        await pg.goto(f'{BASE}?scene={scene}')
        await pg.wait_for_function('window.HERO_DONE || window.HERO_ERR', timeout=600000, polling=1000)
        err = await pg.evaluate('window.HERO_ERR || ""')
        if err: print('ERROR', err); return
        data = await pg.evaluate('window.HERO_DONE')
        open(out, 'wb').write(base64.b64decode(data.split(',', 1)[1]))
        print('rendered', out, f'{time.time() - t:.0f}s')
        await b.close()
asyncio.run(main(sys.argv[1], sys.argv[2]))
