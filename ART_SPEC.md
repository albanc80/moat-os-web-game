# MOAT // OS: art plan and asset spec

The game already draws the office as a 3D isometric room in code. This spec covers the painted art that gives it the look of the mock-up. Every asset is optional. Drop a file at the listed path and the game uses it on the next reload, with no code change. Anything missing falls back to the built-in vector art, so the art can arrive one piece at a time.

## What to make (21 files)

| Group | Count | Path | Size | View |
|---|---|---|---|---|
| Station sprites | 15 | `src/assets/stations/<id>.webp` | 400 × 410 px, transparent | Isometric (see below) |
| Floor textures | 3 | `src/assets/rooms/floor-data.webp`, `floor-ai.webp`, `floor-product.webp` | 512 × 512 px, seamless | **Top-down** (the game projects them) |
| Wall textures | 3 | `src/assets/rooms/wall-garage.webp`, `wall-loft.webp`, `wall-hq.webp` | 700 × 300 px (must be 7:3), seamless left to right | **Front-on**; the bottom edge is the floor line |

PNG works too (`.png`). WebP keeps the bundle small.

## Station sprites: the one rule that matters

Each station stands on a **floor plate**: a diamond whose centre sits at **(200, 280)** in the 400 × 410 canvas. Its corners are at (27, 280), (373, 280), (200, 180) and (200, 380): 346 px wide and 200 px tall, a true 2:1 isometric diamond at 30°. `docs/art/station-template.svg` draws it. Paint on top of that template, then hide the template layer.

- The station's footprint must stay inside the diamond. Anything taller (racks, people, screens) can rise up to the top of the canvas.
- The camera looks from the front, slightly right and above, exactly like the mock-up. The +x edge of the plate (lower right) is downstream, where the output cable leaves. The −x edge (upper left) is upstream, where the input cable arrives. Keep those two edge midpoints clear of tall objects, because the ports sit there.
- Light comes from the upper left. Bake soft contact shadows inside the plate, never outside it.
- The background must be transparent. Leave out status effects: fire, smoke, crates and the "commoditized" grey are drawn by the game on top.

### Subjects (id → what to paint)

| id | Subject |
|---|---|
| `data_raw_crm` | A dusty server rack with cardboard archive boxes and loose paper records |
| `data_etl_pipeline` | A pipe-and-conveyor machine turning messy crates into neat glowing cubes |
| `data_vector_store` | A tall server cluster with glowing index drawers and fibre bundles |
| `data_pii_vault` | A steel vault door set into a server cage, keypad glowing |
| `data_feedback_lake` | A glass reservoir tank of glowing blue data liquid with gauges |
| `ai_frontier_wrapper` | A server rack wired to a big external API cable and a cloud or globe screen |
| `ai_guardrails` | A security checkpoint: turnstile gate, shield emblem, confidence meter |
| `ai_semantic_cache` | A rack of stacked glowing memory cubes with a routing switch |
| `ai_fine_tuned_slm` | A compact custom server with a pulsing violet brain-like core |
| `ai_agent_orchestrator` | A control desk with several screens directing small robot helpers |
| `biz_team_copilots` | A pod of two desks with engineers and small AI hologram assistants |
| `biz_support_agent` | A help-desk counter with a friendly robot wearing a headset |
| `biz_outbound_sdr` | A sales desk with phones, an email wall screen and a megaphone |
| `biz_core_ai_feature` | A product demo desk with a big monitor showing a polished app |
| `biz_flywheel_product` | A large spinning flywheel machine with looping arrows and data cubes |

## Prompt kit (for AI image tools)

Use one base style for every asset so the set stays consistent:

> Isometric 2:1 game asset, cozy tech-startup office, hand-painted illustration style with clean dark outlines, soft global light from the upper left, warm wood and slate-blue palette with cyan accent glows, detailed but readable at small size, centred on a flat diamond floor plate, transparent background, no text, no UI.

Station prompt = base style + "subject: " + the subject from the table. Then do these three steps:
1. Remove the background.
2. Scale and shift the result so its floor sits exactly on the template diamond.
3. Export at 400 × 410.

Floor textures: "seamless top-down texture, orthographic, no perspective" + one of:
- *dark concrete server-room tiles*
- *light polished lab floor*
- *warm oak plank flooring*

Wall textures: "seamless front-on wall texture, orthographic, floor line at the bottom" + one of:
- *old red brick garage wall* (garage)
- *exposed red brick loft wall* (loft)
- *floor-to-ceiling glass with a city skyline* (HQ)

## Sourcing options

| Option | Fit | Notes |
|---|---|---|
| Commission an isometric illustrator | Best match to the mock-up | Give them this file, the template and the mock-up image as the style reference |
| AI generation plus cleanup | Fastest | Expect manual alignment to the template and a consistency pass; check the tool's licence for commercial use |
| Asset-store isometric office packs | Cheapest | Rarely matches the 15 subjects exactly; mixed styles |

## Fitting raw station images automatically

Put raw station images in `art-raw/<id>.png` (git-ignored), then run:

```bash
python scripts/fit_station_art.py art-raw --preview art-raw/preview
```

It uses the image's own transparency, or removes a flat background. It finds the painted floor plate and scales it onto the template diamond, and writes `src/assets/stations/<id>.webp`. It reports any image painted at too steep an angle, or shrunk to fit the canvas, and skips images where it can't find a plate. `floor-*.png` and `wall-*.png` are exported to `src/assets/rooms`: floors are resized to 512 × 512, and walls are centre-cropped to 7:3 and resized to 700 × 300. `art-raw/preview` shows each result with the template drawn over it. It needs `pip install "pillow<13" numpy`; check it with `python scripts/test_fit_station_art.py`.

## How to check a delivery

1. Copy the files into `src/assets/stations/` or `src/assets/rooms/`.
2. Run `npm run dev`. Build each station from the dock and look at it on the floor.
3. Check each point:
   - The plate sits flush on the floor tile with no float or overlap.
   - Cables meet the plate's edge midpoints.
   - The status label above the station stays readable.
   - The fire and crate effects still sit sensibly on top.
4. Run `npm run build`. It must stay clean, and the bundle grows by roughly the size of the images.

## Where this lives in code

- **Station image lookup:** `StationArt` in `src/components/StationSprites.tsx` (glob on `src/assets/stations`).
- **Floor and wall texture lookup:** `OfficeFloor.tsx`, as SVG patterns over `src/assets/rooms`.
- **Geometry constants:** `TILE`, `PLATE_CENTER` and `iso()` in `src/components/visuals.ts`. If a sprite size other than 400 × 410 is ever needed, these are the numbers to change.
