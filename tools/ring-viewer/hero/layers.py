# Renders each stone of scenes/hero.json on its own layer for the home page:
# images/hero/<slug>.webp plus their places (left, top, width in % of the square) and a sparkle point each.
import json, subprocess, sys, os
import numpy as np
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', '..', 'images', 'hero')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8765/tools/ring-viewer/hero/index.html'
FINAL = 1200  # the square is drawn at most 600 css px wide, so 1200 px covers 2x screens
scene = json.load(open(os.path.join(HERE, 'scenes', 'hero.json')))
S = scene['width']; k = FINAL / S
os.makedirs(OUT, exist_ok=True)
cam = np.array(scene['camera']['pos'], float)
order = sorted(range(len(scene['stones'])), key=lambda i: -np.linalg.norm(cam - np.array(scene['stones'][i]['pos'])))
places = []
for i in order:
    st = scene['stones'][i]
    one = dict(scene, stones=[st])
    json.dump(one, open(os.path.join(HERE, 'scenes', '_one.json'), 'w'))
    raw = os.path.join('/tmp', 'layer-' + st['slug'] + '.png')
    subprocess.run([sys.executable, os.path.join(HERE, 'render.py'), '_one', raw, BASE], check=True, stdout=subprocess.DEVNULL)
    a = np.array(Image.open(raw).convert('RGBA')).astype(np.float32) / 255
    rgb, al = a[..., :3], a[..., 3:]
    lum = (rgb * al).mean(axis=2)
    # soft glow from the brightest facets (premultiplied, over the stone)
    bright = Image.fromarray((np.clip((lum - 0.80) / 0.2, 0, 1) * 255).astype(np.uint8))
    glow = (np.array(bright.filter(ImageFilter.GaussianBlur(S * 0.006))) / 255 * 0.42 + np.array(bright.filter(ImageFilter.GaussianBlur(S * 0.015))) / 255 * 0.15).clip(0, 1)[..., None]
    warmglow = np.array([1.0, 0.97, 0.9], np.float32)
    pre = rgb * al + warmglow * glow; A = np.clip(al + glow, 0, 1)
    col = np.where(A > 1e-4, np.clip(pre / np.maximum(A, 1e-4), 0, 1), 0)
    ys, xs = np.where(A[..., 0] > 2 / 255)
    pad = int(S * 0.012)
    x0, x1 = max(0, xs.min() - pad), min(S, xs.max() + pad + 1); y0, y1 = max(0, ys.min() - pad), min(S, ys.max() + pad + 1)
    # fade the faint glow to nothing at the edges of the layer, so no edge can show
    hh, ww = y1 - y0, x1 - x0
    gy, gx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    dist = np.minimum(np.minimum(gx, ww - 1 - gx), np.minimum(gy, hh - 1 - gy))
    ramp = np.clip(dist / (pad * 0.9), 0, 1); ramp = ramp * ramp * (3 - 2 * ramp)
    Ac = A[y0:y1, x0:x1] * ramp[..., None]
    img = np.concatenate([col[y0:y1, x0:x1], Ac], axis=2)
    crop = Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA')
    w, h = round((x1 - x0) * k), round((y1 - y0) * k)
    crop = crop.resize((w, h), Image.LANCZOS)
    crop.save(os.path.join(OUT, st['slug'] + '.webp'), quality=85, alpha_quality=85, method=6)
    # sparkle point: the brightest spot well inside the stone
    inner = np.array(Image.fromarray((al[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(41))) > 200
    cand = np.where(inner, lum, 0)
    sy, sx = np.unravel_index(np.argmax(cand), cand.shape)
    places.append(dict(slug=st['slug'], link=st['link'], label=st['label'], w=w, h=h,
        left=round(x0 / S * 100, 2), top=round(y0 / S * 100, 2), width=round((x1 - x0) / S * 100, 2),
        tx=round((sx - x0) / (x1 - x0) * 100, 1), ty=round((sy - y0) / (y1 - y0) * 100, 1),
        kb=os.path.getsize(os.path.join(OUT, st['slug'] + '.webp')) // 1024))
os.remove(os.path.join(HERE, 'scenes', '_one.json'))
json.dump(places, open(os.path.join(HERE, 'layers.json'), 'w'), indent=1)
for p in places: print(p)
