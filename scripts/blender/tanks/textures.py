"""
Procedural hand-painted-style stylized cartoon texture generator for tank-battle-3d.
Produces vibrant, Supercell / Brawl Stars / Nintendo-inspired seamless armor plates
with painted AO bevels, rivets, subtle painterly brush wear, dark steel panels,
engine vent grilles, hazard chevrons, track treads, and pickup decals.

Run with system Python (requires Pillow):
    python scripts/blender/tanks/textures.py [output_dir]
"""
from __future__ import annotations

import math
import os
import sys
from typing import Tuple
from PIL import Image, ImageDraw, ImageFilter

Color = Tuple[int, int, int]


def lerp_color(a: Color, b: Color, t: float) -> Color:
    t = max(0.0, min(1.0, t))
    return (
        int(a[0] + (b[0] - a[0]) * t),
        int(a[1] + (b[1] - a[1]) * t),
        int(a[2] + (b[2] - a[2]) * t),
    )


def clamp_color(r: float, g: float, b: float) -> Color:
    return (
        max(0, min(255, int(r))),
        max(0, min(255, int(g))),
        max(0, min(255, int(b))),
    )


def scale_color(c: Color, factor: float) -> Color:
    return clamp_color(c[0] * factor, c[1] * factor, c[2] * factor)


def draw_rivet(draw: ImageDraw.ImageDraw, cx: int, cy: int, r: int, base: Color) -> None:
    """Chunky stylized cartoon rivet with AO recess, shaded cap, and glossy specular dot."""
    ao = scale_color(base, 0.36)
    ring = scale_color(base, 0.62)
    body = lerp_color(base, (255, 255, 255), 0.16)
    hi = lerp_color(base, (255, 255, 255), 0.78)
    draw.ellipse((cx - r - 2, cy - r - 1, cx + r + 2, cy + r + 3), fill=ao)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=body, outline=ring, width=2)
    hr = max(2, r // 2)
    draw.ellipse((cx - r + 2, cy - r + 1, cx - r + 2 + hr, cy - r + 1 + hr), fill=hi)


def draw_panel_box(
    draw: ImageDraw.ImageDraw,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    base: Color,
    seam_w: int = 4,
    rivets: bool = True,
    rivet_r: int = 6,
    inset: int = 20,
) -> None:
    """Stylized hand-painted armor plate with subtle inner AO band, comic seam, edge highlight, and corner rivets."""
    seam = scale_color(base, 0.32)
    ao_soft = scale_color(base, 0.78)
    hi = lerp_color(base, (255, 255, 255), 0.38)
    sh = scale_color(base, 0.66)

    # Soft painted inner bevel shading (AO near edges)
    draw.rectangle((x0 + 4, y0 + 4, x1 - 4, y1 - 4), outline=ao_soft, width=8)
    # Crisp sunlit upper-left bevel catchlight
    draw.line([(x0 + seam_w + 1, y0 + seam_w + 2), (x1 - seam_w - 1, y0 + seam_w + 2)], fill=hi, width=4)
    draw.line([(x0 + seam_w + 2, y0 + seam_w + 1), (x0 + seam_w + 2, y1 - seam_w - 1)], fill=hi, width=3)
    # Lower-right shadow lip
    draw.line([(x0 + seam_w + 1, y1 - seam_w - 2), (x1 - seam_w - 1, y1 - seam_w - 2)], fill=sh, width=4)
    draw.line([(x1 - seam_w - 2, y0 + seam_w + 1), (x1 - seam_w - 2, y1 - seam_w - 1)], fill=sh, width=3)
    # Crisp dark comic seam
    draw.rectangle((x0, y0, x1, y1), outline=seam, width=seam_w)

    if rivets:
        pts = [
            (x0 + inset, y0 + inset),
            (x1 - inset, y0 + inset),
            (x0 + inset, y1 - inset),
            (x1 - inset, y1 - inset),
        ]
        if (x1 - x0) >= 200:
            mx = (x0 + x1) // 2
            pts.extend([(mx, y0 + inset), (mx, y1 - inset)])
        if (y1 - y0) >= 200:
            my = (y0 + y1) // 2
            pts.extend([(x0 + inset, my), (x1 - inset, my)])
        for rx, ry in pts:
            draw_rivet(draw, rx, ry, rivet_r, base)


def make_gradient_bg(size: int, top: Color, bottom: Color, seamless: bool = True) -> Image.Image:
    """Rich painterly gradient with subtle tileable diagonal sheen."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        # Seamless smooth vertical wave if tileable, else clean top-to-bottom
        if seamless:
            t = 0.5 - 0.5 * math.cos((y / size) * math.pi * 2.0)
            t = 0.18 + 0.64 * t
        else:
            t = y / max(1, size - 1)
        c = lerp_color(top, bottom, t)
        for x in range(size):
            sh = 0.04 * math.sin(((x + y * 0.5) / size) * math.pi * 4.0)
            px[x, y] = scale_color(c, 1.0 + sh)
    return img


def draw_hazard_band(
    img: Image.Image,
    y0: int,
    y1: int,
    c1: Color,
    c2: Color,
    stripe_w: int = 32,
) -> None:
    """Bold cartoon diagonal warning chevrons."""
    w, _ = img.size
    band_h = y1 - y0
    band = Image.new("RGB", (w, band_h), c1)
    d = ImageDraw.Draw(band)
    for x in range(-band_h - stripe_w * 2, w + band_h + stripe_w * 2, stripe_w * 2):
        poly = [
            (x, band_h),
            (x + stripe_w, band_h),
            (x + stripe_w + band_h, 0),
            (x + band_h, 0),
        ]
        d.polygon(poly, fill=c2)
    # Subtle painterly highlight along stripe centers
    d.line([(0, 2), (w, 2)], fill=(22, 24, 30), width=4)
    d.line([(0, band_h - 3), (w, band_h - 3)], fill=(22, 24, 30), width=4)
    img.paste(band, (0, y0))


def draw_star(
    draw: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    r_outer: float,
    r_inner: float,
    fill: Color,
    outline: Color,
) -> None:
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * (math.pi / 5)
        r = r_outer if i % 2 == 0 else r_inner
        pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
    draw.polygon(pts, fill=fill, outline=outline)


def add_painterly_wear(draw: ImageDraw.ImageDraw, size: int, base: Color, seed: int = 1) -> None:
    """Crisp stylized painted brush specular dashes & subtle edge chip accents."""
    hi = lerp_color(base, (255, 255, 255), 0.42)
    sh = scale_color(base, 0.56)
    for i in range(16):
        x = int(((i * 97 + seed * 53) % 82 + 9) / 100 * size)
        y = int(((i * 61 + seed * 29) % 82 + 9) / 100 * size)
        ln = 12 + ((i * 31 + seed * 17) % 22)
        draw.line([(x, y), (x + ln, y - 4)], fill=hi, width=2)
        draw.line([(x, y + 3), (x + ln, y - 1)], fill=sh, width=1)


def save_png(img: Image.Image, path: str, colors: int = 96) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    q = img.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    q.save(path, format="PNG", optimize=True)


def make_armor_texture(
    path: str,
    top_col: Color,
    bot_col: Color,
    accent_col: Color,
    pattern: str = "hero",
    seed: int = 1,
    size: int = 512,
) -> None:
    """Seamless stylized painted armor plate texture (4 balanced beveled panels + subtle faction motif)."""
    img = make_gradient_bg(size, top_col, bot_col, seamless=True)
    draw = ImageDraw.Draw(img)
    mid_col = lerp_color(top_col, bot_col, 0.5)

    # Subtle diagonal faction camo/speed shapes BEFORE panel seams so panels stay crisp!
    if pattern == "sniper":
        # Angular stealth geometric polygons
        c_dark = scale_color(mid_col, 0.76)
        c_light = lerp_color(top_col, (220, 210, 255), 0.22)
        draw.polygon([(20, 30), (190, 20), (110, 195)], fill=c_dark)
        draw.polygon([(285, 275), (485, 290), (390, 470)], fill=c_dark)
        draw.polygon([(300, 45), (475, 110), (355, 215)], fill=c_light)
        draw.polygon([(45, 310), (215, 360), (105, 480)], fill=c_light)
    elif pattern == "scout":
        # Dynamic subtle lighter amber speed-slash bands
        c_hi = lerp_color(top_col, (255, 240, 150), 0.28)
        draw.polygon([(0, 120), (180, 0), (245, 0), (0, 165)], fill=c_hi)
        draw.polygon([(256, 376), (436, 256), (501, 256), (256, 421)], fill=c_hi)
    elif pattern == "boss":
        # Dark royal warplate subtle crimson diagonal bevel bands
        c_cr = scale_color((185, 28, 36), 0.85)
        draw.polygon([(24, 24), (110, 24), (24, 110)], fill=c_cr)
        draw.polygon([(280, 280), (366, 280), (280, 366)], fill=c_cr)

    # Crisp 2x2 riveted cartoon armor plate grid (seamless at edges!)
    draw_panel_box(draw, 4, 4, 252, 252, top_col, seam_w=4, rivet_r=6, inset=20)
    draw_panel_box(draw, 256, 4, 508, 252, mid_col, seam_w=4, rivet_r=6, inset=20)
    draw_panel_box(draw, 4, 256, 252, 508, mid_col, seam_w=4, rivet_r=6, inset=20)
    draw_panel_box(draw, 256, 256, 508, 508, bot_col, seam_w=4, rivet_r=6, inset=20)

    # Extra chunky corner cross-bolts for Heavy & Boss
    if pattern in ("heavy", "boss"):
        bolt_c = (245, 198, 42) if pattern == "boss" else (112, 126, 148)
        for bx, by in [(128, 128), (384, 384)]:
            draw.rounded_rectangle((bx - 24, by - 10, bx + 24, by + 10), radius=4,
                                   fill=scale_color(mid_col, 0.72), outline=scale_color(mid_col, 0.34), width=2)
            draw_rivet(draw, bx - 12, by, 5, bolt_c)
            draw_rivet(draw, bx + 12, by, 5, bolt_c)

    add_painterly_wear(draw, size, mid_col, seed=seed)
    save_png(img, path, colors=80)


def make_steel_texture(path: str, base: Color = (72, 84, 102), size: int = 256) -> None:
    """Clean stylized brushed gunmetal/steel texture with subtle panel bands and rivets."""
    top = lerp_color(base, (220, 235, 255), 0.24)
    bot = scale_color(base, 0.72)
    img = make_gradient_bg(size, top, bot, seamless=True)
    draw = ImageDraw.Draw(img)
    draw_panel_box(draw, 4, 4, size - 4, size // 2 - 2, base, seam_w=3, rivet_r=4, inset=14)
    draw_panel_box(draw, 4, size // 2 + 2, size - 4, size - 4, bot, seam_w=3, rivet_r=4, inset=14)
    add_painterly_wear(draw, size, base, seed=11)
    save_png(img, path, colors=64)


def make_grill_texture(path: str, size: int = 256) -> None:
    """Stylized cartoon louvered engine vent grille with deep AO slats."""
    img = Image.new("RGB", (size, size), (44, 52, 64))
    draw = ImageDraw.Draw(img)
    draw.rectangle((6, 6, size - 6, size - 6), outline=(22, 26, 34), width=6)
    slats = 7
    margin = 20
    step = (size - margin * 2) // slats
    for i in range(slats):
        y0 = margin + i * step
        y1 = y0 + step - 8
        draw.rounded_rectangle((margin, y0, size - margin, y1), radius=4, fill=(14, 18, 24))
        draw.line([(margin + 4, y1 + 2), (size - margin - 4, y1 + 2)], fill=(98, 112, 134), width=3)
    save_png(img, path, colors=32)


def make_track_texture(path: str, size: int = 256) -> None:
    """Seamless tileable tank tread rubber & steel cleat texture (tiles along V)."""
    img = Image.new("RGB", (size, size), (30, 34, 42))
    draw = ImageDraw.Draw(img)
    grooves = 8
    step = size // grooves
    for i in range(grooves):
        y0 = i * step
        y1 = y0 + step
        draw.rectangle((0, y0, size, y0 + 6), fill=(16, 18, 24))
        pad_col = (56, 62, 74)
        pad_hi = (92, 102, 118)
        pad_sh = (24, 28, 36)
        for px0, px1 in [(14, size // 2 - 14), (size // 2 + 14, size - 14)]:
            draw.rounded_rectangle((px0, y0 + 7, px1, y1 - 5), radius=5, fill=pad_col, outline=pad_sh, width=2)
            draw.line([(px0 + 4, y0 + 9), (px1 - 4, y0 + 9)], fill=pad_hi, width=3)
        draw.rectangle((size // 2 - 10, y0 + 6, size // 2 + 10, y1 - 4), fill=(104, 116, 134), outline=(20, 22, 28), width=2)
        draw.line([(size // 2 - 6, y0 + 10), (size // 2 + 6, y0 + 10)], fill=(165, 178, 198), width=2)
        draw.rectangle((2, y0 + 10, 11, y1 - 8), fill=(112, 122, 138))
        draw.rectangle((size - 11, y0 + 10, size - 2, y1 - 8), fill=(112, 122, 138))
    save_png(img, path, colors=48)


def make_hazard_texture(path: str, c1: Color = (250, 204, 21), c2: Color = (28, 30, 38), size: int = 256) -> None:
    img = Image.new("RGB", (size, size), c1)
    draw_hazard_band(img, 0, size, c1, c2, stripe_w=32)
    save_png(img, path, colors=32)


def make_medkit_texture(path: str, size: int = 256) -> None:
    img = make_gradient_bg(size, (254, 255, 255), (218, 234, 244), seamless=False)
    draw = ImageDraw.Draw(img)
    draw_panel_box(draw, 8, 8, size - 8, size - 8, (238, 246, 252), seam_w=4, rivet_r=5, inset=18)
    cx, cy = size // 2, size // 2
    draw.ellipse((cx - 72, cy - 72, cx + 72, cy + 72), fill=(22, 204, 108), outline=(12, 116, 62), width=6)
    draw.rounded_rectangle((cx - 18, cy - 48, cx + 18, cy + 48), radius=6, fill=(255, 255, 255))
    draw.rounded_rectangle((cx - 48, cy - 18, cx + 48, cy + 18), radius=6, fill=(255, 255, 255))
    save_png(img, path, colors=48)


def make_ammo_texture(path: str, size: int = 256) -> None:
    img = make_gradient_bg(size, (255, 220, 74), (232, 144, 16), seamless=False)
    draw = ImageDraw.Draw(img)
    draw_panel_box(draw, 8, 8, size - 8, size - 8, (248, 188, 38), seam_w=5, rivet_r=6, inset=20)
    cx, cy = size // 2, size // 2
    draw.ellipse((cx - 64, cy - 64, cx + 64, cy + 64), fill=(48, 34, 18), outline=(255, 242, 152), width=5)
    draw_star(draw, cx, cy, 46, 20, (255, 236, 92), (166, 92, 8))
    save_png(img, path, colors=48)


def generate_all_textures(out_dir: str) -> dict[str, str]:
    os.makedirs(out_dir, exist_ok=True)
    paths: dict[str, str] = {}

    specs = [
        ("armor_player", (56, 138, 255), (24, 78, 206), (56, 218, 255), "hero", 1),
        ("armor_scout", (255, 152, 44), (228, 82, 16), (255, 216, 52), "scout", 2),
        ("armor_heavy", (234, 54, 58), (150, 22, 30), (245, 184, 34), "heavy", 3),
        ("armor_sniper", (148, 80, 250), (76, 40, 162), (34, 236, 255), "sniper", 4),
        ("armor_boss", (56, 48, 80), (24, 20, 40), (251, 191, 36), "boss", 5),
    ]
    for name, top_c, bot_c, acc_c, pat, seed in specs:
        p = os.path.join(out_dir, f"{name}.png")
        make_armor_texture(p, top_c, bot_c, acc_c, pattern=pat, seed=seed)
        paths[name] = p

    steel_p = os.path.join(out_dir, "steel_dark.png")
    make_steel_texture(steel_p, (74, 88, 108))
    paths["steel_dark"] = steel_p

    steel_crimson_p = os.path.join(out_dir, "steel_crimson.png")
    make_steel_texture(steel_crimson_p, (186, 36, 44))
    paths["steel_crimson"] = steel_crimson_p

    grill_p = os.path.join(out_dir, "grill_vent.png")
    make_grill_texture(grill_p)
    paths["grill_vent"] = grill_p

    track_p = os.path.join(out_dir, "track_tread.png")
    make_track_texture(track_p)
    paths["track_tread"] = track_p

    haz_p = os.path.join(out_dir, "hazard_stripes.png")
    make_hazard_texture(haz_p)
    paths["hazard_stripes"] = haz_p

    med_p = os.path.join(out_dir, "pickup_medkit.png")
    make_medkit_texture(med_p)
    paths["pickup_medkit"] = med_p

    ammo_p = os.path.join(out_dir, "pickup_ammo.png")
    make_ammo_texture(ammo_p)
    paths["pickup_ammo"] = ammo_p

    return paths


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "_tex_cache")
    res = generate_all_textures(target)
    total_kb = sum(os.path.getsize(p) for p in res.values()) / 1024.0
    print(f"Generated {len(res)} cartoon textures in {target} (total {total_kb:.1f} KB)")
    for k, p in res.items():
        print(f"  {k}: {os.path.getsize(p)/1024.0:.1f} KB -> {p}")
