"""
Stylized cartoon 3D tank builders (Brawl Stars / Supercell / Nintendo Wii Play Tanks aesthetic)
for tank-battle-3d.

Every tank produces strictly named objects in the active Blender scene:
  - hull
  - tracks_l  (+X left side in Three.js Y-up, +Z forward)
  - tracks_r  (-X right side in Three.js Y-up, +Z forward)
  - turret    (pivoted at turret ring center so turret.rotation.y aims cleanly)
      - barrel  (child of turret, pivoted at mantlet so barrel.position.z -= recoil works)
          - muzzle  (Empty child of barrel at exact barrel tip facing +Z)
          (+ optional muzzle_l / muzzle_r for twin-barrel tanks)
"""
from __future__ import annotations

import math
import os
from typing import Dict, Tuple

import bpy
from tanks.geom import (
    MeshBuilder,
    hex_rgb,
    hex_rgba,
    make_empty,
    make_pbr_material,
)


def _tex(tex_dir: str, name: str) -> str:
    return os.path.join(tex_dir, f"{name}.png")


def _shared_mats(tex_dir: str) -> Dict[str, bpy.types.Material]:
    return {
        "steel": make_pbr_material("mat_steel_dark", hex_rgba("#4A586C"), metallic=0.58, roughness=0.40, tex_path=_tex(tex_dir, "steel_dark")),
        "steel_bright": make_pbr_material("mat_steel_bright", hex_rgba("#B8C6D8"), metallic=0.72, roughness=0.30),
        "dark_bore": make_pbr_material("mat_dark_bore", hex_rgba("#12151C"), metallic=0.15, roughness=0.85),
        "tread": make_pbr_material("mat_track_tread", hex_rgba("#2B303A"), metallic=0.10, roughness=0.76, tex_path=_tex(tex_dir, "track_tread")),
        "tire": make_pbr_material("mat_tire_rubber", hex_rgba("#22262E"), metallic=0.05, roughness=0.82),
        "hazard": make_pbr_material("mat_hazard", hex_rgba("#FACC15"), metallic=0.12, roughness=0.42, tex_path=_tex(tex_dir, "hazard_stripes")),
        "grill": make_pbr_material("mat_engine_grill", hex_rgba("#2D3542"), metallic=0.45, roughness=0.50, tex_path=_tex(tex_dir, "grill_vent")),
        "gold": make_pbr_material("mat_gold_badge", hex_rgba("#FFD23F"), metallic=0.78, roughness=0.26, emission=hex_rgb("#FFB800"), emission_strength=0.18),
        "white_trim": make_pbr_material("mat_white_trim", hex_rgba("#F4F8FF"), metallic=0.10, roughness=0.34),
        "headlight": make_pbr_material("mat_headlight", hex_rgba("#FFF7C2"), metallic=0.05, roughness=0.20, emission=hex_rgb("#FFE57A"), emission_strength=1.8),
        "glow_red": make_pbr_material("mat_glow_red", hex_rgba("#FF4252"), metallic=0.08, roughness=0.22, emission=hex_rgb("#FF2A3E"), emission_strength=2.1),
        "glow_cyan": make_pbr_material("mat_glow_cyan", hex_rgba("#38E8FF"), metallic=0.08, roughness=0.20, emission=hex_rgb("#1CD8FF"), emission_strength=2.2),
        "glow_orange": make_pbr_material("mat_glow_orange", hex_rgba("#FF7A1A"), metallic=0.08, roughness=0.22, emission=hex_rgb("#FF5500"), emission_strength=2.4),
        "glow_amber": make_pbr_material("mat_glow_amber", hex_rgba("#FFCC29"), metallic=0.08, roughness=0.22, emission=hex_rgb("#FFB000"), emission_strength=1.9),
    }


def _add_cartoon_cannon(
    mb: MeshBuilder,
    x_off: float,
    y_pos: float,
    z_start: float,
    length: float,
    base_r: float,
    tip_r: float,
    barrel_mat: bpy.types.Material,
    accent_mat: bpy.types.Material,
    steel_mat: bpy.types.Material,
    bore_mat: bpy.types.Material,
    muzzle_scale: float = 1.48,
    band_at: float = 0.52,
) -> None:
    """Chunky cartoon stepped cannon tube with recoil jacket, painted stripe band, flared muzzle & hollowed bore."""
    z0 = z_start
    z_sleeve = z0 + length * 0.30
    z_band0 = z0 + length * (band_at - 0.06)
    z_band1 = z0 + length * (band_at + 0.06)
    z_neck = z0 + length * 0.84
    z_tip = z0 + length

    # Recoil jacket sleeve near breech
    sleeve_prof = [
        (z0 - 0.04, base_r * 1.15),
        (z0, base_r * 1.38),
        (z_sleeve - 0.03, base_r * 1.32),
        (z_sleeve, base_r * 1.05),
    ]
    mb.add_lathe((x_off, y_pos, 0.0), sleeve_prof, steel_mat, axis="Z", segments=18)

    # Main tapered tube
    tube_prof = [
        (z_sleeve - 0.02, base_r),
        (z_neck, tip_r),
    ]
    mb.add_lathe((x_off, y_pos, 0.0), tube_prof, barrel_mat, axis="Z", segments=18)

    # Painted cartoon stripe ring around mid-barrel
    r_mid = base_r + (tip_r - base_r) * band_at
    band_prof = [
        (z_band0, r_mid * 1.02),
        (z_band0 + 0.015, r_mid * 1.15),
        (z_band1 - 0.015, r_mid * 1.15),
        (z_band1, r_mid * 1.02),
    ]
    mb.add_lathe((x_off, y_pos, 0.0), band_prof, accent_mat, axis="Z", segments=18, cap_start=False, cap_end=False)

    # Chunky flared cartoon muzzle collar with recessed dark bore!
    mr = tip_r * muzzle_scale
    bore_r = tip_r * 0.72
    muzzle_prof = [
        (z_neck - 0.02, tip_r * 1.02),
        (z_neck + 0.02, mr * 0.96),
        (z_neck + 0.05, mr),
        (z_tip - 0.04, mr * 1.04),
        (z_tip, mr * 0.88),
        (z_tip, bore_r),
    ]
    mb.add_lathe((x_off, y_pos, 0.0), muzzle_prof, steel_mat, axis="Z", segments=20, cap_end=False)
    # Recessed dark gun bore disc/cavity inside muzzle tip
    bore_prof = [
        (z_tip - 0.005, bore_r * 1.01),
        (z_tip - 0.16, bore_r * 0.92),
    ]
    mb.add_lathe((x_off, y_pos, 0.0), bore_prof, bore_mat, axis="Z", segments=16, cap_start=False, cap_end=True)


# ===========================================================================
# 1. PLAYER TANK — Hero Chibi Cartoon Tank
# Target: ~1.95 x 1.75 x 2.30, barrel tip Z ≈ +1.65, turretY ≈ 1.05
# ===========================================================================
def build_player_tank(tex_dir: str) -> Dict[str, object]:
    m = _shared_mats(tex_dir)
    armor = make_pbr_material("mat_player_armor", hex_rgba("#2B6FF5"), metallic=0.14, roughness=0.34, tex_path=_tex(tex_dir, "armor_player"))
    cyan = make_pbr_material("mat_player_cyan", hex_rgba("#38D2FF"), metallic=0.16, roughness=0.30)
    cobalt_dark = make_pbr_material("mat_player_dark", hex_rgba("#163E9E"), metallic=0.22, roughness=0.40)

    # --- Tracks (left = +X, right = -X) ---
    track_x = 0.74
    for side_name, sx in [("tracks_l", 1.0), ("tracks_r", -1.0)]:
        tb = MeshBuilder(pivot_three=(sx * track_x, 0.0, 0.0))
        tb.add_track_unit(
            center_x=sx * track_x,
            length_z=2.24,
            height_y=0.60,
            width_x=0.44,
            tread_mat=m["tread"],
            wheel_rim_mat=cyan,
            tire_mat=m["tire"],
            steel_mat=m["steel"],
            num_road_wheels=4,
            cleat_count=20,
            front_lift=0.07,
        )
        tb.build_object(side_name)

    # --- Hull ---
    hb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    # Sculpted side-profile beveled chassis (sloped front glacis, flat top deck, sloped rear engine)
    hull_profile = [
        (0.24, -0.96),
        (0.24,  0.88),
        (0.56,  1.15),  # crisp nose beak
        (0.96,  0.76),  # sloped front glacis
        (0.98, -0.78),  # top deck
        (0.84, -1.14),  # rear engine overhang
        (0.46, -1.14),
    ]
    hb.add_extruded_side_profile(hull_profile, width_x=1.22, mat=armor, bevel=0.075, segments=3, top_width_scale=0.90, uv_scale=0.52)

    # Chunky armored mudguard fenders over both tracks + bright cyan hero racing stripes!
    for sx in (-1.0, 1.0):
        # Main upper fender
        hb.add_beveled_box((sx * 0.74, 0.68, 0.0), (0.49, 0.13, 2.28), cobalt_dark, bevel=0.045, segments=2)
        # Vibrant cyan side trim strip along fender
        hb.add_beveled_box((sx * 0.975, 0.68, 0.0), (0.045, 0.07, 2.02), cyan, bevel=0.015, segments=1)
        # Angled front & rear splash mudflaps
        hb.add_beveled_box((sx * 0.74, 0.56, 1.13), (0.47, 0.24, 0.08), cobalt_dark, bevel=0.03, rot_deg=(28, 0, 0))
        hb.add_beveled_box((sx * 0.74, 0.56, -1.13), (0.47, 0.22, 0.08), cobalt_dark, bevel=0.03, rot_deg=(-22, 0, 0))
        # Cute side stowage / tool box on rear fender
        hb.add_beveled_box((sx * 0.74, 0.81, -0.58), (0.34, 0.16, 0.52), m["steel"], bevel=0.035, segments=2)
        # Rivet rows along outer fenders
        hb.add_rivet_line((sx * 0.96, 0.74, -0.88), (sx * 0.96, 0.74, 0.88), 6, 0.026, m["steel_bright"])

    # Hero white & cyan racing stripes down the front glacis
    hb.add_beveled_box((0.0, 0.79, 0.95), (0.36, 0.04, 0.54), cyan, bevel=0.015, rot_deg=(46, 0, 0))
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.21, 0.79, 0.95), (0.055, 0.042, 0.54), m["white_trim"], bevel=0.012, rot_deg=(46, 0, 0))

    # Hero 3D Golden Star emblem mounted right on the front glacis!
    hb.add_cylinder((0.0, 0.79, 0.98), 0.18, 0.19, 0.04, cobalt_dark, axis="Y", segments=18, bevel=0.01, rot_deg=(46, 0, 0))
    hb.add_star_badge((0.0, 0.805, 1.00), outer_r=0.145, inner_r=0.062, thickness=0.035, mat=m["gold"], rot_deg=(46, 0, 0))

    # Front rounded glowing headlights with protective dark steel bezels & tow hooks
    for sx in (-1.0, 1.0):
        hb.add_cylinder((sx * 0.68, 0.76, 1.04), 0.115, 0.105, 0.14, m["steel"], axis="Z", segments=16, bevel=0.02)
        hb.add_sphere((sx * 0.68, 0.76, 1.11), 0.088, m["headlight"], scale_xyz=(1.0, 1.0, 0.55), u_segs=14, v_segs=10)
        # Front tow shackle rings
        hb.add_beveled_box((sx * 0.38, 0.44, 1.15), (0.10, 0.12, 0.12), m["steel"], bevel=0.025)

    # Rear louvered engine vent grill + twin angled cartoon exhaust pipes with mufflers
    hb.add_beveled_box((0.0, 0.985, -0.72), (0.76, 0.05, 0.44), m["grill"], bevel=0.02, uv_scale=1.1)
    for sx in (-1.0, 1.0):
        # Twin angled exhaust stacks sticking out rear deck
        ex_prof = [
            (0.0, 0.08),
            (0.10, 0.11),
            (0.32, 0.11),
            (0.35, 0.075),
            (0.46, 0.095),
            (0.48, 0.065),
        ]
        hb.add_lathe((sx * 0.36, 0.74, -1.06), ex_prof, m["steel"], axis="Z", segments=14, rot_deg=(-142, 0, sx * 10))
        hb.add_cylinder((sx * 0.38, 1.01, -1.41), 0.052, 0.052, 0.04, m["dark_bore"], axis="Z", segments=12, rot_deg=(-142, 0, sx * 10))

    hb.build_object("hull")

    # --- Turret (pivoted at turret ring center) ---
    turret_pivot = (0.0, 1.00, -0.05)
    tb = MeshBuilder(pivot_three=turret_pivot)

    # Mechanical turret ring collar
    tb.add_cylinder((0.0, 1.02, -0.05), 0.56, 0.58, 0.10, m["steel"], axis="Y", segments=24, bevel=0.02)

    # Chunky cast-steel octagonal hero chibi turret silhouette
    turret_xz = [
        (-0.36,  0.56),
        ( 0.36,  0.56),
        ( 0.60,  0.22),
        ( 0.58, -0.34),
        ( 0.40, -0.66),
        (-0.40, -0.66),
        (-0.58, -0.34),
        (-0.60,  0.22),
    ]
    tb.add_extruded_top_profile(
        turret_xz,
        y_bottom=1.04,
        y_top=1.52,
        mat=armor,
        bevel=0.085,
        segments=3,
        top_scale_xz=(0.82, 0.84),
        top_offset_z=-0.03,
        uv_scale=0.62,
    )

    # Cyan hero band wrap & side armor cheek accents + miniature 3D side stars!
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.56, 1.26, -0.08), (0.07, 0.14, 0.56), cyan, bevel=0.025, rot_deg=(0, sx * -4, sx * 12))
        tb.add_star_badge((sx * 0.59, 1.27, -0.06), outer_r=0.11, inner_r=0.048, thickness=0.026, mat=m["gold"], rot_deg=(0, 0, sx * -78))

    # Rear stowage bustle box with bedroll / gear strap
    tb.add_beveled_box((0.0, 1.28, -0.68), (0.68, 0.28, 0.24), cobalt_dark, bevel=0.05, segments=2)
    tb.add_cylinder((0.0, 1.44, -0.68), 0.085, 0.085, 0.56, m["white_trim"], axis="X", segments=14, bevel=0.025)

    # Rounded commander hatch cupola on turret top
    cup_prof = [
        (0.0, 0.27),
        (0.06, 0.27),
        (0.11, 0.23),
        (0.14, 0.17),
        (0.155, 0.02),
    ]
    tb.add_lathe((0.16, 1.50, -0.14), cup_prof, cobalt_dark, axis="Y", segments=18)
    tb.add_cylinder((0.16, 1.59, -0.14), 0.21, 0.21, 0.04, cyan, axis="Y", segments=16, bevel=0.015)
    # Periscope viewport on cupola
    tb.add_beveled_box((0.16, 1.60, 0.06), (0.14, 0.07, 0.07), m["steel"], bevel=0.015)
    tb.add_beveled_box((0.16, 1.60, 0.10), (0.10, 0.04, 0.02), m["glow_cyan"], bevel=0.006)

    # Top roof Golden Hero Star badge (visible in 3rd-person camera!)
    tb.add_star_badge((-0.18, 1.535, 0.04), outer_r=0.14, inner_r=0.062, thickness=0.032, mat=m["gold"])

    # Cute whip radio antenna with glowing red beacon tip (reaches Y ≈ 1.76!)
    tb.add_cylinder((-0.36, 1.54, -0.44), 0.055, 0.045, 0.08, m["steel"], axis="Y", segments=10, bevel=0.01)
    tb.add_cylinder((-0.36, 1.66, -0.46), 0.022, 0.014, 0.24, m["steel_bright"], axis="Y", segments=8, rot_deg=(-8, 0, 6))
    tb.add_sphere((-0.375, 1.78, -0.48), 0.052, m["glow_red"], u_segs=12, v_segs=10)

    # Sculpted front armored gun mantlet shield
    tb.add_beveled_box((0.0, 1.25, 0.50), (0.50, 0.34, 0.24), cobalt_dark, bevel=0.06, segments=2)
    tb.add_rivet_line((-0.19, 1.37, 0.61), (0.19, 1.37, 0.61), 4, 0.022, m["steel_bright"])
    tb.add_rivet_line((-0.19, 1.13, 0.61), (0.19, 1.13, 0.61), 4, 0.022, m["steel_bright"])

    turret_obj = tb.build_object("turret")

    # --- Barrel (child of turret, pivoted at mantlet) ---
    barrel_pivot = (0.0, 1.25, 0.52)
    bb = MeshBuilder(pivot_three=barrel_pivot)
    _add_cartoon_cannon(
        bb,
        x_off=0.0,
        y_pos=1.25,
        z_start=0.52,
        length=1.13,  # tip at world Z = 1.65!
        base_r=0.125,
        tip_r=0.105,
        barrel_mat=cobalt_dark,
        accent_mat=cyan,
        steel_mat=m["steel"],
        bore_mat=m["dark_bore"],
        muzzle_scale=1.52,
    )
    # Twin side hydraulic recoil pistons beside jacket
    for sx in (-1.0, 1.0):
        bb.add_cylinder((sx * 0.165, 1.25, 0.66), 0.036, 0.036, 0.32, m["steel_bright"], axis="Z", segments=10, bevel=0.01)

    barrel_local = (barrel_pivot[0] - turret_pivot[0], barrel_pivot[1] - turret_pivot[1], barrel_pivot[2] - turret_pivot[2])
    barrel_obj = bb.build_object("barrel", parent=turret_obj, local_origin_three=barrel_local)

    # --- Muzzle Empty ---
    make_empty("muzzle", origin_three=(0.0, 0.0, 1.14), parent=barrel_obj)

    return {"turret_pivot": turret_pivot, "muzzle_world": (0.0, 1.25, 1.66), "collision_radius": 1.1}


# ===========================================================================
# 2. ENEMY SCOUT — Agile Cartoon Scout Tank
# Target: ~1.65 x 1.45 x 2.00, r = 0.95
# ===========================================================================
def build_enemy_scout(tex_dir: str) -> Dict[str, object]:
    m = _shared_mats(tex_dir)
    armor = make_pbr_material("mat_scout_armor", hex_rgba("#FA8422"), metallic=0.14, roughness=0.34, tex_path=_tex(tex_dir, "armor_scout"))
    amber = make_pbr_material("mat_scout_amber", hex_rgba("#FACC15"), metallic=0.20, roughness=0.30)
    orange_dark = make_pbr_material("mat_scout_dark", hex_rgba("#B53D0A"), metallic=0.22, roughness=0.40)

    track_x = 0.64
    for side_name, sx in [("tracks_l", 1.0), ("tracks_r", -1.0)]:
        tb = MeshBuilder(pivot_three=(sx * track_x, 0.0, 0.0))
        tb.add_track_unit(
            center_x=sx * track_x,
            length_z=1.96,
            height_y=0.54,
            width_x=0.36,
            tread_mat=m["tread"],
            wheel_rim_mat=amber,
            tire_mat=m["tire"],
            steel_mat=m["steel"],
            num_road_wheels=3,
            cleat_count=18,
            front_lift=0.11,  # sporty high front climb angle!
        )
        tb.build_object(side_name)

    # --- Hull ---
    hb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    hull_profile = [
        (0.24, -0.84),
        (0.24,  0.74),
        (0.50,  1.00),  # sharp sporty wedge nose
        (0.84,  0.54),  # fast sloped racing hood
        (0.84, -0.78),
        (0.68, -1.00),
        (0.40, -0.98),
    ]
    hb.add_extruded_side_profile(hull_profile, width_x=1.04, mat=armor, bevel=0.065, segments=3, top_width_scale=0.86, uv_scale=0.58)

    # Sporty flared fenders + hazard front bumper
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.64, 0.62, -0.02), (0.38, 0.10, 1.88), orange_dark, bevel=0.035, segments=2)
        hb.add_beveled_box((sx * 0.82, 0.62, 0.04), (0.04, 0.055, 1.56), amber, bevel=0.012, segments=1)
        # Angled rear turbo exhaust pipes
        hb.add_cylinder((sx * 0.28, 0.66, -1.02), 0.065, 0.08, 0.34, m["steel"], axis="Z", segments=12, bevel=0.015, rot_deg=(28, sx * -12, 0))
        hb.add_cylinder((sx * 0.31, 0.74, -1.17), 0.05, 0.05, 0.04, m["glow_orange"], axis="Z", segments=10, rot_deg=(28, sx * -12, 0))
        # Glowing amber front headlights
        hb.add_cylinder((sx * 0.42, 0.60, 0.88), 0.095, 0.085, 0.12, m["steel"], axis="Z", segments=14, bevel=0.015)
        hb.add_sphere((sx * 0.42, 0.60, 0.94), 0.072, m["glow_amber"], scale_xyz=(1.0, 1.0, 0.55), u_segs=12, v_segs=8)

    # Bold hazard-striped sporty front crash bar
    hb.add_beveled_box((0.0, 0.40, 0.99), (1.16, 0.14, 0.13), m["hazard"], bevel=0.03, uv_scale=0.95)
    # Rear racing spoiler wing + engine vent!
    hb.add_beveled_box((0.0, 0.845, -0.62), (0.64, 0.045, 0.36), m["grill"], bevel=0.015, uv_scale=1.2)
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.36, 0.86, -0.92), (0.06, 0.24, 0.12), orange_dark, bevel=0.018, rot_deg=(-18, 0, 0))
    hb.add_beveled_box((0.0, 0.98, -0.98), (0.94, 0.065, 0.22), amber, bevel=0.022, rot_deg=(12, 0, 0))
    hb.build_object("hull")

    # --- Turret ---
    turret_pivot = (0.0, 0.86, -0.02)
    tb = MeshBuilder(pivot_three=turret_pivot)
    tb.add_cylinder((0.0, 0.88, -0.02), 0.46, 0.48, 0.08, m["steel"], axis="Y", segments=20, bevel=0.015)

    # Sleek wedge scout turret
    turret_xz = [
        (-0.26,  0.48),
        ( 0.26,  0.48),
        ( 0.48,  0.08),
        ( 0.44, -0.36),
        ( 0.28, -0.56),
        (-0.28, -0.56),
        (-0.44, -0.36),
        (-0.48,  0.08),
    ]
    tb.add_extruded_top_profile(
        turret_xz,
        y_bottom=0.89,
        y_top=1.28,
        mat=armor,
        bevel=0.068,
        segments=3,
        top_scale_xz=(0.78, 0.80),
        top_offset_z=-0.04,
        uv_scale=0.68,
    )
    # Amber aero cheek fins
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.46, 1.09, -0.10), (0.065, 0.12, 0.44), amber, bevel=0.02, rot_deg=(0, sx * -10, sx * 14))
    # Rounded sensor dome + angry glowing visor
    tb.add_sphere((0.0, 1.28, -0.08), 0.24, orange_dark, scale_xyz=(1.0, 0.56, 1.1), u_segs=16, v_segs=10)
    tb.add_beveled_box((0.0, 1.22, 0.34), (0.34, 0.08, 0.10), m["steel"], bevel=0.018)
    tb.add_beveled_box((0.0, 1.22, 0.39), (0.26, 0.045, 0.03), m["glow_amber"], bevel=0.008)
    # Twin sporty swept scout antennas (reaching ~1.46)
    for sx in (-1.0, 1.0):
        tb.add_cylinder((sx * 0.26, 1.36, -0.36), 0.018, 0.012, 0.24, m["steel_bright"], axis="Y", segments=8, rot_deg=(-20, 0, sx * -12))
    # Mantlet cradle for twin autocannon
    tb.add_beveled_box((0.0, 1.06, 0.42), (0.46, 0.24, 0.20), m["steel"], bevel=0.045, segments=2)
    turret_obj = tb.build_object("turret")

    # --- Barrel (Twin Autocannons!) ---
    barrel_pivot = (0.0, 1.06, 0.44)
    bb = MeshBuilder(pivot_three=barrel_pivot)
    # Shared recoil bridge bar
    bb.add_beveled_box((0.0, 1.06, 0.62), (0.36, 0.10, 0.26), orange_dark, bevel=0.025)
    for sx in (-1.0, 1.0):
        _add_cartoon_cannon(
            bb,
            x_off=sx * 0.135,
            y_pos=1.06,
            z_start=0.44,
            length=0.96,  # tip at world Z = 1.40
            base_r=0.072,
            tip_r=0.058,
            barrel_mat=m["steel"],
            accent_mat=amber,
            steel_mat=orange_dark,
            bore_mat=m["dark_bore"],
            muzzle_scale=1.50,
            band_at=0.58,
        )
    barrel_local = (barrel_pivot[0] - turret_pivot[0], barrel_pivot[1] - turret_pivot[1], barrel_pivot[2] - turret_pivot[2])
    barrel_obj = bb.build_object("barrel", parent=turret_obj, local_origin_three=barrel_local)

    make_empty("muzzle", origin_three=(0.0, 0.0, 0.97), parent=barrel_obj)
    make_empty("muzzle_l", origin_three=(0.135, 0.0, 0.97), parent=barrel_obj)
    make_empty("muzzle_r", origin_three=(-0.135, 0.0, 0.97), parent=barrel_obj)

    return {"turret_pivot": turret_pivot, "muzzle_world": (0.0, 1.06, 1.41), "collision_radius": 0.95}


# ===========================================================================
# 3. ENEMY HEAVY — Chunky Cartoon Fortress Tank
# Target: ~2.30 x 1.95 x 2.60, r = 1.30
# ===========================================================================
def build_enemy_heavy(tex_dir: str) -> Dict[str, object]:
    m = _shared_mats(tex_dir)
    armor = make_pbr_material("mat_heavy_armor", hex_rgba("#D6282E"), metallic=0.18, roughness=0.38, tex_path=_tex(tex_dir, "armor_heavy"))
    crimson_dark = make_pbr_material("mat_heavy_dark", hex_rgba("#7F161D"), metallic=0.28, roughness=0.44)
    slate = make_pbr_material("mat_heavy_slate", hex_rgba("#2B3442"), metallic=0.55, roughness=0.42, tex_path=_tex(tex_dir, "steel_dark"))

    track_x = 0.84
    for side_name, sx in [("tracks_l", 1.0), ("tracks_r", -1.0)]:
        tb = MeshBuilder(pivot_three=(sx * track_x, 0.0, 0.0))
        tb.add_track_unit(
            center_x=sx * track_x,
            length_z=2.50,
            height_y=0.70,
            width_x=0.52,
            tread_mat=m["tread"],
            wheel_rim_mat=crimson_dark,
            tire_mat=m["tire"],
            steel_mat=m["steel"],
            num_road_wheels=5,
            cleat_count=22,
            front_lift=0.06,
        )
        tb.build_object(side_name)

    # --- Hull ---
    hb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    hull_profile = [
        (0.28, -1.16),
        (0.28,  1.06),
        (0.68,  1.28),
        (1.10,  0.92),
        (1.12, -0.96),
        (0.94, -1.28),
        (0.48, -1.28),
    ]
    hb.add_extruded_side_profile(hull_profile, width_x=1.34, mat=armor, bevel=0.08, segments=3, top_width_scale=0.92, uv_scale=0.48)

    # Armored fenders + 3-segment SPACED SIDE SKIRT ARMOR PLATES with HUGE bolts!
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.84, 0.78, 0.0), (0.56, 0.14, 2.54), slate, bevel=0.045, segments=2)
        for idx, z_pos in enumerate((-0.74, 0.0, 0.74)):
            # Thick reactive spaced armor skirt panel hanging over upper track
            hb.add_beveled_box((sx * 1.12, 0.56, z_pos), (0.095, 0.42, 0.68), armor if idx == 1 else slate, bevel=0.03, segments=2)
            # Giant chunky industrial bolts on each skirt plate!
            for bz in (-0.22, 0.22):
                for by in (0.42, 0.68):
                    hb.add_cylinder((sx * 1.175, by, z_pos + bz), 0.038, 0.034, 0.05, m["steel_bright"], axis="X", segments=6, bevel=0.008)

        # Heavy dual vertical fortress smokestacks on rear
        hb.add_cylinder((sx * 0.44, 1.04, -1.22), 0.11, 0.11, 0.64, slate, axis="Y", segments=14, bevel=0.02)
        hb.add_cylinder((sx * 0.44, 1.38, -1.22), 0.135, 0.11, 0.10, m["steel_bright"], axis="Y", segments=14, bevel=0.015)
        hb.add_cylinder((sx * 0.44, 1.43, -1.22), 0.08, 0.08, 0.04, m["dark_bore"], axis="Y", segments=12)

    # Massive front ramming bullbar / hazard bumper + glowing menacing slit headlights
    hb.add_beveled_box((0.0, 0.44, 1.26), (1.76, 0.24, 0.16), m["hazard"], bevel=0.04, uv_scale=0.82)
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.62, 0.52, 1.31), (0.14, 0.36, 0.14), slate, bevel=0.03, rot_deg=(12, 0, 0))
        hb.add_beveled_box((sx * 0.48, 0.86, 1.08), (0.24, 0.10, 0.08), slate, bevel=0.02, rot_deg=(42, 0, 0))
        hb.add_beveled_box((sx * 0.48, 0.86, 1.12), (0.18, 0.05, 0.03), m["glow_red"], bevel=0.006, rot_deg=(42, 0, 0))

    # Front riveted applique steel shield on glacis
    hb.add_beveled_box((0.0, 0.88, 1.06), (0.64, 0.10, 0.44), slate, bevel=0.03, rot_deg=(42, 0, 0))
    hb.add_rivet_line((-0.24, 0.99, 0.96), (0.24, 0.99, 0.96), 4, 0.032, m["steel_bright"])
    hb.add_beveled_box((0.0, 1.13, -0.78), (0.86, 0.06, 0.50), m["grill"], bevel=0.02, uv_scale=1.0)
    hb.build_object("hull")

    # --- Turret ---
    turret_pivot = (0.0, 1.14, -0.06)
    tb = MeshBuilder(pivot_three=turret_pivot)
    tb.add_cylinder((0.0, 1.16, -0.06), 0.70, 0.72, 0.10, slate, axis="Y", segments=24, bevel=0.02)

    # Hulking fortress bunker turret
    turret_xz = [
        (-0.52,  0.66),
        ( 0.52,  0.66),
        ( 0.74,  0.30),
        ( 0.74, -0.44),
        ( 0.56, -0.78),
        (-0.56, -0.78),
        (-0.74, -0.44),
        (-0.74,  0.30),
    ]
    tb.add_extruded_top_profile(
        turret_xz,
        y_bottom=1.18,
        y_top=1.78,
        mat=armor,
        bevel=0.09,
        segments=3,
        top_scale_xz=(0.86, 0.88),
        top_offset_z=-0.02,
        uv_scale=0.52,
    )
    # Bolted side cheek applique plates + big bolts
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.73, 1.47, -0.06), (0.10, 0.34, 0.68), slate, bevel=0.03, segments=2)
        tb.add_rivet_line((sx * 0.79, 1.57, -0.28), (sx * 0.79, 1.57, 0.16), 4, 0.032, m["steel_bright"])
        tb.add_rivet_line((sx * 0.79, 1.37, -0.28), (sx * 0.79, 1.37, 0.16), 4, 0.032, m["steel_bright"])

    # Heavy commander bunker cupola + armored brow visor (top around ~1.96!)
    tb.add_cylinder((0.20, 1.84, -0.18), 0.30, 0.27, 0.18, slate, axis="Y", segments=16, bevel=0.03)
    tb.add_cylinder((0.20, 1.94, -0.18), 0.20, 0.18, 0.05, crimson_dark, axis="Y", segments=14, bevel=0.015)
    # Angry armored brow & red optics on turret front
    tb.add_beveled_box((0.0, 1.72, 0.56), (0.64, 0.12, 0.16), slate, bevel=0.03, rot_deg=(10, 0, 0))
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.20, 1.68, 0.63), (0.16, 0.055, 0.04), m["glow_red"], bevel=0.008)
    # Rear counterweight bunker rack
    tb.add_beveled_box((0.0, 1.48, -0.82), (0.94, 0.36, 0.26), slate, bevel=0.05, segments=2)
    # Thick armored siege gun mantlet
    tb.add_beveled_box((0.0, 1.44, 0.64), (0.68, 0.44, 0.28), slate, bevel=0.065, segments=2)
    turret_obj = tb.build_object("turret")

    # --- Barrel (Thick Stubby Siege Howitzer Cannon!) ---
    barrel_pivot = (0.0, 1.44, 0.68)
    bb = MeshBuilder(pivot_three=barrel_pivot)
    _add_cartoon_cannon(
        bb,
        x_off=0.0,
        y_pos=1.44,
        z_start=0.68,
        length=1.06,  # chunky stubby siege silhouette, tip at Z = 1.74
        base_r=0.205,
        tip_r=0.185,
        barrel_mat=slate,
        accent_mat=m["hazard"],
        steel_mat=crimson_dark,
        bore_mat=m["dark_bore"],
        muzzle_scale=1.46,
        band_at=0.56,
    )
    # Beefy top & bottom recoil shock cylinders
    for sy in (-1.0, 1.0):
        bb.add_cylinder((0.0, 1.44 + sy * 0.23, 0.90), 0.062, 0.062, 0.46, m["steel_bright"], axis="Z", segments=12, bevel=0.015)

    barrel_local = (barrel_pivot[0] - turret_pivot[0], barrel_pivot[1] - turret_pivot[1], barrel_pivot[2] - turret_pivot[2])
    barrel_obj = bb.build_object("barrel", parent=turret_obj, local_origin_three=barrel_local)
    make_empty("muzzle", origin_three=(0.0, 0.0, 1.07), parent=barrel_obj)

    return {"turret_pivot": turret_pivot, "muzzle_world": (0.0, 1.44, 1.75), "collision_radius": 1.30}


# ===========================================================================
# 4. ENEMY SNIPER — Sleek Cartoon Tank Destroyer
# Target: ~1.85 x 1.55 x 2.30, long barrel tip Z ≈ +2.10, r = 1.05
# ===========================================================================
def build_enemy_sniper(tex_dir: str) -> Dict[str, object]:
    m = _shared_mats(tex_dir)
    armor = make_pbr_material("mat_sniper_armor", hex_rgba("#7C44EC"), metallic=0.20, roughness=0.32, tex_path=_tex(tex_dir, "armor_sniper"))
    purple_dark = make_pbr_material("mat_sniper_dark", hex_rgba("#381E6E"), metallic=0.30, roughness=0.38)
    stealth = make_pbr_material("mat_sniper_slate", hex_rgba("#273244"), metallic=0.52, roughness=0.36, tex_path=_tex(tex_dir, "steel_dark"))

    track_x = 0.71
    for side_name, sx in [("tracks_l", 1.0), ("tracks_r", -1.0)]:
        tb = MeshBuilder(pivot_three=(sx * track_x, 0.0, 0.0))
        tb.add_track_unit(
            center_x=sx * track_x,
            length_z=2.24,
            height_y=0.54,
            width_x=0.40,
            tread_mat=m["tread"],
            wheel_rim_mat=armor,
            tire_mat=m["tire"],
            steel_mat=stealth,
            num_road_wheels=4,
            cleat_count=20,
            front_lift=0.07,
        )
        tb.build_object(side_name)

    # --- Hull (low-slung angular stealth destroyer!) ---
    hb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    hull_profile = [
        (0.22, -1.04),
        (0.22,  0.86),
        (0.46,  1.16),  # sharp low stealth prow
        (0.86,  0.48),  # long aggressive sloped glacis
        (0.86, -0.96),
        (0.72, -1.15),
        (0.36, -1.14),
    ]
    hb.add_extruded_side_profile(hull_profile, width_x=1.18, mat=armor, bevel=0.06, segments=3, top_width_scale=0.86, uv_scale=0.55)

    # Low beveled stealth fenders with glowing electric-cyan accent rails
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 0.71, 0.62, 0.0), (0.43, 0.11, 2.26), stealth, bevel=0.035, segments=2)
        hb.add_beveled_box((sx * 0.915, 0.62, 0.02), (0.04, 0.045, 1.88), m["glow_cyan"], bevel=0.01, segments=1)
        # Rear recoil stabilizer spades!
        hb.add_beveled_box((sx * 0.44, 0.44, -1.16), (0.20, 0.34, 0.10), stealth, bevel=0.025, rot_deg=(-26, 0, 0))
        # Narrow neon cyan stealth slit headlights
        hb.add_beveled_box((sx * 0.44, 0.56, 1.04), (0.22, 0.06, 0.08), stealth, bevel=0.015, rot_deg=(30, 0, 0))
        hb.add_beveled_box((sx * 0.44, 0.56, 1.08), (0.18, 0.035, 0.025), m["glow_cyan"], bevel=0.005, rot_deg=(30, 0, 0))

    hb.add_beveled_box((0.0, 0.87, -0.78), (0.70, 0.04, 0.42), m["grill"], bevel=0.015, uv_scale=1.1)
    hb.build_object("hull")

    # --- Turret (rear-set sleek tank destroyer turret + mini radar dish!) ---
    turret_pivot = (0.0, 0.88, -0.14)
    tb = MeshBuilder(pivot_three=turret_pivot)
    tb.add_cylinder((0.0, 0.90, -0.14), 0.50, 0.52, 0.08, stealth, axis="Y", segments=22, bevel=0.015)

    turret_xz = [
        (-0.30,  0.46),
        ( 0.30,  0.46),
        ( 0.56,  0.02),
        ( 0.52, -0.56),
        ( 0.34, -0.76),
        (-0.34, -0.76),
        (-0.52, -0.56),
        (-0.56,  0.02),
    ]
    tb.add_extruded_top_profile(
        turret_xz,
        y_bottom=0.91,
        y_top=1.32,
        mat=armor,
        bevel=0.065,
        segments=3,
        top_scale_xz=(0.80, 0.84),
        top_offset_z=-0.04,
        uv_scale=0.60,
    )
    # Sleek stealth cheek plates + cyan light strips
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.54, 1.12, -0.22), (0.07, 0.14, 0.62), stealth, bevel=0.02, rot_deg=(0, sx * -5, sx * 16))
        tb.add_beveled_box((sx * 0.57, 1.12, -0.22), (0.03, 0.04, 0.48), m["glow_cyan"], bevel=0.008, rot_deg=(0, sx * -5, sx * 16))

    # Mini parabolic radar dish on top-left (+X) reaching Y ≈ 1.56!
    tb.add_cylinder((0.30, 1.36, -0.34), 0.07, 0.08, 0.12, stealth, axis="Y", segments=12, bevel=0.015)
    dish_prof = [
        (0.0, 0.04),
        (0.025, 0.14),
        (0.065, 0.21),
        (0.085, 0.22),
        (0.09, 0.19),
        (0.045, 0.12),
        (0.02, 0.03),
    ]
    tb.add_lathe((0.30, 1.46, -0.34), dish_prof, m["steel_bright"], axis="Z", segments=18, rot_deg=(-22, 18, 0))
    # Radar feed needle + glowing cyan tip
    tb.add_cylinder((0.34, 1.49, -0.22), 0.014, 0.010, 0.16, stealth, axis="Z", segments=8, rot_deg=(-22, 18, 0))
    tb.add_sphere((0.36, 1.52, -0.15), 0.034, m["glow_cyan"], u_segs=10, v_segs=8)

    # Laser rangefinder optical pod on right (-X) side of turret
    tb.add_beveled_box((-0.34, 1.37, 0.08), (0.18, 0.14, 0.24), stealth, bevel=0.03)
    tb.add_cylinder((-0.34, 1.37, 0.21), 0.052, 0.052, 0.04, m["glow_red"], axis="Z", segments=12, bevel=0.008)

    # Mantlet shroud
    tb.add_beveled_box((0.0, 1.10, 0.36), (0.44, 0.26, 0.24), purple_dark, bevel=0.045, segments=2)
    turret_obj = tb.build_object("turret")

    # --- Barrel (Extra-long Rail/Sniper Barrel + Slotted Muzzle Brake, tip Z ≈ +2.10!) ---
    barrel_pivot = (0.0, 1.10, 0.38)
    bb = MeshBuilder(pivot_three=barrel_pivot)

    # Core long sniper rail tube from z=0.38 to z=2.08 (length 1.70!)
    tube_prof = [
        (0.36, 0.115),
        (0.42, 0.125),
        (0.84, 0.105),
        (0.88, 0.082),
        (1.86, 0.072),
    ]
    bb.add_lathe((0.0, 1.10, 0.0), tube_prof, stealth, axis="Z", segments=18)

    # Twin side railgun magnetic accelerator rails + 3 glowing cyan accelerator rings!
    for sx in (-1.0, 1.0):
        bb.add_beveled_box((sx * 0.095, 1.10, 1.16), (0.042, 0.068, 1.24), purple_dark, bevel=0.012, segments=1)
        bb.add_beveled_box((sx * 0.115, 1.10, 1.16), (0.018, 0.025, 1.12), m["glow_cyan"], bevel=0.004, segments=1)
    for ring_z in (0.76, 1.18, 1.56):
        bb.add_cylinder((0.0, 1.10, ring_z), 0.105, 0.105, 0.07, m["steel_bright"], axis="Z", segments=16, bevel=0.012)
        bb.add_cylinder((0.0, 1.10, ring_z), 0.112, 0.112, 0.028, m["glow_cyan"], axis="Z", segments=16)

    # Iconic chunky slotted T-shaped Sniper Muzzle Brake at Z = 1.84..2.10!
    bb.add_beveled_box((0.0, 1.10, 1.98), (0.28, 0.16, 0.24), stealth, bevel=0.03, segments=2)
    # Side recoil baffle fins on muzzle brake
    for bz in (1.92, 2.04):
        bb.add_beveled_box((0.0, 1.10, bz), (0.32, 0.175, 0.045), m["steel_bright"], bevel=0.012)
    bb.add_cylinder((0.0, 1.10, 2.10), 0.056, 0.056, 0.04, m["dark_bore"], axis="Z", segments=14)

    barrel_local = (barrel_pivot[0] - turret_pivot[0], barrel_pivot[1] - turret_pivot[1], barrel_pivot[2] - turret_pivot[2])
    barrel_obj = bb.build_object("barrel", parent=turret_obj, local_origin_three=barrel_local)
    make_empty("muzzle", origin_three=(0.0, 0.0, 1.73), parent=barrel_obj)  # world Z = 0.38 + 1.73 = 2.11!

    return {"turret_pivot": turret_pivot, "muzzle_world": (0.0, 1.10, 2.11), "collision_radius": 1.05}


# ===========================================================================
# 5. BOSS TANK — Mega Cartoon Dreadnought Boss
# Target: ~3.80 x 2.90 x 4.40, r = 2.30, turretY ≈ 1.75
# ===========================================================================
def build_boss_tank(tex_dir: str) -> Dict[str, object]:
    m = _shared_mats(tex_dir)
    armor = make_pbr_material("mat_boss_armor", hex_rgba("#2B2340"), metallic=0.26, roughness=0.34, tex_path=_tex(tex_dir, "armor_boss"))
    crimson = make_pbr_material("mat_boss_crimson", hex_rgba("#C4202C"), metallic=0.32, roughness=0.34, tex_path=_tex(tex_dir, "steel_crimson"))
    gold = m["gold"]

    # --- Colossal Tracks (total width ~3.80 with armor skirts!) ---
    track_x = 1.40
    for side_name, sx in [("tracks_l", 1.0), ("tracks_r", -1.0)]:
        tb = MeshBuilder(pivot_three=(sx * track_x, 0.0, 0.0))
        tb.add_track_unit(
            center_x=sx * track_x,
            length_z=4.22,
            height_y=1.06,
            width_x=0.84,
            tread_mat=m["tread"],
            wheel_rim_mat=gold,
            tire_mat=m["tire"],
            steel_mat=m["steel"],
            num_road_wheels=5,
            cleat_count=20,
            front_lift=0.10,
        )
        tb.build_object(side_name)

    # --- Double-wide Armored Dreadnought Hull ---
    hb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    hull_profile = [
        (0.36, -1.96),
        (0.36,  1.84),
        (0.92,  2.20),  # colossal armored prow
        (1.66,  1.56),  # massive sloped glacis
        (1.68, -1.68),  # huge flat deck
        (1.42, -2.18),  # reactor rear overhang
        (0.68, -2.16),
    ]
    hb.add_extruded_side_profile(hull_profile, width_x=2.16, mat=armor, bevel=0.11, segments=3, top_width_scale=0.92, uv_scale=0.34)

    # Heavy crimson fenders + 4-plate spaced dreadnought side skirts with golden rivets!
    for sx in (-1.0, 1.0):
        hb.add_beveled_box((sx * 1.40, 1.16, 0.0), (0.90, 0.22, 4.26), crimson, bevel=0.06, segments=1)
        hb.add_beveled_box((sx * 1.84, 1.16, 0.0), (0.07, 0.10, 3.88), gold, bevel=0.02, segments=1)
        for z_pos in (-1.35, -0.45, 0.45, 1.35):
            hb.add_beveled_box((sx * 1.85, 0.80, z_pos), (0.13, 0.62, 0.82), armor, bevel=0.035, segments=1)
            hb.add_beveled_box((sx * 1.91, 0.80, z_pos), (0.04, 0.12, 0.64), crimson, bevel=0.015, segments=1)
            for bz in (-0.28, 0.28):
                hb.add_sphere((sx * 1.93, 1.02, z_pos + bz), 0.048, gold, u_segs=6, v_segs=4)
                hb.add_sphere((sx * 1.93, 0.58, z_pos + bz), 0.048, gold, u_segs=6, v_segs=4)

        # Front hazard corner guards
        hb.add_beveled_box((sx * 1.40, 0.92, 2.10), (0.86, 0.36, 0.18), m["hazard"], bevel=0.04, rot_deg=(24, 0, 0), uv_scale=0.7)

        # Quad colossal exhaust stacks at rear (2 per side)
        for ex_off in (0.58, 0.90):
            hb.add_cylinder((sx * ex_off, 1.66, -2.06), 0.14, 0.14, 0.84, m["steel"], axis="Y", segments=14, bevel=0.025, rot_deg=(-12, 0, 0))
            hb.add_cylinder((sx * ex_off, 2.08, -2.14), 0.17, 0.14, 0.12, gold, axis="Y", segments=14, bevel=0.02, rot_deg=(-12, 0, 0))

    # Brutal Armored Front Dozer Ram + 5 Steel Spikes!
    hb.add_beveled_box((0.0, 0.64, 2.18), (2.28, 0.46, 0.24), crimson, bevel=0.06, rot_deg=(18, 0, 0))
    hb.add_beveled_box((0.0, 0.46, 2.26), (2.34, 0.16, 0.18), m["hazard"], bevel=0.03, uv_scale=0.65)
    for sp_x in (-0.88, -0.44, 0.0, 0.44, 0.88):
        hb.add_cylinder((sp_x, 0.66, 2.38), 0.13, 0.018, 0.34, m["steel_bright"], axis="Z", segments=8)

    # Front Glowing Energy Core Vent + Gold Crest on Glacis
    hb.add_beveled_box((0.0, 1.32, 1.88), (1.10, 0.28, 0.16), m["steel"], bevel=0.04, rot_deg=(46, 0, 0))
    hb.add_beveled_box((0.0, 1.33, 1.94), (0.88, 0.14, 0.06), m["glow_orange"], bevel=0.015, rot_deg=(46, 0, 0))
    hb.add_star_badge((0.0, 1.54, 1.72), outer_r=0.22, inner_r=0.095, thickness=0.05, mat=gold, rot_deg=(46, 0, 0))

    # Rear Glowing Reactor Energy Core Vents (3 bright cyan/orange reactor cells under ribs!)
    hb.add_beveled_box((0.0, 1.70, -1.46), (1.46, 0.14, 0.84), m["steel"], bevel=0.04)
    for rx in (-0.42, 0.0, 0.42):
        hb.add_beveled_box((rx, 1.76, -1.46), (0.28, 0.08, 0.66), m["glow_cyan"], bevel=0.02)
        for rz in (-0.22, 0.0, 0.22):
            hb.add_beveled_box((rx, 1.80, -1.46 + rz), (0.32, 0.04, 0.06), m["steel"], bevel=0.01)

    hb.build_object("hull")

    # --- Mega Dreadnought Turret (Crown + Horns + Missile Pods!) ---
    turret_pivot = (0.0, 1.74, -0.12)
    tb = MeshBuilder(pivot_three=turret_pivot)
    tb.add_cylinder((0.0, 1.77, -0.12), 1.12, 1.16, 0.16, m["steel"], axis="Y", segments=28, bevel=0.03)

    turret_xz = [
        (-0.82,  1.06),
        ( 0.82,  1.06),
        ( 1.22,  0.44),
        ( 1.22, -0.68),
        ( 0.92, -1.24),
        (-0.92, -1.24),
        (-1.22, -0.68),
        (-1.22,  0.44),
    ]
    tb.add_extruded_top_profile(
        turret_xz,
        y_bottom=1.78,
        y_top=2.50,
        mat=armor,
        bevel=0.11,
        segments=3,
        top_scale_xz=(0.86, 0.88),
        top_offset_z=-0.04,
        uv_scale=0.36,
    )
    # Crimson & gold royal armor shoulder plates on turret roof
    tb.add_beveled_box((0.0, 2.52, -0.14), (1.44, 0.12, 1.48), crimson, bevel=0.045, segments=2)

    # Angry Glowing Visor Slit Eyes on turret front brow!
    tb.add_beveled_box((0.0, 2.38, 0.96), (1.16, 0.18, 0.22), m["steel"], bevel=0.04, rot_deg=(12, 0, 0))
    for sx in (-1.0, 1.0):
        tb.add_beveled_box((sx * 0.34, 2.36, 1.06), (0.34, 0.085, 0.05), m["glow_orange"], bevel=0.012, rot_deg=(0, 0, sx * -14))

    # ICONIC GOLDEN BOSS CROWN atop turret (reaches Y ≈ 2.94!)
    crown_y = 2.66
    crown_z = -0.14
    tb.add_cylinder((0.0, crown_y, crown_z), 0.48, 0.44, 0.18, gold, axis="Y", segments=16, bevel=0.025)
    for i in range(6):
        ang = (i / 6.0) * math.pi * 2.0 + math.pi / 6.0
        px = math.cos(ang) * 0.40
        pz = crown_z + math.sin(ang) * 0.40
        tb.add_cylinder((px, crown_y + 0.22, pz), 0.095, 0.015, 0.28, gold, axis="Y", segments=8)
        tb.add_sphere((px, crown_y + 0.36, pz), 0.036, m["glow_red"], u_segs=8, v_segs=6)
    # Glowing reactor jewel in crown center
    tb.add_sphere((0.0, crown_y + 0.06, crown_z), 0.22, m["glow_orange"], scale_xyz=(1.0, 0.75, 1.0), u_segs=14, v_segs=10)

    # SWEEPING ARMORED DREADNOUGHT HORNS flanking turret crown!
    for sx in (-1.0, 1.0):
        # Horn base collar
        tb.add_cylinder((sx * 0.78, 2.52, 0.04), 0.16, 0.13, 0.18, gold, axis="X", segments=12, bevel=0.02, rot_deg=(0, sx * -14, sx * 24))
        # Lower horn segment curving out & up
        tb.add_cylinder((sx * 0.98, 2.64, 0.14), 0.13, 0.085, 0.36, m["steel_bright"], axis="X", segments=12, bevel=0.015, rot_deg=(0, sx * -26, sx * 38))
        # Sharp upper horn tip curving forward & up (reaches Y ≈ 2.92!)
        tb.add_cylinder((sx * 1.12, 2.84, 0.32), 0.082, 0.018, 0.36, gold, axis="Y", segments=10, rot_deg=(36, 0, sx * -16))

    # TWIN SIDE-MOUNTED 6-TUBE MISSILE PODS (x = ±1.44)
    for sx in (-1.0, 1.0):
        # Mounting arm bracket
        tb.add_beveled_box((sx * 1.24, 2.18, -0.22), (0.30, 0.22, 0.44), m["steel"], bevel=0.03)
        # Missile pod armored housing
        tb.add_beveled_box((sx * 1.46, 2.24, -0.18), (0.48, 0.56, 0.96), crimson, bevel=0.055, segments=1, rot_deg=(-8, 0, 0))
        tb.add_beveled_box((sx * 1.46, 2.52, -0.18), (0.44, 0.06, 0.78), m["hazard"], bevel=0.015, segments=1, rot_deg=(-8, 0, 0), uv_scale=0.9)
        # 6 protruding missile warhead tips (3 rows x 2 cols)
        for row_y in (-0.15, 0.0, 0.15):
            for col_x in (-0.11, 0.11):
                mx = sx * 1.46 + col_x
                my = 2.24 + row_y + 0.06
                mz = 0.34
                tb.add_cylinder((mx, my, mz), 0.062, 0.062, 0.14, m["steel"], axis="Z", segments=8, rot_deg=(-8, 0, 0))
                tb.add_cylinder((mx, my + 0.01, mz + 0.10), 0.058, 0.012, 0.10, m["glow_red"], axis="Z", segments=8, rot_deg=(-8, 0, 0))

    # Rear turret glowing energy core spine
    tb.add_beveled_box((0.0, 2.16, -1.28), (1.14, 0.44, 0.30), m["steel"], bevel=0.05)
    tb.add_beveled_box((0.0, 2.16, -1.42), (0.82, 0.24, 0.08), m["glow_orange"], bevel=0.02)

    # Massive armored front mantlet housing twin siege cannons
    tb.add_beveled_box((0.0, 2.08, 1.00), (1.28, 0.54, 0.38), crimson, bevel=0.07, segments=1)
    tb.add_rivet_line((-0.52, 2.28, 1.19), (0.52, 2.28, 1.19), 6, 0.04, gold)
    turret_obj = tb.build_object("turret")

    # --- Heavy Twin Siege Cannons ---
    barrel_pivot = (0.0, 2.08, 1.04)
    bb = MeshBuilder(pivot_three=barrel_pivot)
    # Heavy bridge cradle connecting twin cannons
    bb.add_beveled_box((0.0, 2.08, 1.38), (1.06, 0.22, 0.56), m["steel"], bevel=0.045)
    for sx in (-1.0, 1.0):
        bx = sx * 0.40
        _add_cartoon_cannon(
            bb,
            x_off=bx,
            y_pos=2.08,
            z_start=1.04,
            length=1.82,  # reaches world Z = 2.86!
            base_r=0.22,
            tip_r=0.185,
            barrel_mat=armor,
            accent_mat=gold,
            steel_mat=crimson,
            bore_mat=m["dark_bore"],
            muzzle_scale=1.48,
            band_at=0.52,
        )
        # Glowing molten heat-vent cooling ring on each mega cannon!
        bb.add_cylinder((bx, 2.08, 2.22), 0.215, 0.215, 0.14, m["glow_orange"], axis="Z", segments=18)
        # Slotted outer siege muzzle collar ribs
        bb.add_beveled_box((bx, 2.08, 2.74), (0.58, 0.30, 0.22), m["steel"], bevel=0.04)

    barrel_local = (barrel_pivot[0] - turret_pivot[0], barrel_pivot[1] - turret_pivot[1], barrel_pivot[2] - turret_pivot[2])
    barrel_obj = bb.build_object("barrel", parent=turret_obj, local_origin_three=barrel_local)

    make_empty("muzzle", origin_three=(0.0, 0.0, 1.84), parent=barrel_obj)
    make_empty("muzzle_l", origin_three=(0.40, 0.0, 1.84), parent=barrel_obj)
    make_empty("muzzle_r", origin_three=(-0.40, 0.0, 1.84), parent=barrel_obj)

    return {"turret_pivot": turret_pivot, "muzzle_world": (0.0, 2.08, 2.88), "collision_radius": 2.30}
