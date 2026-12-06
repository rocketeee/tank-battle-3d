"""
Hand-painted stylized cartoon texture generator for Tank Battle 3D.
Generates:
  1) 4 seamlessly tileable 512x512 biome ground textures under public/assets/textures/:
     - ground_meadow.png   (Grassland Boot Camp)
     - ground_desert.png   (Desert Outpost)
     - ground_snow.png     (Frost Fortress)
     - ground_volcano.png  (Iron Citadel / Boss Arena)
  2) Compact stylized painted prop textures (saved to a scratch/temp dir for Blender GLB embedding).

Uses only numpy + Pillow (zero external dependencies).
"""
import argparse
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw


# =====================================================================
# Seamless Periodic Noise & Toroidal Voronoi Utilities
# =====================================================================
def periodic_noise(size: int, freqs: list[tuple[int, float]], seed: int = 0) -> np.ndarray:
    """100% seamlessly tileable multi-octave smooth organic noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float64)
    total_amp = 0.0
    for grid_n, amp in freqs:
        g = rng.random((grid_n, grid_n))
        tiled = np.tile(g, (3, 3))
        img = Image.fromarray((tiled * 255.0).astype(np.float32), mode="F")
        big = img.resize((size * 3, size * 3), resample=Image.Resampling.BICUBIC)
        arr = np.asarray(big, dtype=np.float64)[size:size * 2, size:size * 2] / 255.0
        acc += arr * amp
        total_amp += amp
    acc /= max(total_amp, 1e-6)
    mn, mx = acc.min(), acc.max()
    if mx > mn:
        acc = (acc - mn) / (mx - mn)
    return acc


def toroidal_voronoi(size: int, n_pts: int, seed: int = 0, jitter: float = 0.72,
                     warp_amp: float = 0.032):
    """Seamless toroidal Voronoi returning (cell_id, edge_dist, center_dist, cell_rand)."""
    rng = np.random.default_rng(seed)
    gx = max(2, int(round(math.sqrt(n_pts))))
    gy = max(2, int(round(n_pts / gx)))
    pts = []
    for iy in range(gy):
        for ix in range(gx):
            px = (ix + 0.5 + (rng.random() - 0.5) * jitter) / gx
            py = (iy + 0.5 + (rng.random() - 0.5) * jitter) / gy
            pts.append((px % 1.0, py % 1.0))
    pts = np.array(pts, dtype=np.float64)
    K = len(pts)

    ys, xs = np.mgrid[0:size, 0:size].astype(np.float64) / size
    wx = (periodic_noise(size, [(4, 0.6), (8, 0.4)], seed + 101) - 0.5) * warp_amp
    wy = (periodic_noise(size, [(4, 0.6), (8, 0.4)], seed + 202) - 0.5) * warp_amp
    xs_w = (xs + wx) % 1.0
    ys_w = (ys + wy) % 1.0

    d1 = np.full((size, size), 1e9, dtype=np.float64)
    d2 = np.full((size, size), 1e9, dtype=np.float64)
    cid = np.zeros((size, size), dtype=np.int32)

    for i in range(K):
        dx = np.abs(xs_w - pts[i, 0])
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(ys_w - pts[i, 1])
        dy = np.minimum(dy, 1.0 - dy)
        dist = np.sqrt(dx * dx + dy * dy)
        closer = dist < d1
        d2 = np.where(closer, d1, np.minimum(d2, dist))
        cid = np.where(closer, i, cid)
        d1 = np.where(closer, dist, d1)

    edge_dist = d2 - d1
    cell_vals = rng.random(K)
    return cid, edge_dist, d1, cell_vals


def draw_tiled(draw_fn, size: int, x: float, y: float, margin: int = 80):
    for dx in (-size, 0, size):
        if -margin <= x + dx <= size + margin:
            for dy in (-size, 0, size):
                if -margin <= y + dy <= size + margin:
                    draw_fn(x + dx, y + dy)


def blend_rgb(a: np.ndarray, b: np.ndarray, t: np.ndarray) -> np.ndarray:
    t3 = np.clip(t, 0.0, 1.0)[..., None]
    return a * (1.0 - t3) + b * t3


def rgb(t):
    return np.array(t, dtype=np.float64)


# =====================================================================
# BIOME 1: ground_meadow.png (Grassland Boot Camp)
# =====================================================================
def make_ground_meadow(out_path: str, final_size: int = 512):
    S = final_size * 2
    n_broad = periodic_noise(S, [(2, 0.45), (4, 0.35), (8, 0.20)], seed=11)
    n_med = periodic_noise(S, [(6, 0.5), (12, 0.35), (24, 0.15)], seed=23)
    n_fine = periodic_noise(S, [(16, 0.55), (32, 0.45)], seed=37)

    c_deep = rgb((64, 158, 60))
    c_mid = rgb((92, 190, 68))
    c_sun = rgb((134, 212, 76))
    c_warm = rgb((160, 224, 90))

    ys, xs = np.mgrid[0:S, 0:S].astype(np.float64) / S
    lawn_wave = 0.5 + 0.5 * np.sin((xs * 2.0 + ys * 1.0) * 2.0 * math.pi + n_broad * 2.4)

    base = blend_rgb(c_deep, c_mid, np.clip(n_broad * 1.1, 0, 1))
    base = blend_rgb(base, c_sun, np.clip((n_med - 0.32) * 1.45, 0, 1) * 0.65)
    base = blend_rgb(base, c_warm, lawn_wave * 0.16 + np.clip(n_fine - 0.55, 0, 1) * 0.32)

    # Subtle warm sunlit meadow clover-earth speckles (distributed cleanly with higher frequency so zero blotchiness!)
    earth_n = periodic_noise(S, [(4, 0.55), (8, 0.45)], seed=73)
    dirt_mask = np.clip((earth_n - 0.78) * 5.2, 0, 1)
    dirt_mask = dirt_mask * dirt_mask * (3 - 2 * dirt_mask)
    base = blend_rgb(base, blend_rgb(rgb((178, 166, 98)), rgb((202, 180, 114)), n_fine), dirt_mask * 0.48)

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    overlay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = random.Random(101)

    # Cozy mossy stepping flagstones
    for _ in range(16):
        cx = rng.uniform(0, S)
        cy = rng.uniform(0, S)
        rx = rng.uniform(18, 32)
        ry = rng.uniform(14, 26)
        rot = rng.uniform(0, math.pi)
        n_sides = rng.randint(5, 7)
        pts_rel = []
        for k in range(n_sides):
            ang = rot + (2 * math.pi * k / n_sides) + rng.uniform(-0.18, 0.18)
            rr = rng.uniform(0.84, 1.04)
            pts_rel.append((math.cos(ang) * rx * rr, math.sin(ang) * ry * rr))

        def draw_stone(ox, oy, pts=pts_rel):
            draw.polygon([(ox + px + 3, oy + py + 4) for px, py in pts], fill=(42, 108, 42, 120))
            draw.polygon([(ox + px, oy + py) for px, py in pts], fill=(186, 190, 170, 185))
            draw.polygon([(ox + px * 0.76 - 2, oy + py * 0.76 - 2) for px, py in pts], fill=(220, 224, 204, 160))

        draw_tiled(draw_stone, S, cx, cy, margin=48)

    # Bold, charming stylized cartoon grass tufts (super clear from 3D camera!)
    for _ in range(155):
        tx = rng.uniform(0, S)
        ty = rng.uniform(0, S)
        scale = rng.uniform(0.85, 1.48)
        n_blades = rng.randint(3, 5)
        blades = []
        for b in range(n_blades):
            spread = (b - (n_blades - 1) / 2.0) * 6.8 * scale + rng.uniform(-2, 2)
            h = rng.uniform(16, 27) * scale
            lean = spread * 1.45 + rng.uniform(-4, 4)
            w = rng.uniform(3.6, 5.4) * scale
            blades.append((spread, h, lean, w))
        is_bright = rng.random() < 0.58

        def draw_tuft(ox, oy, bl=blades, bright=is_bright, sc=scale):
            draw.ellipse((ox - 15 * sc, oy - 3 * sc, ox + 15 * sc, oy + 7 * sc), fill=(42, 114, 40, 100))
            for sp, h, lean, w in bl:
                bx, by = ox + sp, oy + 2
                tip_x, tip_y = bx + lean, by - h
                draw.polygon([(bx - w, by), (bx + w, by), (tip_x + 2, tip_y + 2)], fill=(48, 130, 44, 195))
                col_m = (162, 228, 86, 230) if bright else (112, 200, 68, 220)
                draw.polygon([(bx - w * 0.85, by), (bx + w * 0.7, by - 1), (tip_x, tip_y)], fill=col_m)
                draw.polygon([
                    ((bx + tip_x) * 0.5 - w * 0.3, (by + tip_y) * 0.5),
                    ((bx + tip_x) * 0.5 + w * 0.3, (by + tip_y) * 0.5),
                    (tip_x, tip_y),
                ], fill=(204, 246, 124, 180))

        draw_tiled(draw_tuft, S, tx, ty, margin=50)

    # Charming meadow daisies & buttercups
    for _ in range(38):
        fx = rng.uniform(0, S)
        fy = rng.uniform(0, S)
        r = rng.uniform(3.8, 5.8)
        ft = rng.choice(["daisy", "buttercup", "daisy"])

        def draw_flower(ox, oy, rad=r, ft=ft):
            draw.ellipse((ox - rad * 1.2, oy - rad * 0.7 + 2, ox + rad * 1.2, oy + rad * 1.1 + 2),
                         fill=(42, 110, 40, 100))
            pcol = (255, 252, 236, 230) if ft == "daisy" else (255, 230, 82, 230)
            ccol = (255, 196, 44, 245) if ft == "daisy" else (238, 146, 28, 245)
            for k in range(5):
                a = k * (2 * math.pi / 5)
                px, py = ox + math.cos(a) * rad * 0.85, oy + math.sin(a) * rad * 0.85
                draw.ellipse((px - rad * 0.55, py - rad * 0.55, px + rad * 0.55, py + rad * 0.55), fill=pcol)
            draw.ellipse((ox - rad * 0.48, oy - rad * 0.48, ox + rad * 0.48, oy + rad * 0.48), fill=ccol)

        draw_tiled(draw_flower, S, fx, fy, margin=22)

    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    img = img.resize((final_size, final_size), resample=Image.Resampling.LANCZOS)
    img.save(out_path, optimize=True)


# =====================================================================
# BIOME 2: ground_desert.png (Desert Outpost)
# =====================================================================
def make_ground_desert(out_path: str, final_size: int = 512):
    S = final_size * 2
    n_broad = periodic_noise(S, [(2, 0.55), (4, 0.30), (8, 0.15)], seed=211)
    n_warp = periodic_noise(S, [(3, 0.65), (6, 0.35)], seed=217)
    n_med = periodic_noise(S, [(6, 0.5), (14, 0.35), (28, 0.15)], seed=223)
    n_fine = periodic_noise(S, [(20, 0.6), (40, 0.4)], seed=237)

    ys, xs = np.mgrid[0:S, 0:S].astype(np.float64) / S
    # Organic hand-painted canyon wind ripples (warped so never mechanical!)
    phase = (xs * 3.0 + ys * 2.0) * 2.0 * math.pi + (n_broad - 0.5) * 6.2 + (n_warp - 0.5) * 3.2 + (n_med - 0.5) * 1.4
    ripple = 0.5 + 0.5 * np.sin(phase)
    ripple_crest = np.power(ripple, 1.7)

    c_shadow = rgb((198, 130, 68))
    c_mid = rgb((232, 174, 100))
    c_crest = rgb((250, 210, 140))

    base = blend_rgb(c_shadow, c_mid, np.clip(ripple * 0.72 + n_broad * 0.38, 0, 1))
    base = blend_rgb(base, c_crest, np.clip(ripple_crest * 0.58 + (n_fine - 0.5) * 0.16, 0, 1))

    # Crisp inlaid weathered sandstone flagstones peeking through drifting sand
    cid, edge_dist, _, cell_vals = toroidal_voronoi(S, n_pts=24, seed=251, jitter=0.58, warp_amp=0.028)
    burial = periodic_noise(S, [(3, 0.55), (6, 0.45)], seed=269)
    stone_region = np.clip((burial - 0.42) * 5.0, 0, 1)
    stone_region = stone_region * stone_region * (3 - 2 * stone_region)

    bevel = np.clip((edge_dist - 0.009) / 0.020, 0, 1)
    crack = 1.0 - np.clip(edge_dist / 0.011, 0, 1)

    bx = np.roll(bevel, -4, axis=1) - np.roll(bevel, 4, axis=1)
    by = np.roll(bevel, -4, axis=0) - np.roll(bevel, 4, axis=0)
    lit = np.clip(0.5 - (bx + by) * 1.35, 0, 1)

    c_var = cell_vals[cid]
    stone_col = blend_rgb(rgb((212, 144, 80)), rgb((236, 178, 110)), np.clip(c_var * 0.72 + n_med * 0.28, 0, 1))
    stone_col = blend_rgb(stone_col, rgb((254, 224, 166)), np.clip((lit - 0.5) * 2.0, 0, 1) * 0.72)
    stone_col = blend_rgb(stone_col, rgb((142, 80, 42)), np.clip((0.5 - lit) * 1.6, 0, 1) * 0.50)
    stone_col = blend_rgb(stone_col, rgb((128, 68, 36)), crack * 0.82)

    slab_alpha = stone_region * np.clip(bevel * 0.94 + crack * 0.75, 0, 1) * 0.78
    base = blend_rgb(base, stone_col, slab_alpha)

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    overlay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = random.Random(202)

    for _ in range(105):
        px, py = rng.uniform(0, S), rng.uniform(0, S)
        rx, ry = rng.uniform(4.5, 11.5), rng.uniform(3.5, 8.5)
        tone = rng.choice([(194, 120, 64), (222, 162, 96), (164, 96, 54), (244, 200, 134)])

        def draw_pebble(ox, oy, rx=rx, ry=ry, t=tone):
            draw.ellipse((ox - rx + 2, oy - ry + 3, ox + rx + 2, oy + ry + 3), fill=(138, 78, 38, 110))
            draw.ellipse((ox - rx, oy - ry, ox + rx, oy + ry), fill=(t[0], t[1], t[2], 230))
            draw.ellipse((ox - rx * 0.62, oy - ry * 0.68, ox + rx * 0.35, oy + ry * 0.14),
                         fill=(min(255, t[0] + 36), min(255, t[1] + 30), min(255, t[2] + 24), 175))

        draw_tiled(draw_pebble, S, px, py, margin=25)

    for _ in range(22):
        tx, ty = rng.uniform(0, S), rng.uniform(0, S)
        sc = rng.uniform(0.75, 1.2)

        def draw_scrub(ox, oy, sc=sc):
            draw.ellipse((ox - 10 * sc, oy - 2, ox + 10 * sc, oy + 6 * sc), fill=(148, 88, 44, 90))
            for ang_deg, h in [(-38, 14), (-12, 18), (16, 17), (40, 13)]:
                ang = math.radians(ang_deg)
                ex, ey = ox + math.sin(ang) * h * sc, oy - math.cos(ang) * h * sc
                draw.line((ox, oy + 1, ex, ey), fill=(148, 156, 68, 220), width=max(2, int(3.4 * sc)))
                draw.line((ox, oy, ex, ey - 1), fill=(202, 200, 100, 185), width=max(1, int(1.6 * sc)))

        draw_tiled(draw_scrub, S, tx, ty, margin=30)

    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    img = img.resize((final_size, final_size), resample=Image.Resampling.LANCZOS)
    img.save(out_path, optimize=True)


# =====================================================================
# BIOME 3: ground_snow.png (Frost Fortress)
# =====================================================================
def make_ground_snow(out_path: str, final_size: int = 512):
    S = final_size * 2
    n_broad = periodic_noise(S, [(2, 0.55), (4, 0.30), (8, 0.15)], seed=311)
    n_med = periodic_noise(S, [(6, 0.5), (14, 0.35), (28, 0.15)], seed=323)
    n_fine = periodic_noise(S, [(18, 0.6), (36, 0.4)], seed=337)

    ys, xs = np.mgrid[0:S, 0:S].astype(np.float64) / S
    drift = 0.5 + 0.5 * np.sin((xs * 2.0 - ys * 2.0) * 2.0 * math.pi + n_broad * 4.8 + n_med * 1.6)

    # Crisp icy glacier tundra base
    c_shade = rgb((166, 204, 236))
    c_snow = rgb((212, 234, 250))
    c_bright = rgb((238, 248, 255))

    base = blend_rgb(c_shade, c_snow, np.clip(drift * 0.62 + n_broad * 0.44, 0, 1))
    base = blend_rgb(base, c_bright, np.clip(np.power(drift, 1.8) * 0.55 + (n_med - 0.42) * 0.45, 0, 1))

    # Crisp beveled glacier ice flagstones peeking through swept snowbanks!
    cid, edge_dist, _, cell_vals = toroidal_voronoi(S, n_pts=22, seed=353, jitter=0.60, warp_amp=0.025)
    ice_patch = np.clip((periodic_noise(S, [(3, 0.60), (6, 0.40)], seed=373) - 0.44) * 4.8, 0, 1)
    ice_patch = ice_patch * ice_patch * (3 - 2 * ice_patch)

    bevel = np.clip((edge_dist - 0.008) / 0.020, 0, 1)
    seam = 1.0 - np.clip(edge_dist / 0.011, 0, 1)

    bx = np.roll(bevel, -4, axis=1) - np.roll(bevel, 4, axis=1)
    by = np.roll(bevel, -4, axis=0) - np.roll(bevel, 4, axis=0)
    lit = np.clip(0.5 - (bx + by) * 1.4, 0, 1)

    c_var = cell_vals[cid]
    ice_col = blend_rgb(rgb((108, 178, 226)), rgb((148, 210, 246)), np.clip(c_var * 0.7 + n_fine * 0.3, 0, 1))
    ice_col = blend_rgb(ice_col, rgb((230, 248, 255)), np.clip((lit - 0.48) * 2.2, 0, 1) * 0.72)
    ice_col = blend_rgb(ice_col, rgb((72, 134, 192)), np.clip((0.48 - lit) * 1.8, 0, 1) * 0.55)
    ice_col = blend_rgb(ice_col, rgb((64, 118, 178)), seam * 0.85)

    base = blend_rgb(base, ice_col, ice_patch * np.clip(bevel * 0.90 + seam * 0.82, 0, 1) * 0.80)

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    overlay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = random.Random(303)

    # Swept cartoon snowbank highlight crescents (organic, not round dots)
    for _ in range(42):
        px, py = rng.uniform(0, S), rng.uniform(0, S)
        rx, ry = rng.uniform(22, 48), rng.uniform(7, 14)

        def draw_drift(ox, oy, rx=rx, ry=ry):
            draw.ellipse((ox - rx + 2, oy - ry + 4, ox + rx + 2, oy + ry + 4), fill=(138, 182, 222, 68))
            draw.ellipse((ox - rx, oy - ry, ox + rx, oy + ry), fill=(236, 247, 255, 135))

        draw_tiled(draw_drift, S, px, py, margin=55)

    # Crisp icy pebbles
    for _ in range(52):
        px, py = rng.uniform(0, S), rng.uniform(0, S)
        r = rng.uniform(4.5, 9.5)

        def draw_ice_pebble(ox, oy, r=r):
            draw.ellipse((ox - r + 2, oy - r * 0.75 + 2, ox + r + 2, oy + r * 0.75 + 2), fill=(98, 144, 194, 115))
            draw.ellipse((ox - r, oy - r * 0.75, ox + r, oy + r * 0.75), fill=(134, 172, 208, 220))
            draw.ellipse((ox - r * 0.55, oy - r * 0.55, ox + r * 0.3, oy + r * 0.1), fill=(234, 248, 255, 210))

        draw_tiled(draw_ice_pebble, S, px, py, margin=20)

    # Crisp 4-point cartoon ice glints
    for _ in range(36):
        gx, gy = rng.uniform(0, S), rng.uniform(0, S)
        sz = rng.uniform(4.5, 8.0)

        def draw_sparkle(ox, oy, sz=sz):
            pts = [
                (ox, oy - sz), (ox + sz * 0.26, oy - sz * 0.26),
                (ox + sz, oy), (ox + sz * 0.26, oy + sz * 0.26),
                (ox, oy + sz), (ox - sz * 0.26, oy + sz * 0.26),
                (ox - sz, oy), (ox - sz * 0.26, oy - sz * 0.26),
            ]
            draw.polygon(pts, fill=(255, 255, 255, 205))

        draw_tiled(draw_sparkle, S, gx, gy, margin=16)

    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    img = img.resize((final_size, final_size), resample=Image.Resampling.LANCZOS)
    img.save(out_path, optimize=True)


# =====================================================================
# BIOME 4: ground_volcano.png (Iron Citadel / Boss Arena)
# =====================================================================
def make_ground_volcano(out_path: str, final_size: int = 512):
    S = final_size * 2
    n_med = periodic_noise(S, [(6, 0.55), (14, 0.30), (28, 0.15)], seed=423)
    n_fine = periodic_noise(S, [(20, 0.6), (40, 0.4)], seed=437)

    cid, edge_dist, _, cell_vals = toroidal_voronoi(S, n_pts=28, seed=457, jitter=0.55, warp_amp=0.030)
    bevel = np.clip((edge_dist - 0.011) / 0.022, 0, 1)
    crevice = 1.0 - np.clip(edge_dist / 0.013, 0, 1)

    bx = np.roll(bevel, -5, axis=1) - np.roll(bevel, 5, axis=1)
    by = np.roll(bevel, -5, axis=0) - np.roll(bevel, 5, axis=0)
    lit = np.clip(0.5 - (bx + by) * 1.35, 0, 1)

    c_var = cell_vals[cid]
    base = blend_rgb(rgb((46, 48, 66)), rgb((66, 70, 92)), np.clip(c_var * 0.62 + n_med * 0.38, 0, 1))
    base = blend_rgb(base, rgb((84, 86, 108)), np.clip((n_fine - 0.55) * 1.4, 0, 1) * 0.38)
    base = blend_rgb(base, rgb((112, 118, 146)), np.clip((lit - 0.54) * 2.2, 0, 1) * 0.72)
    base = blend_rgb(base, rgb((22, 20, 32)), np.clip((0.46 - lit) * 1.8, 0, 1) * 0.58)
    base = blend_rgb(base, rgb((20, 18, 28)), crevice * 0.92)

    # Subtle glowing molten magma cracks along select deep basalt seams
    magma_zone = np.clip((periodic_noise(S, [(3, 0.65), (6, 0.35)], seed=479) - 0.43) * 3.8, 0, 1)
    magma_zone = magma_zone * magma_zone * (3 - 2 * magma_zone)

    glow_wide = (1.0 - np.clip(edge_dist / 0.034, 0, 1)) ** 2.0 * magma_zone
    glow_core = (1.0 - np.clip(edge_dist / 0.012, 0, 1)) ** 1.55 * magma_zone

    base = blend_rgb(base, rgb((222, 66, 18)), np.clip(glow_wide * 0.72, 0, 1))
    base = blend_rgb(base, rgb((255, 144, 26)), np.clip(glow_core * 0.94, 0, 1))
    base = blend_rgb(base, rgb((255, 232, 112)), np.clip((glow_core - 0.52) * 2.2, 0, 1) * 0.88)

    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), mode="RGB")
    overlay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    rng = random.Random(404)

    for _ in range(68):
        px, py = rng.uniform(0, S), rng.uniform(0, S)
        rx, ry = rng.uniform(4, 10), rng.uniform(3, 7)

        def draw_chip(ox, oy, rx=rx, ry=ry):
            draw.ellipse((ox - rx + 2, oy - ry + 2, ox + rx + 2, oy + ry + 2), fill=(18, 18, 28, 120))
            draw.ellipse((ox - rx, oy - ry, ox + rx, oy + ry), fill=(78, 82, 106, 200))
            draw.ellipse((ox - rx * 0.55, oy - ry * 0.55, ox + rx * 0.25, oy + ry * 0.1), fill=(120, 126, 154, 165))

        draw_tiled(draw_chip, S, px, py, margin=20)

    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    img = img.resize((final_size, final_size), resample=Image.Resampling.LANCZOS)
    img.save(out_path, optimize=True)


# =====================================================================
# STYLIZED HAND-PAINTED PROP TEXTURES (Embedded into Env GLBs)
# =====================================================================
def make_wood_crate_tex(out_path: str, size: int = 256):
    S = size * 2
    img = Image.new("RGB", (S, S), (186, 126, 62))
    draw = ImageDraw.Draw(img)
    rng = random.Random(501)
    n_planks = 4
    ph = S // n_planks
    plank_colors = [(202, 140, 68), (184, 122, 58), (210, 148, 74), (178, 116, 54)]
    for i in range(n_planks):
        y0, y1 = i * ph, (i + 1) * ph
        c = plank_colors[i]
        draw.rectangle((0, y0, S, y1), fill=c)
        draw.rectangle((0, y0 + 4, S, y0 + 11), fill=(min(255, c[0] + 28), min(255, c[1] + 24), min(255, c[2] + 18)))
        draw.rectangle((0, y1 - 10, S, y1 - 4), fill=(max(0, c[0] - 28), max(0, c[1] - 24), max(0, c[2] - 18)))
        for g in range(9):
            gy = y0 + rng.uniform(12, ph - 14)
            col_g = (max(0, c[0] - 24), max(0, c[1] - 22), max(0, c[2] - 16)) if g % 2 == 0 else (min(255, c[0] + 18), min(255, c[1] + 16), min(255, c[2] + 12))
            phase, amp = rng.uniform(0, 6.28), rng.uniform(2.0, 5.5)
            pts = [(x, gy + math.sin(x * 0.018 + phase) * amp) for x in range(0, S + 16, 16)]
            draw.line(pts, fill=col_g, width=rng.randint(2, 5))
        draw.rectangle((0, y0, S, y0 + 4), fill=(92, 52, 22))
        draw.rectangle((0, y1 - 4, S, y1), fill=(92, 52, 22))

    arr = np.asarray(img, dtype=np.float32)
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32) / S
    edge_d = np.minimum(np.minimum(xs, 1.0 - xs), np.minimum(ys, 1.0 - ys))
    arr *= np.clip(edge_d / 0.14, 0.58, 1.0)[..., None]
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")

    draw = ImageDraw.Draw(img, "RGBA")
    cx, cy = S / 2.0, S / 2.0
    r_out, r_in = S * 0.21, S * 0.09
    pts = [(cx + math.cos(-math.pi / 2 + k * math.pi / 5) * (r_out if k % 2 == 0 else r_in),
            cy + math.sin(-math.pi / 2 + k * math.pi / 5) * (r_out if k % 2 == 0 else r_in)) for k in range(10)]
    draw.polygon(pts, fill=(254, 236, 170, 185))
    draw.ellipse((cx - S * 0.28, cy - S * 0.28, cx + S * 0.28, cy + S * 0.28),
                 outline=(254, 236, 170, 165), width=10)
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def make_hazard_stripes_tex(out_path: str, size: int = 256):
    S = size * 2
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32) / S
    is_yellow = ((xs * 6.0 + ys * 6.0) % 1.0) < 0.52
    arr = np.where(is_yellow[..., None], np.array([252, 200, 32], np.float32), np.array([34, 38, 48], np.float32))
    arr *= (0.85 + 0.18 * (1.0 - ys))[..., None]
    arr[ys < 0.09] *= 0.55
    arr[ys > 0.91] *= 0.55
    arr[(ys >= 0.09) & (ys < 0.13)] = np.minimum(255, arr[(ys >= 0.09) & (ys < 0.13)] + 28)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    for rx in range(32, S, 64):
        for ry in (22, S - 22):
            draw.ellipse((rx - 8, ry - 8, rx + 8, ry + 8), fill=(18, 22, 28))
            draw.ellipse((rx - 6, ry - 6, rx + 6, ry + 6), fill=(112, 124, 142))
            draw.ellipse((rx - 4, ry - 5, rx + 1, ry - 1), fill=(195, 210, 228))
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def make_barrel_explosive_tex(out_path: str, width: int = 512, height: int = 256):
    W, H = width * 2, height * 2
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    u, v = xs / W, ys / H
    c_top = np.array([242, 54, 48], np.float32)
    c_mid = np.array([220, 34, 34], np.float32)
    c_bot = np.array([154, 20, 26], np.float32)
    arr = np.where((v < 0.5)[..., None],
                   c_top * (1 - v[..., None] * 2) + c_mid * (v[..., None] * 2),
                   c_mid * (2 - v[..., None] * 2) + c_bot * (v[..., None] * 2 - 1))
    for rib_v in (0.29, 0.71):
        arr *= np.clip(np.abs(v - rib_v) / 0.045, 0.72, 1.0)[..., None]
    arr[(v >= 0.34) & (v <= 0.66)] = np.array([255, 214, 38], np.float32)
    in_border = ((v >= 0.315) & (v < 0.355)) | ((v > 0.645) & (v <= 0.685))
    chev = ((u * 20.0 + v * 10.0) % 1.0) < 0.5
    arr[in_border & chev] = np.array([30, 30, 36], np.float32)
    arr[in_border & (~chev)] = np.array([255, 208, 32], np.float32)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    for cx_frac in (0.25, 0.75):
        cx, cy, r = cx_frac * W, 0.50 * H, H * 0.138
        draw.polygon([(cx, cy - r * 1.05), (cx + r * 1.08, cy + r * 0.85), (cx - r * 1.08, cy + r * 0.85)], fill=(28, 28, 34))
        draw.polygon([(cx, cy - r * 0.78), (cx + r * 0.80, cy + r * 0.66), (cx - r * 0.80, cy + r * 0.66)], fill=(255, 218, 42))
        draw.polygon([
            (cx, cy - r * 0.46), (cx + r * 0.20, cy - r * 0.08), (cx + r * 0.36, cy + r * 0.18),
            (cx + r * 0.24, cy + r * 0.50), (cx, cy + r * 0.56), (cx - r * 0.26, cy + r * 0.48),
            (cx - r * 0.36, cy + r * 0.16), (cx - r * 0.18, cy - r * 0.10),
        ], fill=(224, 42, 24))
        draw.polygon([
            (cx, cy - r * 0.08), (cx + r * 0.16, cy + r * 0.28),
            (cx, cy + r * 0.46), (cx - r * 0.16, cy + r * 0.28),
        ], fill=(255, 244, 154))
        for side in (-1, 1):
            bx = cx + side * r * 1.72
            draw.rounded_rectangle((bx - 12, cy - 32, bx + 12, cy + 8), radius=6, fill=(32, 32, 38))
            draw.ellipse((bx - 11, cy + 16, bx + 11, cy + 38), fill=(32, 32, 38))
    img.resize((width, height), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def make_brick_wall_tex(out_path: str, size: int = 256):
    S = size * 2
    img = Image.new("RGB", (S, S), (208, 196, 176))
    draw = ImageDraw.Draw(img)
    rng = random.Random(601)
    rows, cols = 6, 4
    rh, cw, gap = S // rows, S // cols, 8
    palette = [(200, 94, 62), (214, 106, 70), (186, 84, 56), (208, 114, 76), (180, 88, 62)]
    for r in range(rows):
        offset = (cw // 2) if (r % 2 == 1) else 0
        for c in range(-1, cols + 1):
            x0, y0 = c * cw + offset + gap // 2, r * rh + gap // 2
            x1, y1 = x0 + cw - gap, y0 + rh - gap
            bc = rng.choice(palette)
            draw.rounded_rectangle((x0, y0, x1, y1), radius=8,
                                   fill=(max(0, bc[0] - 34), max(0, bc[1] - 24), max(0, bc[2] - 18)))
            draw.rounded_rectangle((x0, y0, x1 - 4, y1 - 5), radius=7, fill=bc)
            draw.rounded_rectangle((x0 + 4, y0 + 4, x1 - 10, y0 + 16), radius=4,
                                   fill=(min(255, bc[0] + 32), min(255, bc[1] + 28), min(255, bc[2] + 22)))
    arr = np.asarray(img, dtype=np.float32)
    ys = np.linspace(0, 1, S)[:, None, None]
    arr *= np.where(ys > 0.72, 1.0 - (ys - 0.72) * 0.75, 1.0)
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB").resize(
        (size, size), Image.Resampling.LANCZOS
    ).save(out_path, optimize=True)


def make_burlap_tex(out_path: str, size: int = 256):
    S = size * 2
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32)
    weave = 0.5 * (0.5 + 0.5 * np.sin(xs * 0.55)) + 0.5 * (0.5 + 0.5 * np.sin(ys * 0.55))
    fold = 0.5 + 0.5 * np.sin(xs * 0.03 + np.sin(ys * 0.025) * 2.0)
    c_a, c_b = np.array([196, 162, 108], np.float32), np.array([228, 198, 142], np.float32)
    t = weave[..., None] * 0.45 + fold[..., None] * 0.35
    arr = c_a * (1 - t) + c_b * t
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    for y_seam in (28, S - 28):
        for x in range(8, S, 24):
            draw.line((x, y_seam, x + 12, y_seam), fill=(112, 82, 46), width=4)
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def make_steel_plate_tex(out_path: str, size: int = 256):
    S = size * 2
    ys, xs = np.mgrid[0:S, 0:S].astype(np.float32) / S
    arr = np.array([128, 150, 178], np.float32) * (1 - ys[..., None]) + np.array([76, 94, 118], np.float32) * ys[..., None]
    arr += ((np.sin(ys * 90.0) * 0.5 + 0.5) * 8.0)[..., None]
    edge_d = np.minimum(np.minimum(xs, 1.0 - xs), np.minimum(ys, 1.0 - ys))
    arr[edge_d < 0.03] *= 0.52
    arr[(edge_d >= 0.03) & (edge_d < 0.055)] = np.minimum(255, arr[(edge_d >= 0.03) & (edge_d < 0.055)] + 30)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(img)
    for bx in (42, S - 42):
        for by in (42, S - 42):
            draw.ellipse((bx - 14, by - 14, bx + 14, by + 14), fill=(42, 52, 66))
            draw.ellipse((bx - 10, by - 10, bx + 10, by + 10), fill=(142, 162, 188))
            draw.ellipse((bx - 7, by - 8, bx + 2, by - 1), fill=(214, 228, 245))
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def make_flag_banner_tex(out_path: str, size: int = 256):
    S = size * 2
    img = Image.new("RGB", (S, S), (28, 122, 236))
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, S, S), fill=(30, 118, 232))
    draw.rectangle((0, int(S * 0.14), S, int(S * 0.24)), fill=(68, 178, 255))
    draw.rectangle((0, int(S * 0.76), S, int(S * 0.86)), fill=(68, 178, 255))
    draw.rectangle((0, 0, S, int(S * 0.09)), fill=(255, 206, 42))
    draw.rectangle((0, int(S * 0.91), S, S), fill=(255, 206, 42))
    cx, cy = S * 0.45, S * 0.50
    for sc, col in [(1.14, (22, 54, 128)), (1.0, (255, 214, 48)), (0.72, (255, 242, 142))]:
        r_out, r_in = S * 0.24 * sc, S * 0.105 * sc
        pts = [(cx + math.cos(-math.pi / 2 + k * math.pi / 5) * (r_out if k % 2 == 0 else r_in),
                cy + math.sin(-math.pi / 2 + k * math.pi / 5) * (r_out if k % 2 == 0 else r_in)) for k in range(10)]
        draw.polygon(pts, fill=col)
    img.resize((size, size), Image.Resampling.LANCZOS).save(out_path, optimize=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--biome-dir", required=True)
    parser.add_argument("--prop-dir", required=True)
    parser.add_argument("--biome-size", type=int, default=512)
    args = parser.parse_args()

    os.makedirs(args.biome_dir, exist_ok=True)
    os.makedirs(args.prop_dir, exist_ok=True)

    biome_jobs = [
        ("ground_meadow.png", make_ground_meadow),
        ("ground_desert.png", make_ground_desert),
        ("ground_snow.png", make_ground_snow),
        ("ground_volcano.png", make_ground_volcano),
    ]
    for fname, fn in biome_jobs:
        p = os.path.join(args.biome_dir, fname)
        fn(p, final_size=args.biome_size)
        print(f"[BIOME] {fname}: {os.path.getsize(p)/1024:.1f} KB")

    prop_jobs = [
        ("prop_wood_crate.png", make_wood_crate_tex),
        ("prop_hazard_stripes.png", make_hazard_stripes_tex),
        ("prop_barrel_red.png", make_barrel_explosive_tex),
        ("prop_brick_wall.png", make_brick_wall_tex),
        ("prop_burlap_sandbag.png", make_burlap_tex),
        ("prop_steel_plate.png", make_steel_plate_tex),
        ("prop_flag_banner.png", make_flag_banner_tex),
    ]
    for fname, fn in prop_jobs:
        p = os.path.join(args.prop_dir, fname)
        fn(p)
        print(f"[PROP_TEX] {fname}: {os.path.getsize(p)/1024:.1f} KB")


if __name__ == "__main__":
    main()
