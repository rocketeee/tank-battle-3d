r"""
Main Blender 5.2 build script for tank-battle-3d stylized cartoon 3D tanks, pickups, and shells.

Usage (from project root):
  1) Generate cartoon textures (uses system Python with Pillow):
       python scripts/blender/tanks/textures.py <tex_dir>
  2) Build & export all GLBs + manifest + studio preview render:
       D:\Blender\blender.exe --background --factory-startup --python scripts/blender/build_tanks.py -- \
         --tex-dir <tex_dir> --out-dir public/assets/models/tanks --render-out <preview.png>
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from typing import Any, Callable, Dict, List, Tuple

import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from tanks import geom
from tanks.models_tanks import (
    build_boss_tank,
    build_enemy_heavy,
    build_enemy_scout,
    build_enemy_sniper,
    build_player_tank,
)
from tanks.models_items import (
    build_pickup_heal,
    build_pickup_rapid,
    build_pickup_shield,
    build_pickup_speed,
    build_shell_heavy,
    build_shell_standard,
)


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build stylized cartoon tank GLBs for tank-battle-3d")
    parser.add_argument("--tex-dir", required=True, help="Directory containing generated cartoon PNG textures")
    parser.add_argument("--out-dir", required=True, help="Output directory for exported .glb files and manifest.json")
    parser.add_argument("--render-out", default="", help="Optional PNG path for studio showcase preview render")
    parser.add_argument("--forward", choices=["+Z", "-Z"], default="+Z", help="Three.js forward axis")
    parser.add_argument("--scale", type=float, default=1.0, help="Uniform world scale multiplier")
    return parser.parse_args(argv)


def measure_scene_three() -> Dict[str, Any]:
    """Compute triangle count, node hierarchy, and world bounding box in Three.js Y-up coords."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    tri_count = 0
    nodes: List[Dict[str, Any]] = []

    for obj in bpy.context.scene.objects:
        world_loc = obj.matrix_world.translation
        loc_three = [round(world_loc.x, 4), round(world_loc.z, 4), round(-world_loc.y, 4)]
        nodes.append({
            "name": obj.name,
            "type": obj.type,
            "parent": obj.parent.name if obj.parent else None,
            "worldPos": loc_three,
        })
        if obj.type == "MESH":
            eval_obj = obj.evaluated_get(depsgraph)
            mesh = eval_obj.to_mesh()
            mesh.calc_loop_triangles()
            tri_count += len(mesh.loop_triangles)
            mw = obj.matrix_world
            for v in mesh.vertices:
                wp = mw @ v.co
                tx, ty, tz = wp.x, wp.z, -wp.y
                min_x, max_x = min(min_x, tx), max(max_x, tx)
                min_y, max_y = min(min_y, ty), max(max_y, ty)
                min_z, max_z = min(min_z, tz), max(max_z, tz)
            eval_obj.to_mesh_clear()

    if min_x == float("inf"):
        min_x = min_y = min_z = max_x = max_y = max_z = 0.0

    return {
        "triangles": tri_count,
        "bounds": {
            "min": [round(min_x, 3), round(min_y, 3), round(min_z, 3)],
            "max": [round(max_x, 3), round(max_y, 3), round(max_z, 3)],
            "size": [round(max_x - min_x, 3), round(max_y - min_y, 3), round(max_z - min_z, 3)],
        },
        "nodes": nodes,
    }


def apply_uniform_scale(scale: float) -> None:
    if abs(scale - 1.0) < 1e-6:
        return
    for obj in bpy.context.scene.objects:
        if obj.parent is None:
            obj.location *= scale
            obj.scale *= scale
    bpy.context.view_layer.update()


def snap_ground_to_zero() -> None:
    """Shift all root objects vertically (Blender Z = Three.js Y) so lowest vertex sits cleanly at Y = 0.000."""
    stats = measure_scene_three()
    min_y = stats["bounds"]["min"][1]
    if abs(min_y) > 1e-4:
        for obj in bpy.context.scene.objects:
            if obj.parent is None:
                obj.location.z -= min_y
        bpy.context.view_layer.update()


def export_glb(out_path: str) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
        export_animations=False,
        export_lights=False,
        export_cameras=False,
        export_extras=True,
    )


def render_studio_showcase(glb_dir: str, render_out: str) -> None:
    """
    Re-import every exported .glb into a rich stylized Supercell-style studio scene and render
    a crisp 1600x960 EEVEE preview verifying the actual exported GLBs!
    """
    geom.reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 960
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    transforms = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in transforms else "Standard"
    scene.view_settings.exposure = -0.35

    # Clean vibrant blue-slate studio sky so bright white/yellow/cyan pickups & tanks POP!
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new("ShaderNodeOutputWorld")
    wbg = wnt.nodes.new("ShaderNodeBackground")
    wbg.inputs["Color"].default_value = (*geom.hex_rgb("#5A85B8"), 1.0)
    wbg.inputs["Strength"].default_value = 0.75
    wnt.links.new(wbg.outputs["Background"], wout.inputs["Surface"])

    # Soft matte cool-blue studio diorama floor + sleek darker-slate display pedestals
    floor_mat = geom.make_pbr_material("StudioFloor", geom.hex_rgba("#7EA6CF"), metallic=0.04, roughness=0.78)
    ped_mat = geom.make_pbr_material("StudioPedestal", geom.hex_rgba("#384B63"), metallic=0.18, roughness=0.46)
    ped_rim_mat = geom.make_pbr_material("StudioPedRim", geom.hex_rgba("#90B8DF"), metallic=0.25, roughness=0.35)

    bpy.ops.mesh.primitive_plane_add(size=60.0, location=(0.0, 0.0, -0.005))
    floor = bpy.context.active_object
    floor.data.materials.append(floor_mat)

    def place_glb(
        filename: str,
        pos_three: Tuple[float, float, float],
        yaw_deg: float = 26.0,
        scale: float = 1.0,
        pedestal_r: float = 0.0,
    ) -> None:
        fpath = os.path.join(glb_dir, filename)
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=fpath)
        imported = [o for o in bpy.context.scene.objects if o not in before]
        roots = [o for o in imported if o.parent is None]

        anchor = bpy.data.objects.new(f"slot_{filename}", None)
        bpy.context.scene.collection.objects.link(anchor)
        anchor.location = geom.to_b(*pos_three)
        anchor.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
        anchor.scale = (scale, scale, scale)
        for r in roots:
            r.parent = anchor

        if pedestal_r > 0.0:
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=32,
                radius=pedestal_r,
                depth=0.10,
                location=(anchor.location.x, anchor.location.y, -0.05),
            )
            ped = bpy.context.active_object
            ped.data.materials.append(ped_mat)
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=32,
                radius=pedestal_r + 0.05,
                depth=0.05,
                location=(anchor.location.x, anchor.location.y, -0.075),
            )
            rim = bpy.context.active_object
            rim.data.materials.append(ped_rim_mat)

    # Balanced gallery composition with comfortable frame margins (ZERO cropped edges!)
    # Back row: Enemy Heavy (left), Boss Dreadnought (center), Enemy Sniper (right)
    place_glb("enemy_heavy.glb",  (-3.7, 0.0, -2.5), yaw_deg=26.0, pedestal_r=1.55)
    place_glb("boss_tank.glb",    ( 0.0, 0.0, -3.0), yaw_deg=16.0, pedestal_r=2.55)
    place_glb("enemy_sniper.glb", ( 3.7, 0.0, -2.4), yaw_deg=-28.0, pedestal_r=1.45)

    # Middle hero row: Hero Player Tank (left-center), Agile Enemy Scout (right-center)
    place_glb("player_tank.glb",  (-2.1, 0.0,  1.0), yaw_deg=30.0, pedestal_r=1.40)
    place_glb("enemy_scout.glb",  ( 2.0, 0.0,  1.0), yaw_deg=-28.0, pedestal_r=1.20)

    # Foreground showcase row (nicely tucked inside frame): 4 Pickups + 2 Shells
    place_glb("pickup_heal.glb",    (-3.75, 0.0, 3.25), yaw_deg=22.0,  scale=1.12, pedestal_r=0.58)
    place_glb("pickup_rapid.glb",   (-2.25, 0.0, 3.40), yaw_deg=-18.0, scale=1.12, pedestal_r=0.58)
    place_glb("pickup_shield.glb",  (-0.75, 0.0, 3.45), yaw_deg=15.0,  scale=1.12, pedestal_r=0.58)
    place_glb("pickup_speed.glb",   ( 0.75, 0.0, 3.45), yaw_deg=-20.0, scale=1.12, pedestal_r=0.58)
    place_glb("shell_standard.glb", ( 2.25, 0.44, 3.35), yaw_deg=-36.0, scale=1.95, pedestal_r=0.55)
    place_glb("shell_heavy.glb",    ( 3.75, 0.48, 3.20), yaw_deg=-36.0, scale=1.55, pedestal_r=0.58)

    # Crisp 3-Point Warm Cartoon Studio Lighting
    def add_light(
        name: str,
        ltype: str,
        pos_three: Tuple[float, float, float],
        target_three: Tuple[float, float, float],
        energy: float,
        color_hex: str,
        size: float = 5.0,
    ) -> None:
        ldata = bpy.data.lights.new(name=name, type=ltype)
        ldata.energy = energy
        ldata.color = geom.hex_rgb(color_hex)
        if ltype == "AREA":
            ldata.size = size
        elif ltype == "SUN":
            ldata.angle = math.radians(3.5)
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        bpy.context.scene.collection.objects.link(lobj)
        lobj.location = geom.to_b(*pos_three)
        direction = geom.to_b(*target_three) - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    add_light("KeySun",   "SUN",  (8.0, 14.0, 10.0),  (0.0, 0.6, 0.0), energy=2.5,   color_hex="#FFF4DC")
    add_light("FillArea", "AREA", (-11.0, 7.0, 9.0),  (0.0, 0.8, 0.0), energy=260.0, color_hex="#A8D4FF", size=9.0)
    add_light("RimArea",  "AREA", (1.0, 8.5, -12.0),  (0.0, 1.0, 0.0), energy=460.0, color_hex="#FFDDA8", size=11.0)

    # Slightly pulled-back Hero 3/4 Camera so all 11 models sit comfortably inside frame!
    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 38.0
    cam_obj = bpy.data.objects.new("StudioCam", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)
    cam_obj.location = geom.to_b(0.0, 6.9, 12.2)
    cam_dir = geom.to_b(0.0, 0.90, 0.25) - cam_obj.location
    cam_obj.rotation_euler = cam_dir.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    os.makedirs(os.path.dirname(render_out), exist_ok=True)
    scene.render.filepath = render_out
    bpy.ops.render.render(write_still=True)
    print(f"Rendered studio showcase preview: {render_out} ({os.path.getsize(render_out)/1024:.1f} KB)")


def main() -> None:
    args = parse_args()
    geom.FORWARD_SIGN = 1.0 if args.forward == "+Z" else -1.0

    builders: List[Tuple[str, str, Callable[[str], Dict[str, Any]]]] = [
        ("player_tank",    "tank",   build_player_tank),
        ("enemy_scout",    "tank",   build_enemy_scout),
        ("enemy_heavy",    "tank",   build_enemy_heavy),
        ("enemy_sniper",   "tank",   build_enemy_sniper),
        ("boss_tank",      "tank",   build_boss_tank),
        ("pickup_heal",    "pickup", build_pickup_heal),
        ("pickup_rapid",   "pickup", build_pickup_rapid),
        ("pickup_shield",  "pickup", build_pickup_shield),
        ("pickup_speed",   "pickup", build_pickup_speed),
        ("shell_standard", "shell",  build_shell_standard),
        ("shell_heavy",    "shell",  build_shell_heavy),
    ]

    os.makedirs(args.out_dir, exist_ok=True)
    manifest: Dict[str, Any] = {
        "coordinateSystem": {
            "up": "+Y",
            "forward": args.forward,
            "left": "+X" if args.forward == "+Z" else "-X",
            "unit": "meters",
            "groundY": 0.0,
        },
        "assets": {},
    }

    for name, category, builder_fn in builders:
        geom.reset_scene()
        meta = builder_fn(args.tex_dir)
        apply_uniform_scale(args.scale)
        if category == "tank":
            snap_ground_to_zero()
        stats = measure_scene_three()

        glb_file = f"{name}.glb"
        glb_path = os.path.join(args.out_dir, glb_file)
        export_glb(glb_path)
        size_bytes = os.path.getsize(glb_path)

        manifest["assets"][name] = {
            "file": glb_file,
            "path": f"./assets/models/tanks/{glb_file}",
            "category": category,
            "bytes": size_bytes,
            "kb": round(size_bytes / 1024.0, 1),
            "triangles": stats["triangles"],
            "bounds": stats["bounds"],
            "nodes": stats["nodes"],
            "meta": meta,
        }
        sz = stats["bounds"]["size"]
        print(
            f"[OK] {glb_file:20s} | {size_bytes/1024:6.1f} KB | {stats['triangles']:5d} tris | "
            f"size=({sz[0]:.2f}, {sz[1]:.2f}, {sz[2]:.2f}) | minY={stats['bounds']['min'][1]:.3f}"
        )

    manifest_path = os.path.join(args.out_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"Wrote manifest: {manifest_path}")

    if args.render_out:
        render_studio_showcase(args.out_dir, args.render_out)


if __name__ == "__main__":
    main()
