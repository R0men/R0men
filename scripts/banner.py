"""Builds assets/header.webp: the nickname standing in the sky behind the trees.

  pip install pillow numpy
  python scripts/banner.py path/to/photo.jpg
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

W, H = 1200, 500
TOP = 0.03                      # crop start, share of the photo height
TEXT, LEFT, RIGHT, BASE = "R0men", 306, 1160, 232
CREAM, RED = (255, 248, 230), (240, 62, 44)
SUN = (935, 243)
FRAMES, FPS = 48, 12
OUT = Path(__file__).resolve().parent.parent / "assets" / "header.webp"


def blur(a, r):
    """Two box blurs in each direction, close to a Gaussian."""
    for axis in (0, 1, 0, 1):
        pad = [(0, 0)] * a.ndim
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(a, pad, mode="edge"), axis=axis, dtype=np.float64)
        i = np.arange(a.shape[axis])
        a = ((np.take(c, i + 2 * r + 1, axis=axis) - np.take(c, i, axis=axis)) / (2 * r + 1)).astype(np.float32)
    return a


def spread(values, where, radii):
    """Fills the rest of the image from the pixels in `where`, nearest detail first."""
    out, known = np.zeros_like(values), np.zeros(where.shape, np.float32)
    w = where.astype(np.float32)
    for r in radii:
        share = blur(w, r)
        guess = blur(values * w[..., None], r) / np.maximum(share, 1e-4)[..., None]
        k = np.clip(share * 12, 0, 1) * (1 - known)
        out += guess * k[..., None]
        known += k
    return out / np.maximum(known, 1e-4)[..., None]


def sky_matte(rgb, scale):
    """How much sky shows through each pixel (0..1), and the colour of that sky."""
    lum = rgb @ np.array([0.2, 0.4, 0.4], np.float32)
    sky = spread(rgb, lum > 132, (6, 20, 60, 160))
    tree = spread(rgb, lum < 92, (6, 20, 60, 160))
    weights = np.array([0.2, 0.4, 0.4], np.float32)
    hi, lo = sky @ weights, tree @ weights
    part = np.clip((lum - lo) / np.maximum(hi - lo, 12), 0, 1)
    matte = np.clip((part - 0.24) / 0.6, 0, 1)
    yy, xx = np.mgrid[0:rgb.shape[0], 0:rgb.shape[1]] / scale
    # The hazy hill under the "0" is brighter than the trees and needs a stricter cut.
    hill = (xx > 380) & (xx < 640) & (yy > 205)
    matte[hill] = np.clip((part[hill] - 0.62) / 0.28, 0, 1)
    # A power line crosses the open sky; without this it would cut through the letters.
    wire = np.polyval(np.polyfit([720, 930, 1180], [248, 189, 147], 2), xx)
    line = (np.abs(yy - wire) < 6) & (xx > 640) & (xx < 1150)
    wire = line & (blur(matte, int(5 * scale)) > 0.6)
    matte[wire] = 1
    # Open sky and clouds are their own background, or clouds would show through the letters.
    own = np.where(wire, 1, np.clip((part - 0.6) / 0.24, 0, 1))[..., None].astype(np.float32)
    return matte, sky * (1 - own) + rgb * own


def main():
    photo = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("RGB")
    w, h = photo.size
    w -= 14                     # the right edge of the photo has a dark line
    top = int(h * TOP)
    photo = photo.crop((0, top, w, top + round(w * H / W)))
    rgb = np.asarray(photo, np.float32)
    # Cut out at full photo resolution, shrink only the finished picture.
    fh, fw = rgb.shape[:2]
    scale = fw / W
    matte, sky = sky_matte(rgb, scale)

    size = 100 * (RIGHT - LEFT) / ImageFont.truetype("seguibl.ttf", 100).getlength(TEXT)
    font = ImageFont.truetype("seguibl.ttf", int(size * scale))
    layer = Image.new("RGBA", (fw, fh))
    draw = ImageDraw.Draw(layer)
    x = LEFT * scale
    for ch in TEXT:
        draw.text((x, BASE * scale), ch, font=font, fill=(RED if ch == "0" else CREAM) + (255,), anchor="ls")
        x += font.getlength(ch)
    text = np.asarray(layer, np.float32)

    # Haze: letters let more of the sky through towards the horizon.
    fy = np.mgrid[0:fh, 0:fw][0].astype(np.float32) / scale
    haze = 0.97 - 0.17 * np.clip((fy - 50) / (BASE - 50), 0, 1)
    alpha = (text[..., 3] / 255 * matte * haze)[..., None]
    # Swap only the sky's share of each pixel, so needles keep their own colour.
    full = np.clip(rgb + alpha * (text[..., :3] - sky), 0, 255).astype(np.uint8)
    still = np.asarray(Image.fromarray(full).resize((W, H), Image.Resampling.LANCZOS), np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    dist = np.hypot(xx - SUN[0], (yy - SUN[1]) * 1.1)
    glow = (0.62 * np.exp(-dist / 34) + 0.30 * np.exp(-dist / 130))[..., None]
    light = np.array([255, 214, 140], np.float32)

    rng = np.random.default_rng(11)
    motes = [(rng.uniform(430, 1190), rng.uniform(270, 480), rng.uniform(1.1, 2.4), rng.random(), rng.uniform(8, 26), rng.uniform(10, 30))
             for _ in range(42)]
    frames = []
    for t in range(FRAMES):
        p = t / FRAMES
        g = glow * (0.86 + 0.14 * np.sin(2 * np.pi * p))
        frame = 255 - (255 - still) * (1 - g * light / 255)
        dots = Image.new("L", (W * 2, H * 2))
        d = ImageDraw.Draw(dots)
        for mx, my, r, phase, dx, dy in motes:
            q = (p + phase) % 1
            cx, cy = (mx + dx * (q - 0.5)) * 2, (my - dy * (q - 0.5)) * 2
            d.ellipse((cx - r * 2, cy - r * 2, cx + r * 2, cy + r * 2), fill=int(200 * np.sin(np.pi * q) ** 2))
        dots = dots.resize((W, H), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.8))
        a = (np.asarray(dots, np.float32) / 255)[..., None]
        frame = frame * (1 - a) + np.array([255, 232, 160], np.float32) * a
        frames.append(Image.fromarray(np.clip(frame, 0, 255).astype(np.uint8)))

    frames[0].save(OUT, save_all=True, append_images=frames[1:], duration=round(1000 / FPS), loop=0,
                   quality=80, method=3, kmin=0, kmax=0)   # no extra keyframes: they flicker
    print(OUT.name, OUT.stat().st_size // 1024, "KB")
    if len(sys.argv) > 2:
        frames[12].save(sys.argv[2])


main()
