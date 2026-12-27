# mild bloom on the brightest facets plus a few thin star glints, on the transparent render
import sys
import numpy as np
from PIL import Image, ImageFilter
src, out, nglints = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src).convert('RGBA'); W, H = im.size
a = np.array(im).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3:]
lum = (rgb * al).mean(axis=2)
# bloom: bright parts blurred, added back as light (alpha grows where the light spreads)
bright = np.clip((lum - 0.80) / 0.2, 0, 1)
bimg = Image.fromarray((bright * 255).astype(np.uint8))
bl = np.array(bimg.filter(ImageFilter.GaussianBlur(W * 0.006))).astype(np.float32) / 255 * 0.42
bl2 = np.array(bimg.filter(ImageFilter.GaussianBlur(W * 0.02))).astype(np.float32) / 255 * 0.25
glow = np.clip(bl + bl2, 0, 1)
# glints: pick the brightest separated points
pts = []
cand = np.argwhere(bright > 0.95)
if len(cand):
    order = np.argsort(-lum[cand[:, 0], cand[:, 1]])
    for idx in order:
        y, x = cand[idx]
        if all((y - py) ** 2 + (x - px) ** 2 > (W * 0.12) ** 2 for py, px in pts):
            pts.append((y, x))
        if len(pts) >= nglints: break
star = np.zeros((H, W), np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
for (y, x) in pts:
    L = W * 0.045
    dx, dy = np.abs(xx - x), np.abs(yy - y)
    arm = np.exp(-dy / 1.2) * np.clip(1 - dx / L, 0, 1) ** 2 + np.exp(-dx / 1.2) * np.clip(1 - dy / L, 0, 1) ** 2
    core = np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (2 * (W * 0.0025) ** 2))
    star = np.maximum(star, np.clip(arm * 0.8 + core, 0, 1))
light = np.clip(glow + star, 0, 1)[..., None]
warm = np.array([1.0, 0.97, 0.9], np.float32)
# premultiplied add of light over the render
pre = rgb * al + light * warm
na = np.clip(al + light, 0, 1)
outc = np.where(na > 1e-4, np.clip(pre / np.maximum(na, 1e-4), 0, 1), 0)
res = np.concatenate([outc, na], axis=2)
Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA').save(out)
print('glints at', [(int(x), int(y)) for y, x in pts])
