"""Draw test photos of walls with an A4 sheet whose position is known exactly.

Writes tools/test-photos/*.jpg + expected.json, and img/sample-wall.jpg (the "voorbeeldfoto" in the demo).
The expected value is the length, in photo pixels, between the middles of the sheet's two short edges:
the same line the detector measures. Run: python3 -I tools/make_test_photos.py
"""
import json
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tools", "test-photos")
os.makedirs(OUT, exist_ok=True)
SS = 2  # draw at 2x, then shrink: smooth edges like a real photo


def sheet_corners(cx, cy, w_cm, h_cm, px_per_cm, angle_deg=0.0, persp=(1.0, 1.0)):
    """Corners (tl, tr, br, bl) of a sheet; persp scales the left / right edge heights (fake perspective)."""
    w, h = w_cm * px_per_cm, h_cm * px_per_cm
    pts = [(-w / 2, -h / 2 * persp[0]), (w / 2, -h / 2 * persp[1]), (w / 2, h / 2 * persp[1]), (-w / 2, h / 2 * persp[0])]
    a = math.radians(angle_deg)
    return [(cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)) for x, y in pts]


def midline(c):
    """Length between the middles of the two short edges."""
    e = [math.dist(c[i], c[(i + 1) % 4]) for i in range(4)]
    if e[0] + e[2] < e[1] + e[3]:  # edges 0 and 2 are the short ones
        m1 = ((c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2)
        m2 = ((c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2)
    else:
        m1 = ((c[1][0] + c[2][0]) / 2, (c[1][1] + c[2][1]) / 2)
        m2 = ((c[3][0] + c[0][0]) / 2, (c[3][1] + c[0][1]) / 2)
    return math.dist(m1, m2)


def wall(w, h, rgb, light=(1.0, 1.0), vignette=0.0):
    """Wall with a left-to-right light falloff and a soft vignette, at SS scale."""
    W, H = w * SS, h * SS
    x = np.linspace(0, 1, W)[None, :]
    y = np.linspace(0, 1, H)[:, None]
    shade = light[0] + (light[1] - light[0]) * x
    if vignette:
        shade = shade * (1 - vignette * ((x - .5) ** 2 + (y - .45) ** 2) * 2)
    arr = np.array(rgb, dtype=np.float32)[None, None, :] * shade[..., None]
    arr = np.broadcast_to(arr, (H, W, 3)).copy()
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def draw_sheet(img, corners, rgb, shadow=True):
    c = [(x * SS, y * SS) for x, y in corners]
    if shadow:
        sh = Image.new("L", img.size, 0)
        ImageDraw.Draw(sh).polygon([(x + 5 * SS, y + 7 * SS) for x, y in c], fill=70)
        sh = sh.filter(ImageFilter.GaussianBlur(6 * SS))
        dark = Image.new("RGB", img.size, (0, 0, 0))
        img.paste(dark, (0, 0), sh)
    ImageDraw.Draw(img).polygon(c, fill=rgb)


def rect(img, box, rgb, shadow=0):
    b = [v * SS for v in box]
    if shadow:
        sh = Image.new("L", img.size, 0)
        ImageDraw.Draw(sh).rectangle([b[0] + 4 * SS, b[1] + 6 * SS, b[2] + 4 * SS, b[3] + 6 * SS], fill=shadow)
        sh = sh.filter(ImageFilter.GaussianBlur(7 * SS))
        img.paste(Image.new("RGB", img.size, (0, 0, 0)), (0, 0), sh)
    ImageDraw.Draw(img).rectangle(b, fill=rgb)


def finish(img, w, h, name, noise=2.5, blur=0.0, quality=86):
    img = img.resize((w, h), Image.LANCZOS)
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(blur))
    arr = np.asarray(img).astype(np.float32)
    rng = np.random.default_rng(len(name))
    arr += rng.normal(0, noise, arr.shape)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    path = os.path.join(OUT, name)
    img.save(path, quality=quality)
    return img


def floor_and_sideboard(img, w, h, ppc, floor_y, board_x, board_w_cm=160):
    rect(img, (0, floor_y, w, h), (150, 112, 78))
    for i in range(0, w, int(18 * ppc)):  # floor boards
        ImageDraw.Draw(img).line([(i * SS, floor_y * SS), (i * SS, h * SS)], fill=(132, 98, 68), width=2 * SS)
    bw, bh = board_w_cm * ppc, 75 * ppc
    rect(img, (board_x, floor_y - bh, board_x + bw, floor_y - 4 * ppc), (110, 84, 60), shadow=90)
    rect(img, (board_x + bw / 2 - 1, floor_y - bh + 6 * ppc, board_x + bw / 2 + 1, floor_y - 10 * ppc), (90, 68, 48))


expected = {}

# 1. sample photo for the demo: warm wall, sheet slightly turned, sideboard
w, h, ppc = 2400, 1800, 7.0
img = wall(w, h, (233, 226, 214), light=(1.04, 0.93), vignette=0.25)
floor_and_sideboard(img, w, h, ppc, 1480, 640)
rect(img, (1700, 520, 1700 + 40 * ppc, 520 + 50 * ppc), (40, 40, 40), shadow=80)  # framed print
rect(img, (1700 + 3 * ppc, 520 + 3 * ppc, 1700 + 37 * ppc, 520 + 47 * ppc), (244, 242, 236))
rect(img, (1700 + 8 * ppc, 520 + 9 * ppc, 1700 + 32 * ppc, 520 + 41 * ppc), (88, 120, 150))
c = sheet_corners(1200, 760, 21, 29.7, ppc, angle_deg=2.5)
draw_sheet(img, c, (251, 250, 247))
finish(img, w, h, "1-sample-wall.jpg")
expected["1-sample-wall.jpg"] = {"midline": midline(c), "note": "warm wall, sheet turned 2.5 deg"}

# 2. white wall, strong light falloff, sheet landscape at an angle (perspective), light switch, window
w, h, ppc = 4032, 3024, 9.0
img = wall(w, h, (238, 238, 235), light=(1.06, 0.78), vignette=0.2)
rect(img, (0, 300, 520, 2300), (255, 255, 255))  # bright window on the left
for x in (170, 345):
    rect(img, (x, 300, x + 14, 2300), (210, 210, 210))
rect(img, (0, 1290, 520, 1304), (210, 210, 210))
floor_and_sideboard(img, w, h, ppc, 2620, 1500, 180)
rect(img, (3300, 1500, 3300 + 8 * ppc, 1500 + 8 * ppc), (248, 248, 246), shadow=60)  # light switch
c = sheet_corners(2350, 1150, 29.7, 21, ppc, angle_deg=-4, persp=(1.08, 0.94))
draw_sheet(img, c, (253, 253, 252))
finish(img, w, h, "2-white-wall-angle.jpg", noise=3.0, quality=80)
expected["2-white-wall-angle.jpg"] = {"midline": midline(c), "note": "white wall, light falloff, landscape sheet at an angle, window + switch"}

# 3. low contrast: off-white sheet on off-white wall, soft focus, picture with a white mat next to it
w, h, ppc = 3000, 2250, 8.0
img = wall(w, h, (236, 234, 229), light=(0.98, 1.02))
floor_and_sideboard(img, w, h, ppc, 1900, 900)
rect(img, (2050, 600, 2050 + 50 * ppc, 600 + 40 * ppc), (30, 30, 30), shadow=80)
rect(img, (2050 + 3 * ppc, 600 + 3 * ppc, 2050 + 47 * ppc, 600 + 37 * ppc), (247, 247, 245))  # white mat
rect(img, (2050 + 10 * ppc, 600 + 9 * ppc, 2050 + 40 * ppc, 600 + 31 * ppc), (170, 90, 60))
c = sheet_corners(1350, 950, 21, 29.7, ppc)
draw_sheet(img, c, (245, 245, 243), shadow=False)
finish(img, w, h, "3-low-contrast.jpg", noise=3.5, blur=1.2)
expected["3-low-contrast.jpg"] = {"midline": midline(c), "note": "low contrast, no shadow, soft focus, white mat nearby"}

# 4. no sheet at all: must not invent one
w, h, ppc = 3000, 2250, 8.0
img = wall(w, h, (226, 222, 214), light=(1.02, 0.95), vignette=0.2)
floor_and_sideboard(img, w, h, ppc, 1900, 700)
rect(img, (1900, 500, 1900 + 42 * ppc, 500 + 59.4 * ppc), (35, 35, 35), shadow=80)  # A2-ish frame, dark
rect(img, (1900 + 2 * ppc, 500 + 2 * ppc, 1900 + 40 * ppc, 500 + 57.4 * ppc), (200, 120, 70))
finish(img, w, h, "4-no-sheet.jpg")
expected["4-no-sheet.jpg"] = {"midline": None, "note": "no sheet: expect nothing found"}

# 5. sage green wall, sheet far away and turned 12 degrees
w, h, ppc = 3000, 2250, 4.0
img = wall(w, h, (186, 198, 182), light=(1.0, 0.9), vignette=0.3)
floor_and_sideboard(img, w, h, ppc, 1850, 1100)
c = sheet_corners(1650, 980, 21, 29.7, ppc, angle_deg=12)
draw_sheet(img, c, (246, 246, 242))
finish(img, w, h, "5-green-wall-small.jpg")
expected["5-green-wall-small.jpg"] = {"midline": midline(c), "note": "green wall, small sheet (4 px/cm), turned 12 deg"}

# 6. dark wall, sheet landscape, warm light (yellowish paper)
w, h, ppc = 2400, 1800, 6.0
img = wall(w, h, (70, 74, 80), light=(1.1, 0.85), vignette=0.3)
floor_and_sideboard(img, w, h, ppc, 1500, 500)
c = sheet_corners(1100, 700, 29.7, 21, ppc, angle_deg=1)
draw_sheet(img, c, (246, 236, 210))
finish(img, w, h, "6-dark-wall-warm.jpg")
expected["6-dark-wall-warm.jpg"] = {"midline": midline(c), "note": "dark wall, warm light, landscape"}

# 7. kitchen: white wall cabinets with almost the A4 shape (40 x 57 cm) next to the sheet: must ask, not guess
w, h, ppc = 3000, 2250, 6.0
img = wall(w, h, (214, 210, 202), light=(1.0, 0.92), vignette=0.2)
rect(img, (0, 1700, w, h), (120, 120, 118))  # worktop + base
for i in range(3):
    x = 1700 + i * (40 * ppc + 6)
    rect(img, (x, 300, x + 40 * ppc, 300 + 57 * ppc), (244, 244, 241), shadow=70)
    rect(img, (x + 34 * ppc, 300 + 46 * ppc, x + 35.5 * ppc, 300 + 52 * ppc), (150, 150, 150))  # handle
c = sheet_corners(900, 800, 21, 29.7, ppc, angle_deg=-1.5)
draw_sheet(img, c, (250, 250, 248))
finish(img, w, h, "7-kitchen-cabinets.jpg")
expected["7-kitchen-cabinets.jpg"] = {"midline": midline(c), "ambiguous": True, "note": "white cabinets with the A4 shape: expect a question, sheet among the choices"}

with open(os.path.join(OUT, "expected.json"), "w") as f:
    json.dump(expected, f, indent=2)

# the demo's sample photo
Image.open(os.path.join(OUT, "1-sample-wall.jpg")).save(os.path.join(ROOT, "img", "sample-wall.jpg"), quality=84)
for k, v in expected.items():
    print(k, v["midline"] and round(v["midline"], 1), v["note"])
