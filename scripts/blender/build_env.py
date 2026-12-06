r"""
Blender 5.2.2 LTS procedural 3D stylized cartoon environment props builder for Tank Battle 3D.
Creates 12 Brawl Stars / Supercell / Nintendo toy-diorama quality .glb battlefield props
matched strictly to the project scale contract (Y-up, 1 unit = 1m, bottom centered at Y=0,
forward = +Z), writes env_manifest.json, and renders an EEVEE studio showcase.

Usage:
  D:\Blender\blender.exe --background --python scripts/blender/build_env.py -- \
      --models-dir public/assets/models/env \
      --prop-tex-dir <temp_prop_tex_dir> \
      --biome-tex-dir public/assets/textures \
      --preview-out <showcase.png>
"""
import argparse
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Vector


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--models-dir", type=str, required=True)
    parser.add_argument("--prop-tex-dir", type=str, required=True)
    parser.add_argument("--biome-tex-dir", type=str, default="")
    parser.add_argument("--preview-out", type=str, default="")
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    def ch(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch(c[0]), ch(c[1]), ch(c[2]), c[3] if len(c) > 3 else 1.0)


def make_mat(name, color, roughness=0.48, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.22
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_tex_mat(name, image_path, roughness=0.52, metallic=0.0, coat=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(image_path, check_existing=True)
    img.pack()
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.20
    return mat


def create_mesh_obj(name, bm, mat=None, smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def add_beveled_box(name, size, center=(0, 0, 0), bevel=0.04, segments=2,
                    mat=None, rot=(0, 0, 0), uv_box=False, uv_scale=1.0, taper_top=1.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        t = taper_top if v.co.z > 0 else 1.0
        v.co.x *= sx * t
        v.co.y *= sy * t
        v.co.z *= sz
    if bevel > 0:
        bmesh.ops.bevel(
            bm, geom=bm.edges[:], offset=min(bevel, min(sx, sy, sz) * 0.42),
            segments=segments, affect='EDGES', clamp_overlap=True, profile=0.55
        )
    if uv_box:
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for l in f.loops:
                co = l.vert.co
                if az >= ax and az >= ay:
                    u = (co.x / max(sx, 1e-5) + 0.5) * uv_scale
                    v = (co.y / max(sy, 1e-5) + 0.5) * uv_scale
                elif ax >= ay:
                    u = (co.y / max(sy, 1e-5) + 0.5) * uv_scale
                    v = (co.z / max(sz, 1e-5) + 0.5) * uv_scale
                else:
                    u = (co.x / max(sx, 1e-5) + 0.5) * uv_scale
                    v = (co.z / max(sz, 1e-5) + 0.5) * uv_scale
                l[uv_layer].uv = (u, v)
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot, 'XYZ')
    if bevel > 0:
        wn = obj.modifiers.new("WeightedNormal", 'WEIGHTED_NORMAL')
        wn.weight = 50
        wn.keep_sharp = False
    return obj


def add_cylinder(name, radius_bottom, radius_top, height, segments=20,
                 center=(0, 0, 0), rot=(0, 0, 0), bevel_caps=0.0,
                 mat=None, uv_cyl=False):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segments,
        radius1=radius_bottom, radius2=radius_top, depth=height
    )
    if bevel_caps > 0:
        cap_edges = [e for e in bm.edges if any(abs(f.normal.z) > 0.85 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel_caps, segments=2,
                        affect='EDGES', clamp_overlap=True)
    if uv_cyl:
        uv_layer = bm.loops.layers.uv.verify()
        half_h = max(height * 0.5, 1e-5)
        for f in bm.faces:
            if abs(f.normal.z) > 0.75:
                for l in f.loops:
                    co = l.vert.co
                    r_max = max(radius_bottom, radius_top, 1e-5)
                    l[uv_layer].uv = (0.5 + co.x / (r_max * 2.2), 0.05 if co.z < 0 else 0.95)
            else:
                angles = [math.atan2(l.vert.co.y, l.vert.co.x) for l in f.loops]
                span = max(angles) - min(angles)
                for l, a in zip(f.loops, angles):
                    if span > math.pi and a < 0:
                        a += 2.0 * math.pi
                    u = (a / (2.0 * math.pi)) + 0.5
                    v = (l.vert.co.z / (2.0 * half_h)) + 0.5
                    l[uv_layer].uv = (u, v)
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot, 'XYZ')
    return obj


def add_sphere(name, radius, center=(0, 0, 0), scale=(1, 1, 1), segments=14, rings=10, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    return obj


def add_torus_ring(name, major_r, minor_r, major_seg=24, minor_seg=10,
                   center=(0, 0, 0), rot=(0, 0, 0), mat=None):
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / minor_seg
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            ring.append(bm.verts.new((r * ct, r * st, minor_r * sp)))
        rings.append(ring)
    for i in range(major_seg):
        r0, r1 = rings[i], rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot, 'XYZ')
    return obj


def apply_modifiers_and_join(objs, target_name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        if o.modifiers:
            bpy.context.view_layer.objects.active = o
            for mod in list(o.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    pass
    # Ensure UV layers survive bpy.ops.object.join() cleanly in Blender 5.2:
    # if any part has UVs, guarantee every part has a consistently named "UVMap".
    any_uv = any(len(o.data.uv_layers) > 0 for o in objs if o.type == 'MESH')
    if any_uv:
        for o in objs:
            if o.type != 'MESH':
                continue
            if len(o.data.uv_layers) == 0:
                o.data.uv_layers.new(name="UVMap")
            else:
                o.data.uv_layers[0].name = "UVMap"
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = target_name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return joined


def compute_bounds(objs):
    bpy.context.view_layer.update()
    min_x = min_y = min_z = 1e9
    max_x = max_y = max_z = -1e9
    for o in objs:
        if o.type != 'MESH':
            continue
        for corner in o.bound_box:
            wc = o.matrix_world @ Vector(corner)
            min_x = min(min_x, wc.x); max_x = max(max_x, wc.x)
            min_y = min(min_y, wc.y); max_y = max(max_y, wc.y)
            min_z = min(min_z, wc.z); max_z = max(max_z, wc.z)
    return (min_x, max_x, min_y, max_y, min_z, max_z)


def ground_and_fit(objs, target_xyz=None, center_xy=True, uniform=False):
    """Grounds objects at Z=0, optionally fits cleanly to exact target (X, Y_up, Z_depth)."""
    min_x, max_x, min_y, max_y, min_z, max_z = compute_bounds(objs)
    top = [o for o in objs if o.parent is None]
    # Center & ground first
    dx = -0.5 * (min_x + max_x) if center_xy else 0.0
    dy = -0.5 * (min_y + max_y) if center_xy else 0.0
    dz = -min_z
    for o in top:
        o.location.x += dx
        o.location.y += dy
        o.location.z += dz
    # Apply translation on top-level non-parented objects if single mesh; if parented keep hierarchy clean
    if target_xyz is not None:
        cur_x = max(max_x - min_x, 1e-5)
        cur_z_depth = max(max_y - min_y, 1e-5)
        cur_y_up = max(max_z - min_z, 1e-5)
        tx, ty_up, tz_depth = target_xyz
        if uniform:
            s = ty_up / cur_y_up
            sx, sy, sz = s, s, s
        else:
            sx = tx / cur_x
            sy = tz_depth / cur_z_depth
            sz = ty_up / cur_y_up
        for o in top:
            o.scale.x *= sx
            o.scale.y *= sy
            o.scale.z *= sz
            o.location.x *= sx
            o.location.y *= sy
            o.location.z *= sz
    # Re-ground accurately after scaling
    min_x, max_x, min_y, max_y, min_z, max_z = compute_bounds(objs)
    for o in top:
        o.location.z -= min_z
        if center_xy:
            o.location.x -= 0.5 * (min_x + max_x)
            o.location.y -= 0.5 * (min_y + max_y)
    # Apply scale/location on single unparented objects for super clean transforms
    if len(objs) == 1:
        bpy.ops.object.select_all(action='DESELECT')
        objs[0].select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    min_x, max_x, min_y, max_y, min_z, max_z = compute_bounds(objs)
    return (round(max_x - min_x, 3), round(max_z - min_z, 3), round(max_y - min_y, 3))


def count_tris(objs):
    total = 0
    for o in objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total += len(o.data.loop_triangles)
    return total


def export_glb(objs, out_path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_texcoords=True,
        export_normals=True,
        export_draco_mesh_compression_enable=False,
    )


# =====================================================================
# Palette & Material Library (Supercell / Brawl Stars Toy-Diorama)
# =====================================================================
def get_materials(tex_dir):
    return {
        "brick_tex": make_tex_mat("M_BrickTex", os.path.join(tex_dir, "prop_brick_wall.png"), roughness=0.60),
        "brick_a": make_mat("M_BrickA", (0.83, 0.38, 0.25), roughness=0.56),
        "brick_b": make_mat("M_BrickB", (0.74, 0.31, 0.22), roughness=0.60),
        "brick_c": make_mat("M_BrickC", (0.89, 0.45, 0.28), roughness=0.54),
        "stone_light": make_mat("M_StoneLight", (0.78, 0.76, 0.71), roughness=0.58),
        "stone_mid": make_mat("M_StoneMid", (0.58, 0.60, 0.65), roughness=0.62),
        "stone_dark": make_mat("M_StoneDark", (0.37, 0.40, 0.46), roughness=0.66),
        "steel_tex": make_tex_mat("M_SteelTex", os.path.join(tex_dir, "prop_steel_plate.png"), roughness=0.36, metallic=0.55),
        "hazard_tex": make_tex_mat("M_HazardTex", os.path.join(tex_dir, "prop_hazard_stripes.png"), roughness=0.34, metallic=0.18, coat=0.25),
        "steel_dark": make_mat("M_SteelDark", (0.24, 0.28, 0.36), roughness=0.38, metallic=0.62),
        "steel_mid": make_mat("M_SteelMid", (0.45, 0.53, 0.64), roughness=0.34, metallic=0.62),
        "steel_bright": make_mat("M_SteelBright", (0.78, 0.84, 0.91), roughness=0.24, metallic=0.78),
        "iron_bracket": make_mat("M_IronBracket", (0.22, 0.24, 0.30), roughness=0.40, metallic=0.68),
        "brass": make_mat("M_Brass", (0.95, 0.75, 0.22), roughness=0.25, metallic=0.75),
        "yellow_paint": make_mat("M_YellowPaint", (0.99, 0.80, 0.14), roughness=0.30, coat=0.30),
        "wood_crate_tex": make_tex_mat("M_WoodCrateTex", os.path.join(tex_dir, "prop_wood_crate.png"), roughness=0.56),
        "wood_frame": make_mat("M_WoodFrame", (0.64, 0.40, 0.18), roughness=0.56),
        "wood_stake": make_mat("M_WoodStake", (0.52, 0.33, 0.16), roughness=0.64),
        "burlap_tex": make_tex_mat("M_BurlapTex", os.path.join(tex_dir, "prop_burlap_sandbag.png"), roughness=0.76),
        "rope": make_mat("M_Rope", (0.76, 0.62, 0.36), roughness=0.74),
        "barrel_tex": make_tex_mat("M_BarrelTex", os.path.join(tex_dir, "prop_barrel_red.png"), roughness=0.26, metallic=0.22, coat=0.45),
        "barrel_red": make_mat("M_BarrelRed", (0.88, 0.14, 0.14), roughness=0.26, metallic=0.24, coat=0.45),
        "barrel_dark": make_mat("M_BarrelDark", (0.52, 0.08, 0.10), roughness=0.32, metallic=0.30),
        "bark_pine": make_mat("M_BarkPine", (0.48, 0.29, 0.16), roughness=0.72),
        "bark_palm_a": make_mat("M_BarkPalmA", (0.66, 0.44, 0.24), roughness=0.68),
        "bark_palm_b": make_mat("M_BarkPalmB", (0.54, 0.34, 0.18), roughness=0.72),
        "pine_deep": make_mat("M_PineDeep", (0.14, 0.49, 0.26), roughness=0.50),
        "pine_mid": make_mat("M_PineMid", (0.20, 0.63, 0.28), roughness=0.46),
        "pine_bright": make_mat("M_PineBright", (0.34, 0.77, 0.30), roughness=0.44),
        "pine_tip": make_mat("M_PineTip", (0.48, 0.86, 0.34), roughness=0.42),
        "palm_leaf": make_mat("M_PalmLeaf", (0.28, 0.75, 0.26), roughness=0.42, coat=0.18),
        "palm_leaf_hi": make_mat("M_PalmLeafHi", (0.44, 0.85, 0.30), roughness=0.40, coat=0.18),
        "coconut": make_mat("M_Coconut", (0.38, 0.21, 0.11), roughness=0.42, coat=0.25),
        "rock_a": make_mat("M_RockA", (0.68, 0.66, 0.62), roughness=0.64),
        "rock_b": make_mat("M_RockB", (0.44, 0.49, 0.58), roughness=0.70),
        "rock_c": make_mat("M_RockC", (0.80, 0.78, 0.74), roughness=0.60),
        "grass_accent": make_mat("M_GrassAccent", (0.34, 0.79, 0.28), roughness=0.46),
        "radar_white": make_mat("M_RadarWhite", (0.94, 0.96, 0.99), roughness=0.28, coat=0.30),
        "radar_orange": make_mat("M_RadarOrange", (0.98, 0.46, 0.12), roughness=0.30, coat=0.30),
        "radar_blue": make_mat("M_RadarBlue", (0.16, 0.47, 0.90), roughness=0.32, coat=0.28),
        "glow_cyan": make_mat("M_GlowCyan", (0.18, 0.92, 1.0), roughness=0.15,
                              emission=(0.15, 0.88, 1.0), emission_strength=2.2),
        "glow_amber": make_mat("M_GlowAmber", (1.0, 0.68, 0.12), roughness=0.15,
                               emission=(1.0, 0.58, 0.10), emission_strength=2.2),
        "glow_red": make_mat("M_GlowRed", (1.0, 0.18, 0.16), roughness=0.15,
                             emission=(1.0, 0.16, 0.14), emission_strength=2.4),
        "flag_tex": make_tex_mat("M_FlagTex", os.path.join(tex_dir, "prop_flag_banner.png"), roughness=0.46),
        "void_dark": make_mat("M_VoidDark", (0.06, 0.08, 0.12), roughness=0.85),
    }


# =====================================================================
# 1. wall_brick.glb — Target: 2.0 x 1.8 x 2.0
# =====================================================================
def build_wall_brick(mats):
    T = 2.0
    parts = []
    parts.append(add_beveled_box(
        "plinth", (1.98, 1.98, 0.28), center=(0, 0, 0.14),
        bevel=0.05, mat=mats["stone_mid"]
    ))
    core_h = 1.24
    parts.append(add_beveled_box(
        "core", (1.76, 1.76, core_h), center=(0, 0, 0.26 + core_h * 0.5),
        bevel=0.04, mat=mats["brick_tex"], uv_box=True
    ))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_beveled_box(
                f"quoin_{sx}_{sy}", (0.34, 0.34, core_h + 0.06),
                center=(sx * 0.81, sy * 0.81, 0.26 + core_h * 0.5),
                bevel=0.048, mat=mats["stone_light"]
            ))
    rng = random.Random(101)
    brick_mats = [mats["brick_a"], mats["brick_b"], mats["brick_c"]]
    rows_z = [0.46, 0.84, 1.22]
    for face_idx in range(4):
        ang = face_idx * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        for r_i, bz in enumerate(rows_z):
            xs = (-0.38, 0.36) if (r_i % 2 == 0) else (-0.46, 0.0, 0.46)
            bw = 0.46 if (r_i % 2 == 0) else 0.36
            for bx in xs:
                out_d = 0.885 + rng.uniform(0.0, 0.045)
                wx = bx * ca - out_d * sa
                wy = bx * sa + out_d * ca
                parts.append(add_beveled_box(
                    f"b_{face_idx}_{r_i}", (bw, 0.13, 0.24),
                    center=(wx, wy, bz),
                    rot=(rng.uniform(-0.02, 0.02), rng.uniform(-0.03, 0.03), ang),
                    bevel=0.028, segments=1, mat=rng.choice(brick_mats)
                ))
    parts.append(add_beveled_box(
        "cap_main", (2.00, 2.00, 0.24), center=(0, 0, 1.59),
        bevel=0.055, mat=mats["stone_light"]
    ))
    parts.append(add_beveled_box(
        "cap_top", (1.54, 1.54, 0.10), center=(0, 0, 1.75),
        bevel=0.03, mat=mats["stone_mid"]
    ))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_sphere(
                f"stud_{sx}_{sy}", 0.056, center=(sx * 0.82, sy * 0.82, 1.72),
                scale=(1, 1, 0.55), segments=8, rings=6, mat=mats["brass"]
            ))
    obj = apply_modifiers_and_join(parts, "wall_brick")
    dims = ground_and_fit([obj], target_xyz=(2.0, 1.8, 2.0))
    return [obj], dims, {"category": "indestructible_cover", "nodes": ["wall_brick"]}


# =====================================================================
# 2. wall_steel.glb — Target: 2.0 x 2.0 x 2.0
# =====================================================================
def build_wall_steel(mats):
    parts = []
    parts.append(add_beveled_box(
        "skirt", (1.96, 1.96, 0.48), center=(0, 0, 0.24),
        bevel=0.048, mat=mats["hazard_tex"], uv_box=True, uv_scale=1.0
    ))
    parts.append(add_beveled_box(
        "body", (1.84, 1.84, 1.24), center=(0, 0, 1.08),
        bevel=0.064, mat=mats["steel_tex"], uv_box=True, taper_top=0.90
    ))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_beveled_box(
                f"bumper_{sx}_{sy}", (0.32, 0.32, 1.70),
                center=(sx * 0.84, sy * 0.84, 0.89),
                bevel=0.044, mat=mats["steel_dark"], taper_top=0.88
            ))
            for rz in (0.68, 1.12, 1.54):
                parts.append(add_sphere(
                    f"rivet_{sx}_{sy}", 0.052,
                    center=(sx * 0.96, sy * 0.96, rz),
                    segments=8, rings=6, mat=mats["steel_bright"]
                ))
    parts.append(add_beveled_box(
        "belt", (1.94, 1.94, 0.16), center=(0, 0, 0.52),
        bevel=0.03, mat=mats["steel_dark"]
    ))
    parts.append(add_beveled_box(
        "top_rim", (1.68, 1.68, 0.18), center=(0, 0, 1.74),
        bevel=0.044, mat=mats["steel_dark"]
    ))
    parts.append(add_beveled_box(
        "hatch", (1.08, 1.08, 0.12), center=(0, 0, 1.85),
        bevel=0.032, mat=mats["steel_mid"]
    ))
    parts.append(add_beveled_box(
        "handle_bar", (0.48, 0.09, 0.09), center=(0, 0, 1.96),
        bevel=0.028, mat=mats["yellow_paint"]
    ))
    for hx in (-0.20, 0.20):
        parts.append(add_beveled_box(
            f"handle_leg_{hx}", (0.08, 0.09, 0.10), center=(hx, 0, 1.91),
            bevel=0.02, mat=mats["yellow_paint"]
        ))
    obj = apply_modifiers_and_join(parts, "wall_steel")
    dims = ground_and_fit([obj], target_xyz=(2.0, 2.0, 2.0))
    return [obj], dims, {"category": "indestructible_cover", "nodes": ["wall_steel"]}


# =====================================================================
# 3. bunker_corner.glb — Target: 2.2 x 2.2 x 2.2
# =====================================================================
def build_bunker_corner(mats):
    parts = []
    parts.append(add_cylinder(
        "base_oct", 1.18, 1.10, 0.44, segments=8,
        center=(0, 0, 0.22), rot=(0, 0, math.pi / 8),
        bevel_caps=0.05, mat=mats["stone_dark"]
    ))
    parts.append(add_cylinder(
        "collar", 1.10, 1.08, 0.20, segments=8,
        center=(0, 0, 0.50), rot=(0, 0, math.pi / 8),
        bevel_caps=0.03, mat=mats["steel_dark"]
    ))
    parts.append(add_cylinder(
        "tower", 1.04, 0.94, 1.12, segments=8,
        center=(0, 0, 1.12), rot=(0, 0, math.pi / 8),
        bevel_caps=0.05, mat=mats["stone_light"]
    ))
    for k in range(4):
        ang = k * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        r_slit = 0.90
        parts.append(add_beveled_box(
            f"slit_frame_{k}", (0.68, 0.16, 0.32),
            center=(-r_slit * sa, r_slit * ca, 1.20), rot=(0, 0, ang),
            bevel=0.028, mat=mats["steel_dark"]
        ))
        parts.append(add_beveled_box(
            f"slit_void_{k}", (0.52, 0.12, 0.15),
            center=(-(r_slit + 0.04) * sa, (r_slit + 0.04) * ca, 1.18), rot=(0, 0, ang),
            bevel=0.016, mat=mats["void_dark"]
        ))
        parts.append(add_beveled_box(
            f"visor_{k}", (0.76, 0.24, 0.11),
            center=(-(r_slit + 0.05) * sa, (r_slit + 0.05) * ca, 1.38), rot=(0, 0, ang),
            bevel=0.024, mat=mats["steel_mid"]
        ))
    parts.append(add_cylinder(
        "cornice", 0.98, 1.10, 0.24, segments=8,
        center=(0, 0, 1.74), rot=(0, 0, math.pi / 8),
        bevel_caps=0.04, mat=mats["stone_mid"]
    ))
    for k in range(4):
        ang = (k + 0.5) * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        rm = 0.80
        parts.append(add_beveled_box(
            f"merlon_{k}", (0.52, 0.30, 0.32),
            center=(rm * ca, rm * sa, 1.98), rot=(0, 0, ang + math.pi * 0.5),
            bevel=0.04, mat=mats["stone_light"]
        ))
    parts.append(add_cylinder(
        "roof_cupola", 0.48, 0.40, 0.20, segments=12,
        center=(0, 0, 1.94), bevel_caps=0.04, mat=mats["steel_dark"]
    ))
    parts.append(add_sphere(
        "beacon", 0.15, center=(0, 0, 2.08), scale=(1, 1, 0.85),
        segments=12, rings=8, mat=mats["glow_amber"]
    ))
    obj = apply_modifiers_and_join(parts, "bunker_corner")
    dims = ground_and_fit([obj], target_xyz=(2.2, 2.2, 2.2))
    return [obj], dims, {"category": "indestructible_cover", "nodes": ["bunker_corner"]}


# =====================================================================
# 4. crate_wood.glb — Target: 1.5 x 1.5 x 1.5
# =====================================================================
def build_crate_wood(mats):
    parts = []
    W = 1.48
    H = 1.48
    beam = 0.185
    parts.append(add_beveled_box(
        "inner_box", (W - beam * 0.65, W - beam * 0.65, H - beam * 0.65),
        center=(0, 0, H * 0.5), bevel=0.025, mat=mats["wood_crate_tex"], uv_box=True
    ))
    hx = W * 0.5 - beam * 0.5
    hz_bot = beam * 0.5
    hz_top = H - beam * 0.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_beveled_box(
                f"post_{sx}_{sy}", (beam, beam, H),
                center=(sx * hx, sy * hx, H * 0.5), bevel=0.032, mat=mats["wood_frame"]
            ))
    for sz in (hz_bot, hz_top):
        for sy in (-1, 1):
            parts.append(add_beveled_box(
                f"rail_x_{sz}_{sy}", (W - beam * 0.5, beam, beam),
                center=(0, sy * hx, sz), bevel=0.028, mat=mats["wood_frame"]
            ))
        for sx in (-1, 1):
            parts.append(add_beveled_box(
                f"rail_y_{sz}_{sx}", (beam, W - beam * 0.5, beam),
                center=(sx * hx, 0, sz), bevel=0.028, mat=mats["wood_frame"]
            ))
    brk = beam * 1.18
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz_i, cz in enumerate((beam * 0.58, H - beam * 0.58)):
                parts.append(add_beveled_box(
                    f"bracket_{sx}_{sy}_{sz_i}", (brk, brk, beam * 1.12),
                    center=(sx * (hx + 0.008), sy * (hx + 0.008), cz),
                    bevel=0.026, mat=mats["iron_bracket"]
                ))
                parts.append(add_sphere(
                    f"nail_x_{sx}_{sy}_{sz_i}", 0.038,
                    center=(sx * (W * 0.5 + 0.018), sy * hx, cz),
                    segments=8, rings=6, mat=mats["brass"]
                ))
                parts.append(add_sphere(
                    f"nail_y_{sx}_{sy}_{sz_i}", 0.038,
                    center=(sx * hx, sy * (W * 0.5 + 0.018), cz),
                    segments=8, rings=6, mat=mats["brass"]
                ))
    obj = apply_modifiers_and_join(parts, "crate_wood")
    dims = ground_and_fit([obj], target_xyz=(1.5, 1.5, 1.5))
    return [obj], dims, {"category": "destructible_cover", "nodes": ["crate_wood"]}


# =====================================================================
# 5. sandbag_wall.glb — Target: 2.2 x 1.15 x 1.1 (front +Z)
# =====================================================================
def make_sculpted_sandbag(name, length, width, height, center, rot, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    for v in bm.verts:
        x, y, z = v.co.x * 2.0, v.co.y * 2.0, v.co.z * 2.0
        mag = math.sqrt(x * x + y * y + z * z)
        if mag > 1e-5:
            x = x * 0.42 + (x / mag) * 0.58
            y = y * 0.42 + (y / mag) * 0.58
            z = z * 0.42 + (z / mag) * 0.58
        ax = abs(x)
        if ax > 0.65:
            pinch = 1.0 - 0.52 * ((ax - 0.65) / 0.35) ** 1.4
            z *= pinch
            y *= (0.78 + 0.22 * pinch)
        z *= (0.78 if z < 0 else 1.08)
        z -= 0.08 * (1.0 - x * x) * (1.0 if z > 0 else 0.0)
        v.co.x = x * length * 0.5
        v.co.y = y * width * 0.5
        v.co.z = z * height * 0.5
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops:
            u = (l.vert.co.x / max(length, 1e-5)) + 0.5
            v_coord = (l.vert.co.y / max(width, 1e-5)) + 0.5 + (l.vert.co.z / max(height, 1e-5)) * 0.35
            l[uv_layer].uv = (u, v_coord)
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot, 'XYZ')
    return obj


def build_sandbag_wall(mats):
    parts = []
    rng = random.Random(505)
    bag_l, bag_w, bag_h = 0.74, 0.50, 0.34
    # Front faces -Y in Blender (+Z in Three.js)
    for dy_i, dy in enumerate((-0.24, 0.24)):
        for i, bx in enumerate((-0.68, 0.0, 0.68)):
            parts.append(make_sculpted_sandbag(
                f"bag_r0_{dy_i}_{i}",
                bag_l * rng.uniform(0.95, 1.05), bag_w * rng.uniform(0.96, 1.05), bag_h,
                center=(bx + rng.uniform(-0.02, 0.02), dy + rng.uniform(-0.02, 0.02), bag_h * 0.44),
                rot=(rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), rng.uniform(-0.08, 0.08)),
                mat=mats["burlap_tex"]
            ))
    for dy_i, dy in enumerate((-0.19, 0.19)):
        xs = (-0.38, 0.38) if dy_i == 1 else (-0.66, 0.0, 0.66)
        for i, bx in enumerate(xs):
            parts.append(make_sculpted_sandbag(
                f"bag_r1_{dy_i}_{i}",
                bag_l * rng.uniform(0.96, 1.06), bag_w * rng.uniform(0.95, 1.05), bag_h,
                center=(bx, dy, bag_h * 1.24),
                rot=(rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(-0.09, 0.09)),
                mat=mats["burlap_tex"]
            ))
    for i, bx in enumerate((-0.58, 0.0, 0.58)):
        parts.append(make_sculpted_sandbag(
            f"bag_r2_{i}",
            bag_l * rng.uniform(0.95, 1.05), bag_w * 1.04, bag_h * 1.02,
            center=(bx, rng.uniform(-0.03, 0.03), bag_h * 2.02),
            rot=(rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), rng.uniform(-0.08, 0.08)),
            mat=mats["burlap_tex"]
        ))
    # Rear bracing stakes behind barricade (+Y in Blender -> -Z rear in Three.js)
    for sx in (-1, 1):
        parts.append(add_cylinder(
            f"stake_{sx}", 0.085, 0.065, 1.12, segments=8,
            center=(sx * 0.96, 0.34, 0.54),
            rot=(-0.12, sx * 0.08, 0), bevel_caps=0.02, mat=mats["wood_stake"]
        ))
        parts.append(add_torus_ring(
            f"rope_{sx}", 0.090, 0.028, major_seg=12, minor_seg=6,
            center=(sx * 0.95, 0.30, 0.72),
            rot=(-0.12, sx * 0.08, 0), mat=mats["rope"]
        ))
    obj = apply_modifiers_and_join(parts, "sandbag_wall")
    dims = ground_and_fit([obj], target_xyz=(2.2, 1.15, 1.1))
    return [obj], dims, {"category": "destructible_cover", "nodes": ["sandbag_wall"]}


# =====================================================================
# 6. barrel_explosive.glb — Target: 0.95 dia x 1.35h
# =====================================================================
def build_barrel_explosive(mats):
    parts = []
    R = 0.44
    H = 1.28
    parts.append(add_cylinder(
        "drum_body", R, R, H, segments=24, center=(0, 0, H * 0.5),
        bevel_caps=0.024, mat=mats["barrel_tex"], uv_cyl=True
    ))
    for cz in (0.038, H - 0.022):
        parts.append(add_torus_ring(
            f"rim_{cz}", R * 1.02, 0.036, major_seg=24, minor_seg=10,
            center=(0, 0, cz), mat=mats["barrel_dark"]
        ))
    for rib_z in (H * 0.30, H * 0.70):
        parts.append(add_torus_ring(
            f"rib_{rib_z}", R * 1.005, 0.036, major_seg=24, minor_seg=10,
            center=(0, 0, rib_z), mat=mats["barrel_red"]
        ))
    parts.append(add_cylinder(
        "lid_top", R * 0.94, R * 0.94, 0.03, segments=20,
        center=(0, 0, H - 0.022), mat=mats["barrel_red"]
    ))
    parts.append(add_cylinder(
        "bung_main", 0.088, 0.082, 0.088, segments=10,
        center=(R * 0.42, -R * 0.18, H + 0.025),
        bevel_caps=0.016, mat=mats["yellow_paint"]
    ))
    parts.append(add_beveled_box(
        "bung_bar", (0.135, 0.036, 0.042),
        center=(R * 0.42, -R * 0.18, H + 0.072),
        bevel=0.008, mat=mats["brass"]
    ))
    parts.append(add_cylinder(
        "bung_vent", 0.044, 0.040, 0.064, segments=8,
        center=(-R * 0.42, R * 0.22, H + 0.018),
        bevel_caps=0.01, mat=mats["steel_bright"]
    ))
    obj = apply_modifiers_and_join(parts, "barrel_explosive")
    dims = ground_and_fit([obj], target_xyz=(0.95, 1.35, 0.95))
    return [obj], dims, {"category": "explosive_prop", "nodes": ["barrel_explosive"]}


# =====================================================================
# 7. tree_pine.glb — Target: ~2.4 dia x 4.2h
# =====================================================================
def make_scalloped_pine_tier(name, r_bottom, r_top, height, lobes, z_base, rot_z, mat):
    bm = bmesh.new()
    segs = lobes * 4
    rings_spec = [
        (0.00, r_bottom * 0.72, -height * 0.10, 0.0),
        (0.14, r_bottom * 1.00, 0.00, 1.0),
        (0.45, r_bottom * 0.76 + r_top * 0.24, height * 0.36, 0.55),
        (0.78, r_bottom * 0.34 + r_top * 0.66, height * 0.74, 0.20),
        (1.00, max(r_top, 0.025), height, 0.0),
    ]
    ring_verts = []
    for _, r_base, z_off, lobe_amp in rings_spec:
        rv = []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs + rot_z
            wave = math.cos(lobes * (2.0 * math.pi * i / segs))
            r = r_base * (1.0 + 0.16 * lobe_amp * wave)
            z = z_base + z_off - (0.075 * height * lobe_amp * max(0.0, wave))
            rv.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
        ring_verts.append(rv)
    for ri in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[ri], ring_verts[ri + 1]
        for i in range(segs):
            inext = (i + 1) % segs
            bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))
    bot_c = bm.verts.new((0, 0, z_base - height * 0.04))
    top_c = bm.verts.new((0, 0, z_base + height * 1.06))
    for i in range(segs):
        inext = (i + 1) % segs
        bm.faces.new((ring_verts[0][inext], ring_verts[0][i], bot_c))
        bm.faces.new((ring_verts[-1][i], ring_verts[-1][inext], top_c))
    return create_mesh_obj(name, bm, mat=mat, smooth=True)


def build_tree_pine(mats):
    parts = []
    parts.append(add_cylinder(
        "trunk", 0.34, 0.21, 1.38, segments=10,
        center=(0, 0, 0.69), bevel_caps=0.03, mat=mats["bark_pine"]
    ))
    for k in range(4):
        ang = k * math.pi * 0.5 + 0.35
        parts.append(add_beveled_box(
            f"root_{k}", (0.38, 0.20, 0.24),
            center=(math.cos(ang) * 0.28, math.sin(ang) * 0.28, 0.12),
            rot=(0, 0.25, ang), bevel=0.05, mat=mats["bark_pine"]
        ))
    tiers = [
        (1.06, 0.38, 1.24, 7, 0.96, 0.00, mats["pine_deep"]),
        (0.88, 0.30, 1.14, 7, 1.74, 0.45, mats["pine_mid"]),
        (0.68, 0.22, 1.02, 6, 2.48, 0.90, mats["pine_bright"]),
        (0.46, 0.04, 0.92, 5, 3.12, 0.25, mats["pine_tip"]),
    ]
    for idx, (rb, rt, h, lobes, zb, rz, m) in enumerate(tiers):
        parts.append(make_scalloped_pine_tier(f"tier_{idx}", rb, rt, h, lobes, zb, rz, m))
    obj = apply_modifiers_and_join(parts, "tree_pine")
    dims = ground_and_fit([obj], target_xyz=(2.4, 4.2, 2.4))
    return [obj], dims, {"category": "decor_prop", "nodes": ["tree_pine"]}


# =====================================================================
# 8. tree_palm.glb — Target: ~2.8 dia x 4.6h
# =====================================================================
def make_palm_frond(name, length, width, arch_h, droop, yaw, origin, mat):
    bm = bmesh.new()
    steps = 7
    rows = []
    for i in range(steps + 1):
        t = i / steps
        x = t * length
        z = arch_h * math.sin(t * math.pi * 0.78) - droop * (t ** 2.2)
        if t < 0.14:
            w = width * (0.16 + 0.55 * (t / 0.14))
        else:
            w = max(width * math.sin(((t - 0.08) / 0.92) * math.pi) ** 0.72, 0.008)
        if 0.52 < t < 0.65:
            w *= 0.84
        rows.append((
            bm.verts.new((x, -w, z - w * 0.28)),
            bm.verts.new((x, 0.0, z + w * 0.14)),
            bm.verts.new((x, w, z - w * 0.28)),
            bm.verts.new((x, 0.0, z - w * 0.12)),
        ))
    for i in range(steps):
        a, b = rows[i], rows[i + 1]
        bm.faces.new((a[0], b[0], b[1], a[1]))
        bm.faces.new((a[1], b[1], b[2], a[2]))
        bm.faces.new((a[2], b[2], b[3], a[3]))
        bm.faces.new((a[3], b[3], b[0], a[0]))
    bm.faces.new((rows[0][0], rows[0][1], rows[0][2], rows[0][3]))
    bm.faces.new((rows[-1][3], rows[-1][2], rows[-1][1], rows[-1][0]))
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(origin)
    obj.rotation_euler = Euler((0, 0, yaw), 'XYZ')
    return obj


def build_tree_palm(mats):
    parts = []
    n_segs = 7
    seg_h = 0.54
    cx = cy = cz = 0.0
    for i in range(n_segs):
        t = i / (n_segs - 1)
        r_bot = 0.30 - 0.11 * t
        r_top = 0.34 - 0.125 * t
        lean_x = math.sin(t * math.pi * 0.85) * 0.38
        lean_y = (t ** 1.4) * 0.12
        tilt_y = math.cos(t * math.pi * 0.85) * 0.22
        tilt_x = -0.08 * t
        seg_center = (lean_x, lean_y, (i + 0.5) * seg_h * 0.92)
        m = mats["bark_palm_a"] if (i % 2 == 0) else mats["bark_palm_b"]
        parts.append(add_cylinder(
            f"trunk_seg_{i}", r_bot, r_top, seg_h, segments=9,
            center=seg_center, rot=(tilt_x, tilt_y, i * 0.35),
            bevel_caps=0.032, mat=m
        ))
        cx, cy, cz = seg_center[0], seg_center[1], seg_center[2] + seg_h * 0.45

    parts.append(add_cylinder(
        "palm_base", 0.44, 0.30, 0.22, segments=10,
        center=(0, 0, 0.11), bevel_caps=0.04, mat=mats["bark_palm_b"]
    ))
    crown = (cx, cy, cz + 0.04)
    parts.append(add_sphere(
        "crown_hub", 0.25, center=crown, scale=(1, 1, 0.8),
        segments=10, rings=8, mat=mats["bark_palm_b"]
    ))
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0) + 0.55
        parts.append(add_sphere(
            f"coconut_{k}", 0.195,
            center=(crown[0] + math.cos(ang) * 0.24,
                    crown[1] + math.sin(ang) * 0.24,
                    crown[2] - 0.20),
            scale=(1.0, 0.96, 1.12), segments=10, rings=8, mat=mats["coconut"]
        ))
    for k in range(5):
        ang = k * (2.0 * math.pi / 5.0) + 0.2
        m = mats["palm_leaf"] if (k % 2 == 0) else mats["palm_leaf_hi"]
        parts.append(make_palm_frond(
            f"frond_low_{k}", length=1.42, width=0.38,
            arch_h=0.48, droop=0.76, yaw=ang,
            origin=(crown[0], crown[1], crown[2] + 0.06), mat=m
        ))
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0) + 0.85
        parts.append(make_palm_frond(
            f"frond_hi_{k}", length=1.08, width=0.32,
            arch_h=0.68, droop=0.44, yaw=ang,
            origin=(crown[0], crown[1], crown[2] + 0.12), mat=mats["palm_leaf_hi"]
        ))
    obj = apply_modifiers_and_join(parts, "tree_palm")
    dims = ground_and_fit([obj], target_xyz=(2.8, 4.6, 2.8))
    return [obj], dims, {"category": "decor_prop", "nodes": ["tree_palm"]}


# =====================================================================
# 9. rock_cluster.glb — Target: 2.4 x 1.6 x 2.2
# =====================================================================
def make_stylized_boulder(name, radius, scale, center, rot, seed, mat):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius)
    for v in bm.verts:
        f = 0.82 + 0.34 * rng.random()
        v.co.x *= scale[0] * f
        v.co.y *= scale[1] * f
        v.co.z *= scale[2] * f
        if v.co.z < -radius * scale[2] * 0.42:
            v.co.z = -radius * scale[2] * 0.42
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=radius * 0.09, segments=2,
                    affect='EDGES', clamp_overlap=True)
    obj = create_mesh_obj(name, bm, mat=mat, smooth=True)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rot, 'XYZ')
    wn = obj.modifiers.new("WeightedNormal", 'WEIGHTED_NORMAL')
    wn.weight = 60
    return obj


def build_rock_cluster(mats):
    parts = []
    parts.append(make_stylized_boulder(
        "rock_hero", 0.82, (1.12, 0.94, 1.05), (0.08, 0.0, 0.56),
        (0.08, -0.06, 0.35), seed=901, mat=mats["rock_a"]
    ))
    parts.append(make_stylized_boulder(
        "rock_side1", 0.56, (1.10, 1.0, 0.88), (-0.58, -0.32, 0.34),
        (-0.10, 0.12, 1.2), seed=902, mat=mats["rock_b"]
    ))
    parts.append(make_stylized_boulder(
        "rock_side2", 0.50, (1.05, 0.92, 0.82), (0.62, 0.36, 0.28),
        (0.12, 0.08, 2.1), seed=903, mat=mats["rock_c"]
    ))
    parts.append(make_stylized_boulder(
        "pebble_1", 0.25, (1.2, 0.9, 0.65), (-0.28, 0.64, 0.12),
        (0, 0, 0.7), seed=904, mat=mats["rock_c"]
    ))
    parts.append(make_stylized_boulder(
        "pebble_2", 0.22, (1.1, 1.0, 0.65), (0.32, -0.66, 0.10),
        (0, 0, 1.9), seed=905, mat=mats["rock_b"]
    ))
    for idx, (gx, gy, yaw) in enumerate([(-0.32, -0.58, 0.3), (0.54, -0.32, 1.9)]):
        for b in range(3):
            a = yaw + b * 2.1
            parts.append(add_cylinder(
                f"tuft_{idx}_{b}", 0.072, 0.010, 0.36, segments=5,
                center=(gx + math.cos(a) * 0.06, gy + math.sin(a) * 0.06, 0.18),
                rot=(math.sin(a) * 0.38, -math.cos(a) * 0.38, a),
                mat=mats["grass_accent"]
            ))
    obj = apply_modifiers_and_join(parts, "rock_cluster")
    dims = ground_and_fit([obj], target_xyz=(2.4, 1.6, 2.2))
    return [obj], dims, {"category": "decor_prop", "nodes": ["rock_cluster"]}


# =====================================================================
# 10. tank_trap.glb — Target: 1.6 x 1.4 x 1.6
# =====================================================================
def make_ibeam(name, length, width, height, rot, center, mat_steel, mat_tip):
    parts = []
    flange_t = height * 0.24
    web_t = width * 0.32
    parts.append(add_beveled_box(
        f"{name}_web", (length, web_t, height - flange_t * 1.4),
        center=(0, 0, 0), bevel=width * 0.08, segments=1, mat=mat_steel
    ))
    for sz in (-1, 1):
        parts.append(add_beveled_box(
            f"{name}_fl_{sz}", (length, width, flange_t),
            center=(0, 0, sz * (height * 0.5 - flange_t * 0.5)),
            bevel=width * 0.08, segments=1, mat=mat_steel
        ))
    parts.append(add_beveled_box(
        f"{name}_tip", (length * 0.24, width * 1.08, height * 1.08),
        center=(length * 0.35, 0, 0), bevel=width * 0.08, segments=1,
        mat=mat_tip, uv_box=True, uv_scale=0.85
    ))
    beam = apply_modifiers_and_join(parts, name)
    beam.rotation_euler = Euler(rot, 'XYZ')
    beam.location = Vector(center)
    return beam


def build_tank_trap(mats):
    parts = []
    L, W, H = 2.02, 0.23, 0.27
    for k in range(3):
        yaw = k * (2.0 * math.pi / 3.0) + 0.25
        off = 0.085
        cx = math.cos(yaw + math.pi * 0.5) * off
        cy = math.sin(yaw + math.pi * 0.5) * off
        parts.append(make_ibeam(
            f"girder_{k}", L, W, H,
            rot=(0.0, -0.68, yaw), center=(cx, cy, 0.70),
            mat_steel=mats["steel_mid"], mat_tip=mats["hazard_tex"]
        ))
    parts.append(add_beveled_box(
        "gusset_hub", (0.46, 0.46, 0.42),
        center=(0, 0, 0.70), rot=(0.2, 0.2, 0.4),
        bevel=0.048, mat=mats["steel_dark"]
    ))
    for k in range(6):
        ang = k * (math.pi / 3.0)
        parts.append(add_sphere(
            f"bolt_{k}", 0.054,
            center=(math.cos(ang) * 0.24, math.sin(ang) * 0.24, 0.70),
            segments=8, rings=6, mat=mats["steel_bright"]
        ))
    obj = apply_modifiers_and_join(parts, "tank_trap")
    dims = ground_and_fit([obj], target_xyz=(1.6, 1.4, 1.6))
    return [obj], dims, {"category": "decor_prop", "nodes": ["tank_trap"]}


# =====================================================================
# 11. radar_tower.glb — Target: ~2.4 x 5.2h, rotatable child node `dish`
# =====================================================================
def build_radar_tower(mats):
    base_parts = []
    # Concrete octagonal pad (~2.3m wide)
    base_parts.append(add_cylinder(
        "pad", 1.18, 1.10, 0.34, segments=8,
        center=(0, 0, 0.17), rot=(0, 0, math.pi / 8),
        bevel_caps=0.05, mat=mats["stone_mid"]
    ))
    base_parts.append(add_cylinder(
        "pad_trim", 0.98, 0.95, 0.15, segments=8,
        center=(0, 0, 0.38), rot=(0, 0, math.pi / 8),
        bevel_caps=0.025, mat=mats["hazard_tex"], uv_cyl=True
    ))
    z0, z1 = 0.40, 2.75
    r0, r1 = 0.78, 0.42
    for k in range(4):
        ang = (k + 0.5) * math.pi * 0.5
        p0 = Vector((math.cos(ang) * r0, math.sin(ang) * r0, z0))
        p1 = Vector((math.cos(ang) * r1, math.sin(ang) * r1, z1))
        diff = p1 - p0
        mid = (p0 + p1) * 0.5
        quat = diff.normalized().to_track_quat('Z', 'Y')
        base_parts.append(add_cylinder(
            f"leg_{k}", 0.105, 0.088, diff.length, segments=8,
            center=mid, rot=quat.to_euler(), mat=mats["steel_mid"]
        ))
    for lvl_t in (0.35, 0.70):
        zl = z0 + (z1 - z0) * lvl_t
        rl = r0 + (r1 - r0) * lvl_t
        base_parts.append(add_beveled_box(
            f"frame_{lvl_t}", (rl * 1.55, rl * 1.55, 0.14),
            center=(0, 0, zl), bevel=0.028, mat=mats["steel_dark"]
        ))
    base_parts.append(add_cylinder(
        "comms_pod", 0.62, 0.58, 0.80, segments=16,
        center=(0, 0, 3.06), bevel_caps=0.07, mat=mats["radar_blue"]
    ))
    base_parts.append(add_torus_ring(
        "pod_ring", 0.61, 0.058, major_seg=16, minor_seg=8,
        center=(0, 0, 2.82), mat=mats["radar_white"]
    ))
    base_parts.append(add_beveled_box(
        "screen_bezel", (0.48, 0.14, 0.34),
        center=(0, -0.56, 3.08), bevel=0.028, mat=mats["steel_dark"]
    ))
    base_parts.append(add_beveled_box(
        "screen_glow", (0.36, 0.07, 0.22),
        center=(0, -0.61, 3.08), bevel=0.015, mat=mats["glow_cyan"]
    ))
    pivot_z = 3.58
    base_parts.append(add_cylinder(
        "spindle", 0.21, 0.17, 0.28, segments=12,
        center=(0, 0, pivot_z - 0.04), bevel_caps=0.028, mat=mats["steel_dark"]
    ))
    base_obj = apply_modifiers_and_join(base_parts, "radar_base")

    # Separate rotatable child node named EXACTLY `dish` per scale contract!
    dish_parts = []
    dish_parts.append(add_beveled_box(
        "yoke", (0.28, 0.28, 0.38),
        center=(0, 0, 0.19), bevel=0.042, mat=mats["radar_orange"]
    ))
    bm = bmesh.new()
    segs_u = 18
    rings_r = [0.0, 0.28, 0.56, 0.80, 0.90]
    dish_verts = []
    for side_idx, thick in enumerate((0.0, 0.11)):
        shell = []
        for ri, r in enumerate(rings_r):
            depth = (r ** 2) * 0.38
            if ri == 0:
                shell.append([bm.verts.new((0, thick, 0))])
            else:
                ring = [bm.verts.new((math.cos(2.0 * math.pi * u / segs_u) * r,
                                      -depth + thick,
                                      math.sin(2.0 * math.pi * u / segs_u) * r))
                        for u in range(segs_u)]
                shell.append(ring)
        dish_verts.append(shell)
    for shell_idx, flip in ((0, False), (1, True)):
        sh = dish_verts[shell_idx]
        c0 = sh[0][0]
        for u in range(segs_u):
            un = (u + 1) % segs_u
            bm.faces.new((c0, sh[1][u], sh[1][un]) if not flip else (c0, sh[1][un], sh[1][u]))
        for ri in range(1, len(rings_r) - 1):
            for u in range(segs_u):
                un = (u + 1) % segs_u
                q = (sh[ri][u], sh[ri + 1][u], sh[ri + 1][un], sh[ri][un])
                bm.faces.new(q if not flip else tuple(reversed(q)))
    f_out, b_out = dish_verts[0][-1], dish_verts[1][-1]
    for u in range(segs_u):
        un = (u + 1) % segs_u
        bm.faces.new((f_out[u], b_out[u], b_out[un], f_out[un]))

    dish_bowl = create_mesh_obj("dish_bowl", bm, mat=mats["radar_white"], smooth=True)
    dish_bowl.location = Vector((0, -0.07, 0.76))
    dish_bowl.rotation_euler = Euler((0.26, 0, 0), 'XYZ')
    dish_parts.append(dish_bowl)

    dish_parts.append(add_torus_ring(
        "dish_rim", 0.89, 0.068, major_seg=20, minor_seg=8,
        center=(0, -0.34, 0.83), rot=(math.pi * 0.5 + 0.26, 0, 0),
        mat=mats["radar_orange"]
    ))
    dish_parts.append(add_cylinder(
        "feed_spike", 0.076, 0.038, 0.66, segments=8,
        center=(0, -0.36, 0.86), rot=(math.pi * 0.5 + 0.26, 0, 0),
        mat=mats["steel_dark"]
    ))
    dish_parts.append(add_sphere(
        "feed_orb", 0.115, center=(0, -0.64, 0.95),
        segments=10, rings=8, mat=mats["glow_cyan"]
    ))
    dish_parts.append(add_sphere(
        "blinker", 0.095, center=(0, 0.05, 1.56),
        segments=10, rings=8, mat=mats["glow_red"]
    ))

    dish_obj = apply_modifiers_and_join(dish_parts, "dish")
    dish_obj.parent = base_obj
    dish_obj.location = Vector((0, 0, pivot_z))

    all_objs = [base_obj, dish_obj]
    dims = ground_and_fit(all_objs, target_xyz=(2.4, 5.2, 2.4), center_xy=False, uniform=True)
    return all_objs, dims, {"category": "decor_prop", "nodes": ["radar_base", "dish"], "animatable": "dish"}


# =====================================================================
# 12. base_flag.glb — Target: ~1.2 x 3.8h, child node `flag_cloth`
# =====================================================================
def build_base_flag(mats):
    base_parts = []
    # Stepped octagonal pedestal (diameter ~1.18m, centered cleanly on X=0, Y=0)
    base_parts.append(add_cylinder(
        "ped_bot", 0.58, 0.53, 0.22, segments=8,
        center=(0, 0, 0.11), rot=(0, 0, math.pi / 8),
        bevel_caps=0.032, mat=mats["stone_dark"]
    ))
    base_parts.append(add_cylinder(
        "ped_mid", 0.46, 0.39, 0.22, segments=8,
        center=(0, 0, 0.31), rot=(0, 0, math.pi / 8),
        bevel_caps=0.032, mat=mats["radar_blue"]
    ))
    base_parts.append(add_torus_ring(
        "beacon_ring", 0.45, 0.042, major_seg=16, minor_seg=8,
        center=(0, 0, 0.27), mat=mats["glow_cyan"]
    ))
    base_parts.append(add_cylinder(
        "collar", 0.18, 0.14, 0.16, segments=12,
        center=(0, 0, 0.46), bevel_caps=0.02, mat=mats["brass"]
    ))
    pole_h = 3.06
    base_parts.append(add_cylinder(
        "pole", 0.075, 0.055, pole_h, segments=12,
        center=(0, 0, 0.46 + pole_h * 0.5), mat=mats["steel_bright"]
    ))
    pole_top = 0.46 + pole_h
    base_parts.append(add_torus_ring(
        "finial_ring", 0.088, 0.030, major_seg=12, minor_seg=8,
        center=(0, 0, pole_top - 0.03), mat=mats["brass"]
    ))
    base_parts.append(add_sphere(
        "finial_orb", 0.145, center=(0, 0, pole_top + 0.095),
        segments=14, rings=10, mat=mats["brass"]
    ))
    base_obj = apply_modifiers_and_join(base_parts, "flag_pole")

    # Sculpted wavy 3D stylized cartoon pennant banner (`flag_cloth`)
    bm = bmesh.new()
    nx, nz = 10, 4
    flag_len = 1.28
    flag_h = 0.76
    thick = 0.042
    front_grid, back_grid = [], []
    for iz in range(nz + 1):
        vf = iz / nz
        f_row, b_row = [], []
        for ix in range(nx + 1):
            uf = ix / nx
            taper = 1.0 - 0.16 * uf
            x = uf * flag_len
            z = (vf - 0.5) * flag_h * taper
            wave = math.sin(uf * math.pi * 1.85) * 0.14 * (uf ** 0.7)
            if ix == nx:
                x -= (1.0 - abs(vf - 0.5) * 2.0) * 0.16
            f_row.append(bm.verts.new((x, wave - thick * 0.5, z)))
            b_row.append(bm.verts.new((x, wave + thick * 0.5, z)))
        front_grid.append(f_row)
        back_grid.append(b_row)

    uv_layer = bm.loops.layers.uv.verify()

    def add_quad_uv(v0, v1, v2, v3, u0, u1, v_0, v_1):
        f = bm.faces.new((v0, v1, v2, v3))
        for l, uv in zip(f.loops, [(u0, v_0), (u1, v_0), (u1, v_1), (u0, v_1)]):
            l[uv_layer].uv = uv

    for iz in range(nz):
        v0, v1 = iz / nz, (iz + 1) / nz
        for ix in range(nx):
            u0, u1 = ix / nx, (ix + 1) / nx
            add_quad_uv(front_grid[iz][ix], front_grid[iz][ix + 1],
                        front_grid[iz + 1][ix + 1], front_grid[iz + 1][ix], u0, u1, v0, v1)
            add_quad_uv(back_grid[iz][ix + 1], back_grid[iz][ix],
                        back_grid[iz + 1][ix], back_grid[iz + 1][ix + 1], u1, u0, v0, v1)
    for ix in range(nx):
        bm.faces.new((back_grid[0][ix], back_grid[0][ix + 1], front_grid[0][ix + 1], front_grid[0][ix]))
        bm.faces.new((front_grid[nz][ix], front_grid[nz][ix + 1], back_grid[nz][ix + 1], back_grid[nz][ix]))
    for iz in range(nz):
        bm.faces.new((front_grid[iz][0], front_grid[iz + 1][0], back_grid[iz + 1][0], back_grid[iz][0]))
        bm.faces.new((back_grid[iz][nx], back_grid[iz + 1][nx], front_grid[iz + 1][nx], front_grid[iz][nx]))

    flag_obj = create_mesh_obj("flag_cloth", bm, mat=mats["flag_tex"], smooth=True)
    flag_obj.parent = base_obj
    flag_obj.location = Vector((0.055, 0.0, pole_top - flag_h * 0.56))

    all_objs = [base_obj, flag_obj]
    dims = ground_and_fit(all_objs, target_xyz=(1.2, 3.8, 1.2), center_xy=False, uniform=True)
    return all_objs, dims, {"category": "decor_prop", "nodes": ["flag_pole", "flag_cloth"], "animatable": "flag_cloth"}


# =====================================================================
# Showcase Studio Renderer (All 12 props on 4 biome ground tiles!)
# =====================================================================
def render_showcase(builders, prop_tex_dir, biome_tex_dir, preview_out):
    clear_scene()
    mats = get_materials(prop_tex_dir)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 960
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    scene.view_settings.exposure = 0.15

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = srgb_to_linear((0.52, 0.78, 0.98))
    bg.inputs["Strength"].default_value = 0.78

    # Dark crisp diorama stage floor
    add_beveled_box(
        "studio_floor", (60.0, 50.0, 0.4), center=(0, 0, -0.22),
        bevel=0.0, mat=make_mat("M_StudioFloor", (0.20, 0.26, 0.36), roughness=0.82)
    )

    biome_files = [
        ("meadow", "ground_meadow.png"),
        ("desert", "ground_desert.png"),
        ("snow", "ground_snow.png"),
        ("volcano", "ground_volcano.png"),
    ]
    col_x = [-6.6, -2.2, 2.2, 6.6]
    row_y = [4.4, 0.2, -4.0]  # back -> mid -> front

    for ci, (bname, fname) in enumerate(biome_files):
        fpath = os.path.join(biome_tex_dir, fname) if biome_tex_dir else ""
        bmat = make_tex_mat(f"M_Biome_{bname}", fpath, roughness=0.78) if (fpath and os.path.exists(fpath)) else mats["stone_light"]
        tile = add_beveled_box(
            f"biome_pad_{bname}", (4.15, 13.0, 0.30),
            center=(col_x[ci], 0.2, -0.15), bevel=0.09,
            mat=bmat, uv_box=True, uv_scale=1.0
        )
        mesh = tile.data
        uv_layer = mesh.uv_layers.active
        if uv_layer:
            for poly in mesh.polygons:
                if poly.normal.z > 0.7:
                    for li in poly.loop_indices:
                        v = mesh.vertices[mesh.loops[li].vertex_index].co
                        uv_layer.data[li].uv = ((v.x / 4.15 + 0.5) * 1.0, (v.y / 13.0 + 0.5) * 3.1)

    layout = [
        ("tree_pine", 0, 0, 0.20),
        ("tree_palm", 1, 0, -0.35),
        ("radar_tower", 2, 0, -0.45),
        ("base_flag", 3, 0, -0.35),

        ("wall_brick", 0, 1, 0.28),
        ("wall_steel", 1, 1, -0.25),
        ("rock_cluster", 2, 1, 0.35),
        ("bunker_corner", 3, 1, 0.25),

        ("crate_wood", 0, 2, 0.35),
        ("sandbag_wall", 1, 2, 0.16),
        ("barrel_explosive", 2, 2, -0.30),
        ("tank_trap", 3, 2, 0.30),
    ]
    builder_map = dict(builders)
    for name, ci, ri, yaw in layout:
        objs, _, _ = builder_map[name](mats)
        top = [o for o in objs if o.parent is None]
        for o in top:
            o.location.x += col_x[ci]
            o.location.y += row_y[ri]
            o.rotation_euler.z += yaw

    def add_light(name, ltype, energy, color, loc, rot, size=6.0):
        ld = bpy.data.lights.new(name=name, type=ltype)
        ld.energy = energy
        ld.color = color
        if ltype == 'AREA':
            ld.size = size
        elif ltype == 'SUN':
            ld.angle = 0.08
        lo = bpy.data.objects.new(name, ld)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = Euler(rot, 'XYZ')
        return lo

    add_light("KeySun", 'SUN', 3.6, (1.0, 0.96, 0.88), (12, -12, 18), (0.72, 0.12, 0.58))
    add_light("CoolFill", 'AREA', 950.0, (0.68, 0.86, 1.0), (-15, -7, 10), (0.85, 0.0, -0.95), size=12.0)
    add_light("WarmRim", 'AREA', 850.0, (1.0, 0.84, 0.62), (4, 15, 9), (-0.95, 0.0, 0.15), size=12.0)

    cam_data = bpy.data.cameras.new("ShowcaseCam")
    cam_data.lens = 42
    cam_obj = bpy.data.objects.new("ShowcaseCam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_pos = Vector((0.0, -20.2, 13.8))
    target = Vector((0.0, 0.6, 1.35))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(preview_out), exist_ok=True)
    scene.render.filepath = preview_out
    bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    os.makedirs(args.models_dir, exist_ok=True)

    builders = [
        ("wall_brick", build_wall_brick),
        ("wall_steel", build_wall_steel),
        ("bunker_corner", build_bunker_corner),
        ("crate_wood", build_crate_wood),
        ("sandbag_wall", build_sandbag_wall),
        ("barrel_explosive", build_barrel_explosive),
        ("tree_pine", build_tree_pine),
        ("tree_palm", build_tree_palm),
        ("rock_cluster", build_rock_cluster),
        ("tank_trap", build_tank_trap),
        ("radar_tower", build_radar_tower),
        ("base_flag", build_base_flag),
    ]

    manifest = {
        "gridTileSize": 2.0,
        "upAxis": "+Y",
        "forwardAxis": "+Z",
        "origin": "bottom-center (Y=0)",
        "assets": {},
        "textures": {},
    }

    for name, fn in builders:
        clear_scene()
        mats = get_materials(args.prop_tex_dir)
        objs, dims, meta = fn(mats)
        tris = count_tris(objs)
        out_path = os.path.join(args.models_dir, f"{name}.glb")
        export_glb(objs, out_path)
        size_kb = round(os.path.getsize(out_path) / 1024.0, 1)
        manifest["assets"][name] = {
            "file": f"./assets/models/env/{name}.glb",
            "category": meta["category"],
            "nodes": meta["nodes"],
            "animatable": meta.get("animatable", None),
            "dimensions": {"x": dims[0], "y": dims[1], "z": dims[2]},
            "triangles": tris,
            "sizeKB": size_kb,
        }
        print(f"[EXPORT] {name}.glb | dims={dims} | tris={tris} | {size_kb} KB")

    if args.biome_tex_dir and os.path.isdir(args.biome_tex_dir):
        for bname in ("meadow", "desert", "snow", "volcano"):
            fname = f"ground_{bname}.png"
            fpath = os.path.join(args.biome_tex_dir, fname)
            if os.path.exists(fpath):
                manifest["textures"][bname] = {
                    "file": f"./assets/textures/{fname}",
                    "resolution": "512x512",
                    "seamless": True,
                    "sizeKB": round(os.path.getsize(fpath) / 1024.0, 1),
                }

    manifest_path = os.path.join(args.models_dir, "env_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"[MANIFEST] Saved {manifest_path}")

    if args.preview_out:
        render_showcase(builders, args.prop_tex_dir, args.biome_tex_dir, args.preview_out)
        print(f"[PREVIEW] Rendered {args.preview_out}")


if __name__ == "__main__":
    main()
