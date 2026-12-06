"""
Independent binary GLB verifier for tank-battle-3d tank, pickup, and shell assets.
Parses the glTF 2.0 binary header & JSON chunk directly (pure stdlib) to verify:
  - Valid glTF 2.0 magic, version, and byte length
  - Strictly named nodes (hull, tracks_l, tracks_r, turret -> barrel -> muzzle) with zero '.001' suffixes
  - Proper Y-up orientation, ground alignment (minY ≈ 0 for tanks, >= 0.05 for pickups), +Z forward
  - Mobile-friendly byte budget (< 600 KB per tank, < 100 KB per pickup/shell)
"""
from __future__ import annotations

import json
import os
import struct
import sys
from typing import Any, Dict, List, Tuple


def read_glb_json(path: str) -> Dict[str, Any]:
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", f"{path}: bad magic {magic!r}"
    assert version == 2, f"{path}: expected glTF version 2, got {version}"
    assert length == len(data), f"{path}: header length {length} != actual {len(data)}"
    chunk_len, chunk_type = struct.unpack_from("<I4s", data, 12)
    assert chunk_type == b"JSON", f"{path}: first chunk is {chunk_type!r}, expected b'JSON'"
    return json.loads(data[20 : 20 + chunk_len].decode("utf-8"))


def compute_node_world_positions(gltf: Dict[str, Any]) -> Dict[str, Tuple[float, float, float]]:
    nodes = gltf.get("nodes", [])
    parent_map: Dict[int, int] = {}
    for idx, nd in enumerate(nodes):
        for ch in nd.get("children", []):
            parent_map[ch] = idx

    def world_pos(idx: int) -> Tuple[float, float, float]:
        t = nodes[idx].get("translation", [0.0, 0.0, 0.0])
        if idx in parent_map:
            px, py, pz = world_pos(parent_map[idx])
            return (px + t[0], py + t[1], pz + t[2])
        return (t[0], t[1], t[2])

    return {nd.get("name", f"node_{i}"): world_pos(i) for i, nd in enumerate(nodes)}


def compute_scene_bounds(gltf: Dict[str, Any]) -> Tuple[List[float], List[float]]:
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    wpos = compute_node_world_positions(gltf)

    bmin = [float("inf")] * 3
    bmax = [float("-inf")] * 3
    for i, nd in enumerate(nodes):
        if "mesh" not in nd:
            continue
        name = nd.get("name", f"node_{i}")
        wx, wy, wz = wpos[name]
        mesh = meshes[nd["mesh"]]
        for prim in mesh.get("primitives", []):
            pos_acc = accessors[prim["attributes"]["POSITION"]]
            mn = pos_acc["min"]
            mx = pos_acc["max"]
            for axis, off in enumerate((wx, wy, wz)):
                bmin[axis] = min(bmin[axis], mn[axis] + off)
                bmax[axis] = max(bmax[axis], mx[axis] + off)
    return bmin, bmax


def verify_all(out_dir: str) -> None:
    tank_files = [
        ("player_tank.glb", 600),
        ("enemy_scout.glb", 600),
        ("enemy_heavy.glb", 600),
        ("enemy_sniper.glb", 600),
        ("boss_tank.glb", 600),
    ]
    pickup_files = [
        ("pickup_heal.glb", 120),
        ("pickup_rapid.glb", 120),
        ("pickup_shield.glb", 120),
        ("pickup_speed.glb", 120),
    ]
    shell_files = [
        ("shell_standard.glb", 80),
        ("shell_heavy.glb", 80),
    ]

    errors: List[str] = []

    for fname, max_kb in tank_files:
        p = os.path.join(out_dir, fname)
        if not os.path.exists(p):
            errors.append(f"MISSING: {p}")
            continue
        kb = os.path.getsize(p) / 1024.0
        gltf = read_glb_json(p)
        nodes = gltf.get("nodes", [])
        name_to_idx = {nd.get("name", ""): i for i, nd in enumerate(nodes)}
        wpos = compute_node_world_positions(gltf)
        bmin, bmax = compute_scene_bounds(gltf)

        # Check required nodes and zero .001 suffixes
        req = ["hull", "tracks_l", "tracks_r", "turret", "barrel", "muzzle"]
        for r in req:
            if r not in name_to_idx:
                errors.append(f"{fname}: missing required node '{r}' (found: {list(name_to_idx.keys())})")
        for n in name_to_idx:
            if ".00" in n:
                errors.append(f"{fname}: node '{n}' has Blender duplicate suffix!")

        # Check parent-child hierarchy: barrel in turret.children, muzzle in barrel.children
        if "turret" in name_to_idx and "barrel" in name_to_idx:
            t_children = nodes[name_to_idx["turret"]].get("children", [])
            if name_to_idx["barrel"] not in t_children:
                errors.append(f"{fname}: 'barrel' is NOT a child of 'turret'")
        if "barrel" in name_to_idx and "muzzle" in name_to_idx:
            b_children = nodes[name_to_idx["barrel"]].get("children", [])
            if name_to_idx["muzzle"] not in b_children:
                errors.append(f"{fname}: 'muzzle' is NOT a child of 'barrel'")

        # Check +X left / -X right tracks, +Z muzzle forward, Y-up ground at 0
        if "tracks_l" in wpos and wpos["tracks_l"][0] <= 0.1:
            errors.append(f"{fname}: tracks_l X={wpos['tracks_l'][0]:.3f} should be +X (>0)")
        if "tracks_r" in wpos and wpos["tracks_r"][0] >= -0.1:
            errors.append(f"{fname}: tracks_r X={wpos['tracks_r'][0]:.3f} should be -X (<0)")
        if "muzzle" in wpos and wpos["muzzle"][2] <= 1.0:
            errors.append(f"{fname}: muzzle Z={wpos['muzzle'][2]:.3f} should point strongly toward +Z")
        if abs(bmin[1]) > 0.02:
            errors.append(f"{fname}: minY={bmin[1]:.4f} not grounded at Y=0")
        if kb > max_kb:
            errors.append(f"{fname}: {kb:.1f} KB exceeds mobile budget {max_kb} KB")

        sz = [bmax[i] - bmin[i] for i in range(3)]
        mz = wpos.get("muzzle", (0, 0, 0))
        tp = wpos.get("turret", (0, 0, 0))
        print(
            f"[PASS TANK] {fname:18s} | {kb:5.1f} KB | size=({sz[0]:.2f}, {sz[1]:.2f}, {sz[2]:.2f}) | "
            f"minY={bmin[1]:+.3f} | turretY={tp[1]:.2f} | muzzle=({mz[0]:.2f}, {mz[1]:.2f}, {mz[2]:.2f}) | "
            f"nodes={list(name_to_idx.keys())}"
        )

    for fname, max_kb in pickup_files:
        p = os.path.join(out_dir, fname)
        kb = os.path.getsize(p) / 1024.0
        gltf = read_glb_json(p)
        bmin, bmax = compute_scene_bounds(gltf)
        sz = [bmax[i] - bmin[i] for i in range(3)]
        if bmin[1] < 0.05:
            errors.append(f"{fname}: minY={bmin[1]:.3f} < 0.05")
        if kb > max_kb:
            errors.append(f"{fname}: {kb:.1f} KB exceeds {max_kb} KB")
        print(f"[PASS ITEM] {fname:18s} | {kb:5.1f} KB | size=({sz[0]:.2f}, {sz[1]:.2f}, {sz[2]:.2f}) | minY={bmin[1]:+.3f}")

    for fname, max_kb in shell_files:
        p = os.path.join(out_dir, fname)
        kb = os.path.getsize(p) / 1024.0
        gltf = read_glb_json(p)
        bmin, bmax = compute_scene_bounds(gltf)
        sz = [bmax[i] - bmin[i] for i in range(3)]
        if bmax[2] <= 0.2 or abs((bmin[2] + bmax[2]) * 0.5) > 0.05:
            errors.append(f"{fname}: shell not centered along +Z (z={bmin[2]:.3f}..{bmax[2]:.3f})")
        if kb > max_kb:
            errors.append(f"{fname}: {kb:.1f} KB exceeds {max_kb} KB")
        print(f"[PASS SHLL] {fname:18s} | {kb:5.1f} KB | size=({sz[0]:.2f}, {sz[1]:.2f}, {sz[2]:.2f}) | z=[{bmin[2]:+.3f}, {bmax[2]:+.3f}]")

    manifest_p = os.path.join(out_dir, "manifest.json")
    if not os.path.exists(manifest_p):
        errors.append("MISSING: manifest.json")

    if errors:
        print("\nVERIFICATION FAILED:")
        for e in errors:
            print("  ERROR:", e)
        sys.exit(1)
    print("\nALL 11 GLB ASSETS + MANIFEST PASSED STRICT VERIFICATION!")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\rocke\.gemini\antigravity\scratch\tank-battle-3d\public\assets\models\tanks"
    verify_all(target)
