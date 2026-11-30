"""Self-check for fit_station_art.find_plate on a synthetic 30-degree plate. Run: python scripts/test_fit_station_art.py"""
import math

import numpy as np
from PIL import Image, ImageDraw

from fit_station_art import find_plate

cx, cy, hw, thick = 500, 400, 300, 20
hh = hw * math.tan(math.radians(30))
img = Image.new("L", (1000, 800), 0)
d = ImageDraw.Draw(img)
d.polygon([(cx - hw, cy), (cx, cy + hh), (cx + hw, cy), (cx + hw, cy + thick), (cx, cy + hh + thick), (cx - hw, cy + thick)], fill=255)  # slab sides
d.polygon([(cx - hw, cy), (cx, cy - hh), (cx + hw, cy), (cx, cy + hh)], fill=255)  # top face
d.rectangle([cx - 60, cy - 350, cx + 60, cy], fill=255)  # a tall prop standing on it

got = find_plate(np.array(img) > 128)
for name, want, val in zip(("cx", "cy", "half_w", "half_h"), (cx, cy, hw, hh), got):
    assert abs(val - want) <= 3, f"{name}: got {val:.1f}, want {want:.1f}"
try:
    find_plate(np.zeros((50, 50), bool))
    raise AssertionError("blank image should be rejected")
except ValueError:
    pass
print("ok", [round(v, 1) for v in got])
