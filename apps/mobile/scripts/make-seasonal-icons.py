"""
Draws the app's holiday icons: the everyday adaptive icon with a festive touch for each of the five
Ethiopian holidays the app dresses up for (see `src/lib/seasons.ts`).

    python scripts/make-seasonal-icons.py

Writes Android resources into `assets/seasonal-icons/res/`, which `plugins/with-seasonal-icons.js`
copies into the generated project on prebuild:

  mipmap-<density>/ic_launcher_<name>_foreground.png   the adaptive foreground (108dp)
  mipmap-<density>/ic_launcher_<name>.png              the legacy square icon
  mipmap-<density>/ic_launcher_<name>_round.png        the legacy round icon
  mipmap-anydpi-v26/ic_launcher_<name>(_round).xml     the adaptive icon, on the same background

The decorations are drawn, not photographed, so they stay crisp and can be redrawn here; they are a
first pass, meant to be recognisable at 48dp rather than to be final art.
"""
import math
import os
import shutil
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE = os.path.join(ROOT, 'assets', 'images', 'adaptive-icon.png')
OUT = os.path.join(ROOT, 'assets', 'seasonal-icons', 'res')

BACKGROUND = (10, 16, 5, 255)  # #0a1005, the adaptive icon's background colour
SCALE = 2  # drawn at twice the size and brought down, for smooth edges
SIZE = 1024 * SCALE

YELLOW = (255, 200, 40, 255)
YELLOW_DEEP = (245, 160, 20, 255)
BROWN = (110, 60, 20, 255)
GREEN = (60, 140, 60, 255)
RED = (214, 40, 40, 255)
WHITE = (252, 250, 240, 255)
GOLD = (255, 214, 90, 255)
BLUE = (70, 140, 225, 255)
ORANGE = (255, 120, 30, 255)

DENSITIES = {'mdpi': 1.0, 'hdpi': 1.5, 'xhdpi': 2.0, 'xxhdpi': 3.0, 'xxxhdpi': 4.0}


def s(value):
    return int(round(value * SCALE))


def daisy(draw, cx, cy, radius, petals=10):
    """Adey Abeba, the yellow Meskel daisy: a ring of petals around a dark centre."""
    for i in range(petals):
        angle = 2 * math.pi * i / petals
        px = cx + math.cos(angle) * radius * 0.62
        py = cy + math.sin(angle) * radius * 0.62
        r = radius * 0.34
        draw.ellipse([s(px - r), s(py - r), s(px + r), s(py + r)], fill=YELLOW)
    r = radius * 0.36
    draw.ellipse([s(cx - r), s(cy - r), s(cx + r), s(cy + r)], fill=BROWN)


def leaf(draw, cx, cy, length, angle_deg):
    angle = math.radians(angle_deg)
    tip = (cx + math.cos(angle) * length, cy + math.sin(angle) * length)
    side = math.radians(angle_deg + 90)
    w = length * 0.28
    pts = [
        (cx, cy),
        (cx + math.cos(angle) * length * 0.5 + math.cos(side) * w, cy + math.sin(angle) * length * 0.5 + math.sin(side) * w),
        tip,
        (cx + math.cos(angle) * length * 0.5 - math.cos(side) * w, cy + math.sin(angle) * length * 0.5 - math.sin(side) * w),
    ]
    draw.polygon([(s(x), s(y)) for x, y in pts], fill=GREEN)


def flame(draw, cx, base, height):
    """The Demera bonfire: nested teardrops."""
    for scale, colour in ((1.0, ORANGE), (0.7, YELLOW_DEEP), (0.42, YELLOW)):
        h = height * scale
        w = height * 0.36 * scale
        pts = [
            (cx, base - h),
            (cx + w * 0.55, base - h * 0.45),
            (cx + w, base - h * 0.12),
            (cx, base),
            (cx - w, base - h * 0.12),
            (cx - w * 0.55, base - h * 0.45),
        ]
        draw.polygon([(s(x), s(y)) for x, y in pts], fill=colour)
        draw.ellipse([s(cx - w), s(base - h * 0.28), s(cx + w), s(base + 6)], fill=colour)


def star(draw, cx, cy, radius):
    pts = []
    for i in range(10):
        r = radius if i % 2 == 0 else radius * 0.42
        a = -math.pi / 2 + i * math.pi / 5
        pts.append((s(cx + math.cos(a) * r), s(cy + math.sin(a) * r)))
    draw.polygon(pts, fill=GOLD)


def shamma(draw, tilet):
    """The white cotton shamma, worn across the lower ribbon, with its woven border (tilet)."""
    top, bottom = 590, 668
    draw.polygon(
        [(s(327), s(top)), (s(692), s(top - 26)), (s(692), s(bottom - 26)), (s(327), s(bottom))],
        fill=WHITE,
    )
    for i, colour in enumerate(tilet):
        y = bottom - 14 - i * 16
        draw.polygon(
            [(s(327), s(y)), (s(692), s(y - 26)), (s(692), s(y - 26 + 8)), (s(327), s(y + 8))],
            fill=colour,
        )


def halo(draw):
    box = [s(372), s(176), s(652), s(252)]
    draw.ellipse(box, outline=GOLD, width=s(16))
    draw.ellipse([s(380), s(184), s(644), s(244)], outline=(255, 240, 180, 255), width=s(5))


def drop(draw, cx, cy, size):
    pts = [(cx, cy - size), (cx + size * 0.7, cy + size * 0.35), (cx, cy + size), (cx - size * 0.7, cy + size * 0.35)]
    draw.polygon([(s(x), s(y)) for x, y in pts], fill=BLUE)
    draw.ellipse([s(cx - size * 0.7), s(cy - size * 0.25), s(cx + size * 0.7), s(cy + size * 0.95)], fill=BLUE)


def decorate(name, draw):
    if name == 'enkutatash':
        # New year: a crown of daisies along the top of the ribbon.
        leaf(draw, 372, 300, 70, 200)
        leaf(draw, 648, 300, 70, -20)
        for cx, cy, r in ((366, 268, 58), (512, 244, 66), (658, 268, 58)):
            daisy(draw, cx, cy, r)
    elif name == 'meskel':
        # Meskel: the bonfire, and a daisy.
        flame(draw, 618, 770, 250)
        daisy(draw, 372, 290, 62)
        leaf(draw, 410, 322, 60, 30)
    elif name == 'gena':
        # Genna: the shamma, and the star.
        shamma(draw, (GREEN, YELLOW, RED))
        star(draw, 660, 250, 70)
    elif name == 'timket':
        # Timkat: the shamma, and the water.
        shamma(draw, (BLUE, WHITE, BLUE))
        drop(draw, 662, 262, 56)
    elif name == 'fasika':
        # Fasika: a halo.
        halo(draw)


def foreground(name):
    base = Image.open(SOURCE).convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS)
    layer = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    decorate(name, draw)
    # Decorations sit over the ribbon, and are kept inside the artwork's silhouette only where they
    # are meant to clip (the shamma); everything else may overhang its edges.
    base.alpha_composite(layer)
    return base


def save_foreground(image, name):
    for density, factor in DENSITIES.items():
        side = int(round(108 * factor))
        folder = os.path.join(OUT, f'mipmap-{density}')
        os.makedirs(folder, exist_ok=True)
        image.resize((side, side), Image.LANCZOS).save(os.path.join(folder, f'ic_launcher_{name}_foreground.png'))


def save_legacy(image, name):
    """The pre-Android-8 launcher icons: the foreground on its background, square and round."""
    for density, factor in DENSITIES.items():
        side = int(round(48 * factor))
        # The adaptive artwork is drawn for a 108dp canvas of which 72dp shows; crop to what shows.
        inner = image.crop((int(SIZE * 0.1667), int(SIZE * 0.1667), int(SIZE * 0.8333), int(SIZE * 0.8333)))
        flat = Image.new('RGBA', inner.size, BACKGROUND)
        flat.alpha_composite(inner)
        flat = flat.resize((side, side), Image.LANCZOS)
        folder = os.path.join(OUT, f'mipmap-{density}')
        os.makedirs(folder, exist_ok=True)
        flat.save(os.path.join(folder, f'ic_launcher_{name}.png'))

        mask = Image.new('L', (side * 4, side * 4), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, side * 4 - 1, side * 4 - 1], fill=255)
        mask = mask.resize((side, side), Image.LANCZOS)
        round_icon = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        round_icon.paste(flat, (0, 0), mask)
        round_icon.save(os.path.join(folder, f'ic_launcher_{name}_round.png'))


def save_adaptive_xml(name):
    folder = os.path.join(OUT, 'mipmap-anydpi-v26')
    os.makedirs(folder, exist_ok=True)
    body = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/iconBackground"/>\n'
        f'    <foreground android:drawable="@mipmap/ic_launcher_{name}_foreground"/>\n'
        '</adaptive-icon>\n'
    )
    for suffix in ('', '_round'):
        with open(os.path.join(folder, f'ic_launcher_{name}{suffix}.xml'), 'w', encoding='utf8') as f:
            f.write(body)


def preview(images):
    """One sheet of all five on the background, to look at."""
    cell = 256
    sheet = Image.new('RGBA', (cell * len(images), cell), BACKGROUND)
    for i, (_, image) in enumerate(images):
        inner = image.crop((int(SIZE * 0.1667), int(SIZE * 0.1667), int(SIZE * 0.8333), int(SIZE * 0.8333)))
        sheet.alpha_composite(inner.resize((cell, cell), Image.LANCZOS), (i * cell, 0))
    sheet.save(os.path.join(ROOT, 'assets', 'seasonal-icons', 'preview.png'))


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    made = []
    for name in ('enkutatash', 'meskel', 'gena', 'timket', 'fasika'):
        image = foreground(name)
        save_foreground(image, name)
        save_legacy(image, name)
        save_adaptive_xml(name)
        made.append((name, image))
    preview(made)
    print('wrote', len(made), 'icons to', OUT)


if __name__ == '__main__':
    main()
