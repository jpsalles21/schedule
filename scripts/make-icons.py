#!/usr/bin/env python3
"""App icons for both PWAs: the day as a small timeline on a terminal tile.

Run from the repository root: python3 scripts/make-icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

S = 1024  # drawn large, then scaled down
COLORS = {
    "free": (50, 215, 75),
    "busy": (255, 69, 58),
    "airport": (255, 214, 10),
    "flight": (10, 132, 255),
}
DAY = [("free", 0.30), ("busy", 0.16), ("free", 0.12), ("airport", 0.16), ("flight", 0.26)]


def gradient(top, bottom):
    image = Image.new("RGBA", (S, S))
    draw = ImageDraw.Draw(image)
    for y in range(S):
        t = y / (S - 1)
        draw.line(
            [(0, y), (S, y)],
            fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,),
        )
    return image


def icon(variant: str, margin: float, rounded: bool) -> Image.Image:
    tile = gradient((52, 52, 58), (20, 20, 24))
    draw = ImageDraw.Draw(tile)
    left, top, right, bottom = (S * margin, S * margin, S * (1 - margin), S * (1 - margin))
    width = right - left

    # The window's three lights.
    radius = width * 0.045
    for index, color in enumerate([(255, 95, 87), (254, 188, 46), (40, 200, 64)]):
        x = left + radius + index * radius * 2.9
        y = top + radius
        draw.ellipse([x - radius, y - radius, x + radius, y + radius], fill=color)

    # The day, top to bottom, with hour marks on the left.
    board_top = top + width * 0.2
    marks = left + width * 0.1
    height = bottom - board_top
    for hour in range(7):
        y = board_top + height * hour / 6
        draw.line([(left, y), (left + width * 0.06, y)], fill=(110, 110, 116), width=round(S * 0.008))
    gap = S * 0.012
    y = board_top
    selected = None
    for name, share in DAY:
        y2 = y + height * share
        box = [marks, y + gap / 2, right, y2 - gap / 2]
        draw.rounded_rectangle(box, radius=S * 0.028, fill=COLORS[name])
        if name == "airport":
            selected = box
        y = y2

    # Now: a white line across the busy block.
    now = board_top + height * 0.37
    draw.line([(left, now), (right, now)], fill=(245, 245, 247), width=round(S * 0.014))

    if variant == "admin" and selected:
        # The editor: one block selected, with its handles.
        outline = round(S * 0.014)
        draw.rounded_rectangle(
            [selected[0] - outline, selected[1] - outline, selected[2] + outline, selected[3] + outline],
            radius=S * 0.035,
            outline=(245, 245, 247),
            width=outline,
        )
        middle = (selected[0] + selected[2]) / 2
        for edge in (selected[1], selected[3]):
            draw.rounded_rectangle(
                [middle - S * 0.06, edge - S * 0.016, middle + S * 0.06, edge + S * 0.016],
                radius=S * 0.016,
                fill=(245, 245, 247),
                outline=(20, 20, 24),
                width=round(S * 0.006),
            )

    if rounded:
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=S * 0.2237, fill=255)
        tile.putalpha(mask)
    return tile


def save(image: Image.Image, path: Path, size: int, opaque: bool = False):
    out = image.resize((size, size), Image.LANCZOS)
    if opaque:
        out = out.convert("RGB")
    out.save(path, optimize=True)


for app, variant in (("web", "site"), ("admin", "admin")):
    folder = Path("apps") / app / "public" / "icons"
    folder.mkdir(parents=True, exist_ok=True)
    rounded = icon(variant, margin=0.17, rounded=True)
    save(rounded, folder / "icon-192.png", 192)
    save(rounded, folder / "icon-512.png", 512)
    save(rounded, folder / "icon-32.png", 32)
    # Maskable: full bleed, everything inside the central safe zone.
    save(icon(variant, margin=0.24, rounded=False), folder / "maskable-512.png", 512, opaque=True)
    # iOS rounds the corners itself and wants no transparency.
    save(icon(variant, margin=0.17, rounded=False), folder / "apple-touch-icon.png", 180, opaque=True)
    print(app, sorted(p.name for p in folder.iterdir()))
