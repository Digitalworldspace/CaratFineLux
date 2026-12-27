# Home page stones (images/hero/*.webp, images/og-stones.jpg)

A still render of loose stones with the same diamond code as the ring view. To make it again or change the stones:

1. `npx esbuild entry.js --bundle --format=esm --outfile=bundle.js` (run `npm install` in `tools/ring-viewer` first).
2. Serve the repository folder, for example `python3 -m http.server 8765` from the repository root.
3. `python3 render.py hero out.png` renders `scenes/hero.json` (2400 x 2400, transparent) in headless Chrome with Playwright.
4. `python3 sparkle.py out.png out-sp.png 5` adds a soft glow and a few small glints; `python3 compose.py out-sp.png hero.jpg 1200` puts it on the page background (#14130F).

Each stone in a scene has a shape, measurements in mm, a colour (a grade such as "D" or a fancy colour such as "Vivid Green"), a position in mm and a rotation in degrees (tilt toward the camera, turn, roll).

On the home page each stone is its own image in `images/hero/`, a link to those stones in stock (for example `diamonds.html#shape=Emerald&color=Green`; white stones link to the colour grades D to Z). `python3 layers.py` renders every stone of `scenes/hero.json` on its own layer, saves `images/hero/<slug>.webp` and writes `layers.json` with each stone's place in the square (left, top, width in %) and a sparkle point; those numbers go into the `.hero-stone` links in `index.html`. Each stone in the scene has a `slug`, a `link` (shape|colour) and a `label`.

If a stone's shape and colour are no longer in stock, the stock page shows that colour in every shape, with a note.

On the page the header shows one stone in 3D (`js/hero-stone-3d.js`, built from `src/stone-viewer.js` with `npm run build:stone`; `js/hero-stone.js` runs it). The photo `images/hero/<slug>.webp` shows first and stays if 3D is not available. The stone turns by itself, follows a finger or the mouse, and a tap opens that shape and colour in stock. The seven buttons under it (the same photos) change the stone; the link under them says how many are in stock, counted from the stock table with the public key.
