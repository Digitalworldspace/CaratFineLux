import sys
from PIL import Image, ImageFilter
import numpy as np
src, out = sys.argv[1], sys.argv[2]
size = int(sys.argv[3]) if len(sys.argv) > 3 else 1200
glow = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
im = Image.open(src).convert('RGBA').resize((size, size), Image.LANCZOS)
# page background #14130F at the edges, a soft warm light behind the stones
yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
cx, cy = size * 0.5, size * 0.47
r = np.sqrt(((xx - cx) / (size * 0.5)) ** 2 + ((yy - cy) / (size * 0.5)) ** 2)
t = np.clip(1 - r / 0.95, 0, 1) ** 2.2 * glow
edge = np.array([20, 19, 15], np.float32); warm = np.array([58, 47, 32], np.float32)
bg = edge + (warm - edge) * t[..., None]
base = Image.fromarray(np.clip(bg + 0.5, 0, 255).astype(np.uint8), 'RGB').convert('RGBA')
# a faint shadow-glow under the stones so they sit in the light rather than float
a = np.array(im)[..., 3].astype(np.float32) / 255
halo = Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(size * 0.03))
h = np.array(halo).astype(np.float32) / 255 * 0.22 * glow
bgarr = np.array(base).astype(np.float32)
bgarr[..., :3] += (np.array([255, 214, 150], np.float32) - bgarr[..., :3]) * h[..., None] * 0.35
base = Image.fromarray(np.clip(bgarr, 0, 255).astype(np.uint8), 'RGBA')
res = Image.alpha_composite(base, im).convert('RGB')
px = np.array(res); print('corner px', px[0, 0], px[-1, -1], px[0, -1])
res.save(out, quality=92)
