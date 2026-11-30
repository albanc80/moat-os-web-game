"""Fit raw AI-generated station images to the game's sprite template (see ART_SPEC.md).

For each <id>.png in the input folder:
  1. Remove the flat background (colour sampled from the image border, flood-filled from the edges).
  2. Find the painted floor plate: its left/right corners and its front corner.
  3. Scale so the plate's top face matches the template diamond (346 px wide, centre 200,280),
     squashing vertically when the painted angle is steeper than the game's 30 degrees.
  4. Write a 400x410 transparent WebP to the output folder.

floor-*.png and wall-*.png are exported as room textures instead (see export_texture).

Usage:  python scripts/fit_station_art.py art-raw [--out src/assets/stations] [--rooms-out src/assets/rooms] [--preview DIR]
Needs:  pip install "pillow<13" numpy
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

CANVAS = (400, 410)
PLATE_CENTER = (200, 280)
PLATE_HALF_W = 173  # template diamond: corners (27,280) (373,280) (200,180) (200,380)
TAN30 = math.tan(math.radians(30))
BG_TOLERANCE = 30  # max RGB distance from the sampled background colour
MIN_TOP = 2  # keep tall props inside the canvas
TOO_STEEP = 0.75  # squash below this distorts the object; regenerate instead


def background_mask(rgb: np.ndarray) -> np.ndarray:
    """True where the pixel is background connected to the image border."""
    border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    near = np.linalg.norm(rgb - bg, axis=2) < BG_TOLERANCE
    mask = Image.fromarray(np.where(near, 255, 0).astype(np.uint8))
    h, w = near.shape
    seeds = [(x, 0) for x in range(0, w, 32)] + [(x, h - 1) for x in range(0, w, 32)]
    seeds += [(0, y) for y in range(0, h, 32)] + [(w - 1, y) for y in range(0, h, 32)]
    for s in seeds:
        if mask.getpixel(s) == 255:
            ImageDraw.floodfill(mask, s, 128)
    return np.array(mask) == 128


def find_plate(fg: np.ndarray) -> tuple[float, float, float, float]:
    """Return (centre_x, centre_y, half_width, half_height) of the plate's top face."""
    cols = np.where(fg.any(axis=0))[0]
    if len(cols) < 3:
        raise ValueError("no foreground found (blank image or background not removable)")
    xl, xr = int(cols[0]), int(cols[-1])
    # The plate's side corners are vertical slab edges; their top pixel is the top-face corner.
    left_rows = np.where(fg[:, xl:xl + 3].any(axis=1))[0]
    right_rows = np.where(fg[:, xr - 2:xr + 1].any(axis=1))[0]
    yl, yr = int(left_rows[0]), int(right_rows[0])
    thickness = ((left_rows[-1] - left_rows[0]) + (right_rows[-1] - right_rows[0])) / 2
    ybottom = int(np.where(fg.any(axis=1))[0][-1]) - thickness
    cx, cy = (xl + xr) / 2, (yl + yr) / 2
    if ybottom - cy <= 0:
        raise ValueError("could not find the floor plate's front corner; is the station standing on a diamond tile?")
    return cx, cy, (xr - xl) / 2, ybottom - cy


def fit(src: Path) -> tuple[Image.Image, dict]:
    img = Image.open(src).convert("RGBA")
    px = np.asarray(img, dtype=np.float32)
    if (px[..., 3] < 10).mean() > 0.01:  # already cut out by the generator: trust its alpha
        fg = px[..., 3] > 128
    else:
        fg = ~background_mask(px[..., :3])
        alpha = Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
        img.putalpha(alpha)
    cx, cy, hw, hh = find_plate(fg)
    # Solid extent (alpha > 128) relative to the plate centre; faint halo pixels may be clipped by the canvas.
    rows, cols = np.where(fg)
    left, right = cx - cols.min(), cols.max() + 1 - cx
    up, down = cy - rows.min(), rows.max() + 1 - cy
    box = img.getbbox()  # alpha > 0, so faint edge pixels survive the crop
    img = img.crop(box)
    cx, cy = cx - box[0], cy - box[1]

    squash = min(1.0, hw * TAN30 / hh)
    # Plate fills the template diamond, unless a prop would leave the canvas: then shrink around the plate centre.
    room_x, room_top, room_bottom = PLATE_CENTER[0], PLATE_CENTER[1] - MIN_TOP, CANVAS[1] - PLATE_CENTER[1]
    k = min(
        PLATE_HALF_W / hw,
        room_x / max(left, 1),
        room_x / max(right, 1),
        room_top / max(up * squash, 1),
        room_bottom / max(down * squash, 1),
    )
    size = (max(1, round(img.width * k)), max(1, round(img.height * k * squash)))
    sprite = img.resize(size, Image.LANCZOS)
    out = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    out.alpha_composite(sprite, (round(PLATE_CENTER[0] - cx * k), round(PLATE_CENTER[1] - cy * k * squash)))
    angle = math.degrees(math.atan2(hh, hw))
    return out, {"angle": angle, "squash": squash, "plate_scale": k * hw / PLATE_HALF_W}


def preview(sprite: Image.Image) -> Image.Image:
    """Sprite on a floor-coloured backdrop with the template diamond drawn over it."""
    bg = Image.new("RGBA", CANVAS, (231, 224, 211, 255))
    bg.alpha_composite(sprite)
    d = ImageDraw.Draw(bg)
    d.polygon([(27, 280), (200, 180), (373, 280), (200, 380)], outline=(34, 211, 238, 255), width=2)
    for p in [(113.4, 230), (286.6, 330)]:
        d.ellipse([p[0] - 6, p[1] - 6, p[0] + 6, p[1] + 6], outline=(15, 23, 42, 255), width=2)
    return bg


FLOOR_SIZE = (512, 512)
WALL_SIZE = (700, 300)  # 7:3; OfficeFloor tiles it 350 x 150 floor units (WALL_H = 150)


def export_texture(src: Path, out_dir: Path) -> str:
    """Floors: resize to a square tile. Walls: centre-crop to 7:3 (bottom edge kept), then resize."""
    img = Image.open(src).convert("RGB")
    if src.stem.startswith("floor-"):
        size = FLOOR_SIZE
    else:
        size = WALL_SIZE
        want_w = round(img.height * size[0] / size[1])
        if want_w <= img.width:
            x0 = (img.width - want_w) // 2
            img = img.crop((x0, 0, x0 + want_w, img.height))
        else:
            want_h = round(img.width * size[1] / size[0])
            img = img.crop((0, img.height - want_h, img.width, img.height))
    img.resize(size, Image.LANCZOS).save(out_dir / f"{src.stem}.webp", "WEBP", quality=88, method=6)
    return f"{src.stem}: {size[0]}x{size[1]}"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src", type=Path)
    ap.add_argument("--out", type=Path, default=Path("src/assets/stations"))
    ap.add_argument("--rooms-out", type=Path, default=Path("src/assets/rooms"))
    ap.add_argument("--preview", type=Path)
    a = ap.parse_args()
    pngs = sorted(a.src.glob("*.png"))
    textures = [p for p in pngs if p.stem.startswith(("floor-", "wall-"))]
    files = [p for p in pngs if p not in textures]
    if not pngs:
        print(f"no PNGs in {a.src}", file=sys.stderr)
        return 1
    if textures:
        a.rooms_out.mkdir(parents=True, exist_ok=True)
        for t in textures:
            print(export_texture(t, a.rooms_out))
    a.out.mkdir(parents=True, exist_ok=True)
    if a.preview:
        a.preview.mkdir(parents=True, exist_ok=True)
    failed = 0
    for f in files:
        try:
            sprite, info = fit(f)
        except ValueError as e:
            print(f"{f.stem}: SKIPPED, {e}", file=sys.stderr)
            failed += 1
            continue
        sprite.save(a.out / f"{f.stem}.webp", "WEBP", quality=90, method=6)
        if a.preview:
            preview(sprite).save(a.preview / f"{f.stem}.png")
        flags = []
        if info["squash"] < TOO_STEEP:
            flags.append("too steep, regenerate at a lower camera angle")
        if info["plate_scale"] < 0.97:
            flags.append("shrunk to fit the canvas, so the plate is smaller than the tile")
        flag = f"  <- {'; '.join(flags)}" if flags else ""
        print(f"{f.stem}: painted angle {info['angle']:.0f} deg, squash {info['squash']:.2f}, plate {info['plate_scale']:.0%} of tile{flag}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
