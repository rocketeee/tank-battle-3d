"""
Stylized cartoon 3D Pickups & Cannon Shells builders for tank-battle-3d.

Contract:
  - Pickups (`pickup_heal`, `pickup_rapid`, `pickup_shield`, `pickup_speed`):
      ~0.95m diameter, centered around Y = 0.55 (minY >= 0.05), Y-up, centered X/Z.
  - Shells (`shell_standard`, `shell_heavy`):
      Nose pointing +Z, centered at (0, 0, 0), length ~0.55m / ~0.85m.
"""
from __future__ import annotations

import math
import os
from typing import Dict

from tanks.geom import (
    MeshBuilder,
    hex_rgb,
    hex_rgba,
    make_pbr_material,
)


def _tex(tex_dir: str, name: str) -> str:
    return os.path.join(tex_dir, f"{name}.png")


# ===========================================================================
# PICKUPS (~0.95m dia, centered Y ≈ 0.55, minY >= 0.08)
# ===========================================================================

def build_pickup_heal(tex_dir: str) -> Dict[str, object]:
    """Cute glossy white-and-emerald cartoon Medkit + orbiting mini golden wrench."""
    med_mat = make_pbr_material("mat_medkit_body", hex_rgba("#F2FAFF"), metallic=0.10, roughness=0.28, tex_path=_tex(tex_dir, "pickup_medkit"))
    emerald = make_pbr_material("mat_medkit_green", hex_rgba("#16D66E"), metallic=0.12, roughness=0.24, emission=hex_rgb("#10E872"), emission_strength=0.95)
    trim = make_pbr_material("mat_medkit_trim", hex_rgba("#0E8A48"), metallic=0.28, roughness=0.32)
    gold = make_pbr_material("mat_medkit_gold", hex_rgba("#FFD23F"), metallic=0.76, roughness=0.26, emission=hex_rgb("#FFB800"), emission_strength=0.35)
    chrome = make_pbr_material("mat_medkit_chrome", hex_rgba("#D8E6F5"), metallic=0.72, roughness=0.24)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    cy = 0.55

    # Chunky beveled white medkit case
    mb.add_beveled_box((0.0, cy, 0.0), (0.68, 0.56, 0.34), med_mat, bevel=0.09, segments=3, uv_scale=1.15)
    # Emerald bumper clasp straps around sides
    for sx in (-1.0, 1.0):
        mb.add_beveled_box((sx * 0.34, cy, 0.0), (0.055, 0.44, 0.36), trim, bevel=0.02)
        # Cute top metal latches
        mb.add_beveled_box((sx * 0.22, cy + 0.29, 0.0), (0.08, 0.06, 0.14), chrome, bevel=0.015)

    # Rounded carry handle on top
    mb.add_beveled_box((0.0, cy + 0.37, 0.0), (0.28, 0.065, 0.075), trim, bevel=0.025)
    for sx in (-1.0, 1.0):
        mb.add_beveled_box((sx * 0.12, cy + 0.31, 0.0), (0.055, 0.12, 0.075), trim, bevel=0.018)

    # Raised glowing 3D Emerald Medical Cross on BOTH front (+Z) and back (-Z)!
    for sz in (-1.0, 1.0):
        mb.add_beveled_box((0.0, cy, sz * 0.18), (0.14, 0.36, 0.06), emerald, bevel=0.02)
        mb.add_beveled_box((0.0, cy, sz * 0.18), (0.36, 0.14, 0.06), emerald, bevel=0.02)

    # Subtle glowing emerald halo ring underneath (minY ~ 0.14)
    mb.add_torus_ring((0.0, 0.17, 0.0), major_r=0.40, minor_rx=0.042, minor_ry=0.028, mat=emerald, major_segs=20, minor_segs=8)

    # Cute mini cartoon golden wrench tilted stylishly at upper-right corner!
    mb.add_beveled_box((0.36, cy + 0.12, 0.16), (0.075, 0.32, 0.045), gold, bevel=0.015, rot_deg=(0, -18, -32))
    mb.add_cylinder((0.44, cy + 0.26, 0.18), 0.10, 0.10, 0.05, gold, axis="Z", segments=12, bevel=0.01, rot_deg=(0, -18, -32))
    mb.add_cylinder((0.29, cy - 0.01, 0.14), 0.085, 0.085, 0.05, gold, axis="Z", segments=12, bevel=0.01, rot_deg=(0, -18, -32))

    mb.build_object("pickup_heal")
    return {"kind": "heal"}


def build_pickup_rapid(tex_dir: str) -> Dict[str, object]:
    """Vibrant golden cartoon Rapid-Fire Star & Ammo Crate with shiny brass shells."""
    ammo_mat = make_pbr_material("mat_rapid_crate", hex_rgba("#F8B624"), metallic=0.18, roughness=0.34, tex_path=_tex(tex_dir, "pickup_ammo"))
    gold = make_pbr_material("mat_rapid_gold", hex_rgba("#FFE042"), metallic=0.72, roughness=0.22, emission=hex_rgb("#FFC000"), emission_strength=0.75)
    copper = make_pbr_material("mat_rapid_copper", hex_rgba("#FF7A28"), metallic=0.68, roughness=0.26, emission=hex_rgb("#FF5500"), emission_strength=0.40)
    dark = make_pbr_material("mat_rapid_dark", hex_rgba("#2B3140"), metallic=0.52, roughness=0.38)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    cy = 0.48

    # Chunky beveled golden ammo crate base
    mb.add_beveled_box((0.0, cy, 0.0), (0.64, 0.48, 0.52), ammo_mat, bevel=0.06, segments=2, uv_scale=1.15)
    # Dark steel reinforced corner straps
    for sx in (-1.0, 1.0):
        mb.add_beveled_box((sx * 0.30, cy, 0.0), (0.08, 0.50, 0.54), dark, bevel=0.02)
    mb.add_beveled_box((0.0, cy - 0.23, 0.0), (0.66, 0.07, 0.54), dark, bevel=0.02)

    # 3 shiny brass rapid-fire cannon cartridges popping out the top!
    for idx, x_off in enumerate((-0.17, 0.0, 0.17)):
        h_boost = 0.06 if idx == 1 else 0.0
        shell_prof = [
            (0.0, 0.072),
            (0.18 + h_boost, 0.072),
            (0.24 + h_boost, 0.062),
            (0.32 + h_boost, 0.036),
            (0.36 + h_boost, 0.008),
        ]
        mb.add_lathe((x_off, cy + 0.18, 0.0), shell_prof, copper if idx == 1 else gold, axis="Y", segments=14)
        mb.add_cylinder((x_off, cy + 0.22, 0.0), 0.078, 0.078, 0.05, dark, axis="Y", segments=12)

    # Big glowing 3D Golden Star badges on front & back of crate
    for sz in (-1.0, 1.0):
        mb.add_star_badge((0.0, cy, sz * 0.275), outer_r=0.22, inner_r=0.095, thickness=0.055, mat=gold, rot_deg=(sz * 90, 0, 0))

    # Glowing amber hover ring below (minY ~ 0.14)
    mb.add_torus_ring((0.0, 0.17, 0.0), major_r=0.40, minor_rx=0.044, minor_ry=0.028, mat=gold, major_segs=20, minor_segs=8)

    mb.build_object("pickup_rapid")
    return {"kind": "rapid"}


def build_pickup_shield(tex_dir: str) -> Dict[str, object]:
    """Glowing stylized Energy Shield Hex-Orb inside twin projector rings & hovering armor chevrons."""
    core_mat = make_pbr_material("mat_shield_core", hex_rgba("#38ECFF"), metallic=0.12, roughness=0.14, emission=hex_rgb("#14D8FF"), emission_strength=1.9)
    shell_mat = make_pbr_material("mat_shield_plate", hex_rgba("#1E88FF"), metallic=0.32, roughness=0.24, emission=hex_rgb("#1E90FF"), emission_strength=0.45)
    gold = make_pbr_material("mat_shield_gold", hex_rgba("#FFE055"), metallic=0.78, roughness=0.24, emission=hex_rgb("#FFB800"), emission_strength=0.30)
    white = make_pbr_material("mat_shield_white", hex_rgba("#EDF7FF"), metallic=0.22, roughness=0.28)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    cy = 0.55

    # Glowing faceted crystal/energy sphere core
    mb.add_sphere((0.0, cy, 0.0), 0.26, core_mat, u_segs=14, v_segs=10)

    # Twin tilted orbiting golden/white gyroscopic shield projector rings
    mb.add_torus_ring((0.0, cy, 0.0), major_r=0.39, minor_rx=0.036, minor_ry=0.030, mat=gold, major_segs=22, minor_segs=8, rot_deg=(30, 0, 22))
    mb.add_torus_ring((0.0, cy, 0.0), major_r=0.39, minor_rx=0.034, minor_ry=0.028, mat=white, major_segs=22, minor_segs=8, rot_deg=(-30, 0, -22))

    # 4 hovering curved beveled shield chevron plates around equator (north/south/east/west)
    for i in range(4):
        ang = i * (math.pi / 2.0)
        px = math.sin(ang) * 0.38
        pz = math.cos(ang) * 0.38
        ry_deg = math.degrees(ang)
        mb.add_beveled_box((px, cy, pz), (0.28, 0.36, 0.075), shell_mat, bevel=0.025, segments=2, rot_deg=(0, ry_deg, 0), taper_top=(0.82, 1.0))
        mb.add_beveled_box((px * 1.08, cy, pz * 1.08), (0.14, 0.20, 0.03), core_mat, bevel=0.008, rot_deg=(0, ry_deg, 0))

    # Polar emitter caps top & bottom (minY ≈ 0.16)
    mb.add_cylinder((0.0, cy + 0.34, 0.0), 0.14, 0.06, 0.10, gold, axis="Y", segments=12, bevel=0.015)
    mb.add_cylinder((0.0, cy - 0.34, 0.0), 0.06, 0.14, 0.10, gold, axis="Y", segments=12, bevel=0.015)

    mb.build_object("pickup_shield")
    return {"kind": "shield"}


def build_pickup_speed(tex_dir: str) -> Dict[str, object]:
    """Cute vibrant red-and-gold Twin-Nozzle Cartoon Turbo Jet Booster with plasma cones."""
    red = make_pbr_material("mat_speed_red", hex_rgba("#FF3344"), metallic=0.22, roughness=0.26)
    gold = make_pbr_material("mat_speed_gold", hex_rgba("#FFD533"), metallic=0.72, roughness=0.24, emission=hex_rgb("#FFB800"), emission_strength=0.40)
    steel = make_pbr_material("mat_speed_steel", hex_rgba("#465266"), metallic=0.65, roughness=0.34)
    flame_in = make_pbr_material("mat_speed_flame_cyan", hex_rgba("#44F2FF"), metallic=0.05, roughness=0.15, emission=hex_rgb("#00E8FF"), emission_strength=2.5)
    flame_out = make_pbr_material("mat_speed_flame_org", hex_rgba("#FF951A"), metallic=0.05, roughness=0.20, emission=hex_rgb("#FF6A00"), emission_strength=2.0)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))
    cy = 0.56

    # Central aero booster chassis block
    mb.add_beveled_box((0.0, cy + 0.04, 0.0), (0.34, 0.36, 0.28), steel, bevel=0.06, segments=2)
    mb.add_beveled_box((0.0, cy + 0.04, 0.02), (0.14, 0.28, 0.32), gold, bevel=0.03)

    # Twin chunky candy-red cartoon rocket booster pods (left & right)
    for sx in (-1.0, 1.0):
        px = sx * 0.22
        pod_prof = [
            (-0.24, 0.115),
            (-0.18, 0.145),
            ( 0.14, 0.145),
            ( 0.24, 0.115),
            ( 0.32, 0.055),
            ( 0.35, 0.008),
        ]
        mb.add_lathe((px, cy + 0.04, 0.0), pod_prof, red, axis="Y", segments=16)
        # Golden racing collar ring around each pod
        mb.add_cylinder((px, cy + 0.12, 0.0), 0.156, 0.156, 0.07, gold, axis="Y", segments=16, bevel=0.015)
        # Flared dark steel rocket nozzle bell
        noz_prof = [
            (-0.32, 0.135),
            (-0.22, 0.095),
        ]
        mb.add_lathe((px, cy + 0.04, 0.0), noz_prof, steel, axis="Y", segments=14)
        # Glowing cyan/orange plasma jet plume below nozzle (minY ≈ 0.12)
        flame_prof = [
            (-0.44, 0.012),
            (-0.36, 0.085),
            (-0.29, 0.105),
        ]
        mb.add_lathe((px, cy + 0.04, 0.0), flame_prof, flame_in if sx > 0 else flame_out, axis="Y", segments=12)
        # Swept golden aero turbo wing fin sticking outward!
        mb.add_beveled_box((sx * 0.40, cy + 0.02, 0.0), (0.20, 0.24, 0.055), gold, bevel=0.02, rot_deg=(0, 0, sx * -26), taper_top=(0.55, 1.0))

    mb.build_object("pickup_speed")
    return {"kind": "speed"}


# ===========================================================================
# SHELLS (Nose pointing +Z, centered (0, 0, 0))
# ===========================================================================

def build_shell_standard(tex_dir: str) -> Dict[str, object]:
    """Stylized cartoon brass-and-gold artillery shell (~0.55m long, nose +Z)."""
    brass = make_pbr_material("mat_shell_brass", hex_rgba("#FFD644"), metallic=0.72, roughness=0.24, emission=hex_rgb("#FFAE00"), emission_strength=0.45)
    copper = make_pbr_material("mat_shell_copper", hex_rgba("#FF6B24"), metallic=0.65, roughness=0.28, emission=hex_rgb("#FF4D00"), emission_strength=0.55)
    tip = make_pbr_material("mat_shell_tip", hex_rgba("#FFF5C0"), metallic=0.30, roughness=0.18, emission=hex_rgb("#FFE168"), emission_strength=1.4)
    flame = make_pbr_material("mat_shell_flame", hex_rgba("#FF8C1A"), metallic=0.05, roughness=0.20, emission=hex_rgb("#FF6600"), emission_strength=2.6)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))

    # Ogive nose & tapered casing (-0.24 to +0.275 => ~0.55m total with tail glow)
    body_prof = [
        (-0.22, 0.068),
        (-0.18, 0.098),
        ( 0.04, 0.104),
        ( 0.13, 0.088),
        ( 0.20, 0.056),
        ( 0.25, 0.026),
        ( 0.275, 0.004),
    ]
    mb.add_lathe((0.0, 0.0, 0.0), body_prof, brass, axis="Z", segments=16)

    # Copper driving ring band
    mb.add_cylinder((0.0, 0.0, -0.05), 0.112, 0.112, 0.065, copper, axis="Z", segments=16, bevel=0.014)
    # Bright glowing nose fuse tip
    mb.add_sphere((0.0, 0.0, 0.235), 0.042, tip, scale_xyz=(1.0, 1.0, 1.25), u_segs=12, v_segs=8)
    # Glowing fiery tail thruster core
    tail_prof = [
        (-0.275, 0.012),
        (-0.24, 0.065),
        (-0.20, 0.072),
    ]
    mb.add_lathe((0.0, 0.0, 0.0), tail_prof, flame, axis="Z", segments=12)

    mb.build_object("shell_standard")
    return {"kind": "standard", "length": 0.55}


def build_shell_heavy(tex_dir: str) -> Dict[str, object]:
    """Chunky crimson/obsidian cartoon siege rocket shell with stabilizer fins (~0.85m long, nose +Z)."""
    body_mat = make_pbr_material("mat_hshell_body", hex_rgba("#2B2638"), metallic=0.45, roughness=0.34)
    crimson = make_pbr_material("mat_hshell_crimson", hex_rgba("#E02834"), metallic=0.25, roughness=0.30, emission=hex_rgb("#C01420"), emission_strength=0.35)
    hazard = make_pbr_material("mat_hshell_hazard", hex_rgba("#FACC15"), metallic=0.18, roughness=0.38, tex_path=_tex(tex_dir, "hazard_stripes"))
    magma = make_pbr_material("mat_hshell_magma", hex_rgba("#FF621A"), metallic=0.08, roughness=0.18, emission=hex_rgb("#FF4400"), emission_strength=2.6)

    mb = MeshBuilder(pivot_three=(0.0, 0.0, 0.0))

    # Main chunky siege rocket warhead (-0.36 to +0.425 => ~0.85m total with thruster!)
    warhead_prof = [
        (-0.34, 0.105),
        (-0.28, 0.145),
        ( 0.08, 0.162),
        ( 0.20, 0.145),
        ( 0.31, 0.100),
        ( 0.39, 0.048),
        ( 0.425, 0.008),
    ]
    mb.add_lathe((0.0, 0.0, 0.0), warhead_prof, body_mat, axis="Z", segments=18)

    # Bold hazard warning band mid-body
    mb.add_cylinder((0.0, 0.0, -0.04), 0.168, 0.168, 0.14, hazard, axis="Z", segments=18, bevel=0.018, uv_scale=1.6)
    # Glowing crimson-magma warhead nose cone
    nose_prof = [
        (0.18, 0.150),
        (0.30, 0.106),
        (0.39, 0.052),
        (0.425, 0.008),
    ]
    mb.add_lathe((0.0, 0.0, 0.0), nose_prof, crimson, axis="Z", segments=18)
    mb.add_sphere((0.0, 0.0, 0.38), 0.062, magma, scale_xyz=(1.0, 1.0, 1.25), u_segs=12, v_segs=8)

    # 4 chunky beveled crimson stabilizer tail fins!
    for i in range(4):
        ang = i * (math.pi / 2.0) + math.pi / 4.0
        fx = math.cos(ang) * 0.175
        fy = math.sin(ang) * 0.175
        rz_deg = math.degrees(ang)
        mb.add_beveled_box((fx, fy, -0.27), (0.14, 0.036, 0.22), crimson, bevel=0.012, rot_deg=(0, 0, rz_deg))

    # Bright fiery thruster cone at tail (z = -0.425)
    tail_prof = [
        (-0.425, 0.015),
        (-0.37, 0.095),
        (-0.32, 0.110),
    ]
    mb.add_lathe((0.0, 0.0, 0.0), tail_prof, magma, axis="Z", segments=14)

    mb.build_object("shell_heavy")
    return {"kind": "heavy", "length": 0.85}
