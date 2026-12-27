# Home page stones (images/hero-stones.*, images/og-stones.jpg)

A still render of loose stones with the same diamond code as the ring view. To make it again or change the stones:

1. `npx esbuild entry.js --bundle --format=esm --outfile=bundle.js` (run `npm install` in `tools/ring-viewer` first).
2. Serve the repository folder, for example `python3 -m http.server 8765` from the repository root.
3. `python3 render.py hero out.png` renders `scenes/hero.json` (2400 x 2400, transparent) in headless Chrome with Playwright.
4. `python3 sparkle.py out.png out-sp.png 5` adds a soft glow and a few small glints; `python3 compose.py out-sp.png hero.jpg 1200` puts it on the page background (#14130F).

Each stone in a scene has a shape, measurements in mm, a colour (a grade such as "D" or a fancy colour such as "Vivid Green"), a position in mm and a rotation in degrees (tilt toward the camera, turn, roll).
