"""
Reusable Blender 5.2 BMesh stylized cartoon geometry, UV, and material helpers.

Coordinate convention:
  All builder functions accept Three.js Y-up coordinates (x, y_up, z_fwd).
  Helper `to_b(x, y, z)` maps them into Blender Z-up coordinates so that
  `bpy.ops.export_scene.gltf(..., export_yup=True)` produces exact Three.js
  Y-up meshes facing +Z (or -Z if FORWARD_SIGN == -1).
"""
from __future__ import annotations

import math
import os
from typing import List, Optional, Sequence, Tuple

import bpy
import bmesh
from mathutils import Matrix, Vector

# +1 => +Z forward in Three.js, -1 => -Z forward
FORWARD_SIGN: float = 1.0


def to_b(x: float, y_up: float, z_fwd: float) -> Vector:
    """Convert Three.js (x, y_up, z_fwd) into Blender (X, Y, Z) for export_yup=True."""
    return Vector((x * FORWARD_SIGN, -z_fwd * FORWARD_SIGN, y_up))


def reset_scene() -> None:
    """Clear all objects, meshes, materials, and orphan data blocks cleanly."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------------------------------------------------------------------------
# Material library (clean glTF 2.0 PBR Metallic-Roughness, mobile-friendly)
# ---------------------------------------------------------------------------

def make_pbr_material(
    name: str,
    base_color: Tuple[float, float, float, float] = (0.8, 0.8, 0.8, 1.0),
    metallic: float = 0.12,
    roughness: float = 0.42,
    tex_path: Optional[str] = None,
    emission: Optional[Tuple[float, float, float]] = None,
    emission_strength: float = 0.0,
    double_sided: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness

    if tex_path and os.path.exists(tex_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(tex_path, check_existing=True)
        try:
            img.colorspace_settings.name = "sRGB"
        except Exception:
            pass
        img.pack()
        tex.image = img
        tex.extension = "REPEAT"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str: str, alpha: float = 1.0) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def hex_rgb(hex_str: str) -> Tuple[float, float, float]:
    r, g, b, _ = hex_rgba(hex_str)
    return (r, g, b)


# ---------------------------------------------------------------------------
# BMesh normal verification, UV projection & smoothing helpers
# ---------------------------------------------------------------------------

def ensure_outward_normals(bm: bmesh.types.BMesh) -> None:
    """Guarantee consistent outward-facing normals on any submesh (uses signed volume for closed meshes)."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    # Check signed volume (positive => outward normals, negative => inverted!)
    is_closed = all(len(e.link_faces) == 2 for e in bm.edges)
    if is_closed and len(bm.faces) > 0:
        vol = bm.calc_volume(signed=True)
        if vol < 0.0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.normal_update()


def box_project_uvs(bm: bmesh.types.BMesh, faces: Optional[Sequence[bmesh.types.BMFace]] = None, uv_scale: float = 0.65) -> None:
    """Clean, deterministic tri-planar cubic UV projection in BMesh."""
    uv_layer = bm.loops.layers.uv.verify()
    target_faces = faces if faces is not None else list(bm.faces)
    for f in target_faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale + 0.5, co.y * uv_scale + 0.5
            elif ax >= ay and ax >= az:
                u, v = co.y * uv_scale + 0.5, co.z * uv_scale + 0.5
            else:
                u, v = co.x * uv_scale + 0.5, co.z * uv_scale + 0.5
            loop[uv_layer].uv = (u, v)


def finalize_bmesh_to_object(
    bm: bmesh.types.BMesh,
    name: str,
    materials: Sequence[bpy.types.Material],
    origin_three: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent: Optional[bpy.types.Object] = None,
    crease_angle_deg: float = 54.0,
) -> bpy.types.Object:
    """
    Convert a BMesh (whose individual submeshes already have verified outward normals)
    into a clean Blender Mesh Object with smooth shading + sharp edge split.
    """
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True

    if crease_angle_deg < 179.0:
        thresh = math.radians(crease_angle_deg)
        sharp_edges = [
            e for e in bm.edges
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh
        ]
        if sharp_edges:
            bmesh.ops.split_edges(bm, edges=sharp_edges)

    mesh = bpy.data.meshes.new(name=f"{name}_mesh")
    bm.to_mesh(mesh)
    bm.free()

    for m in materials:
        mesh.materials.append(m)

    obj = bpy.data.objects.new(name=name, object_data=mesh)
    bpy.context.scene.collection.objects.link(obj)

    loc_b = to_b(*origin_three)
    if parent is not None:
        obj.parent = parent
    obj.location = loc_b
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    return obj


def make_empty(
    name: str,
    origin_three: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    parent: Optional[bpy.types.Object] = None,
) -> bpy.types.Object:
    obj = bpy.data.objects.new(name=name, object_data=None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.25
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    obj.location = to_b(*origin_three)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    return obj


# ---------------------------------------------------------------------------
# Sculpted cartoon BMesh part builders
# ---------------------------------------------------------------------------

class MeshBuilder:
    """Accumulates stylized cartoon geometry parts into one clean multi-material BMesh."""

    def __init__(self, pivot_three: Tuple[float, float, float] = (0.0, 0.0, 0.0)):
        self.bm = bmesh.new()
        self.pivot = Vector(pivot_three)
        self.materials: List[bpy.types.Material] = []
        self._mat_map: dict[str, int] = {}

    def mat_idx(self, mat: bpy.types.Material) -> int:
        if mat.name not in self._mat_map:
            self._mat_map[mat.name] = len(self.materials)
            self.materials.append(mat)
        return self._mat_map[mat.name]

    def _p(self, x: float, y: float, z: float) -> Vector:
        """World Three.js point -> local Blender coordinate relative to this builder's pivot."""
        return to_b(x - self.pivot.x, y - self.pivot.y, z - self.pivot.z)

    def _add_submesh(
        self,
        sub_bm: bmesh.types.BMesh,
        mat: bpy.types.Material,
        uv_scale: float = 0.65,
        keep_existing_uv: bool = False,
    ) -> None:
        m_idx = self.mat_idx(mat)
        ensure_outward_normals(sub_bm)
        if not keep_existing_uv:
            box_project_uvs(sub_bm, uv_scale=uv_scale)
        for f in sub_bm.faces:
            f.material_index = m_idx

        src_uv = sub_bm.loops.layers.uv.verify()
        dst_uv = self.bm.loops.layers.uv.verify()

        vert_map = {}
        for v in sub_bm.verts:
            vert_map[v.index] = self.bm.verts.new(v.co)
        self.bm.verts.ensure_lookup_table()
        for f in sub_bm.faces:
            try:
                nf = self.bm.faces.new([vert_map[v.index] for v in f.verts])
                nf.material_index = f.material_index
                nf.smooth = True
                for sl, dl in zip(f.loops, nf.loops):
                    dl[dst_uv].uv = sl[src_uv].uv
            except ValueError:
                pass
        sub_bm.free()

    def _local_rot_matrix(self, rx_deg: float, ry_deg: float, rz_deg: float) -> Matrix:
        """Rotation matrix in Blender space corresponding to Three.js Euler (rx, ry, rz)."""
        s = FORWARD_SIGN
        T = Matrix((
            (s, 0.0, 0.0),
            (0.0, 0.0, -s),
            (0.0, 1.0, 0.0),
        ))
        R_three = (
            Matrix.Rotation(math.radians(ry_deg), 3, "Y")
            @ Matrix.Rotation(math.radians(rx_deg), 3, "X")
            @ Matrix.Rotation(math.radians(rz_deg), 3, "Z")
        )
        R_b = T @ R_three @ T.inverted()
        return R_b.to_4x4()

    def add_beveled_box(
        self,
        center: Tuple[float, float, float],
        size: Tuple[float, float, float],
        mat: bpy.types.Material,
        bevel: float = 0.05,
        segments: int = 1,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        uv_scale: float = 0.65,
        taper_top: Tuple[float, float] = (1.0, 1.0),
    ) -> None:
        """
        Chunky beveled armor box with guaranteed positive determinant & outward normals!
        In Blender space (aligned with export_yup): X=width, Y=depth, Z=height.
        """
        sub = bmesh.new()
        sx, sy, sz = size
        bmesh.ops.create_cube(sub, size=1.0)
        for v in sub.verts:
            bx = v.co.x * sx
            by = v.co.y * sz  # Blender Y maps to glTF -Z (same span!)
            bz = v.co.z * sy  # Blender Z maps to glTF +Y (up!)
            if bz > 0.0:
                bx *= taper_top[0]
                by *= taper_top[1]
            v.co = Vector((bx, by, bz))

        ensure_outward_normals(sub)

        if bevel > 0.0:
            max_b = min(sx, sy, sz) * 0.38
            b_amt = min(bevel, max_b)
            bmesh.ops.bevel(
                sub,
                geom=list(sub.edges),
                offset=b_amt,
                offset_type="OFFSET",
                segments=min(segments, 2),
                profile=0.55,
                affect="EDGES",
                clamp_overlap=True,
            )

        if any(abs(a) > 1e-4 for a in rot_deg):
            rot_m = self._local_rot_matrix(*rot_deg)
            bmesh.ops.transform(sub, matrix=rot_m, verts=sub.verts)

        shift = self._p(*center)
        bmesh.ops.translate(sub, vec=shift, verts=sub.verts)
        self._add_submesh(sub, mat, uv_scale=uv_scale)

    def add_extruded_side_profile(
        self,
        yz_points: Sequence[Tuple[float, float]],
        width_x: float,
        mat: bpy.types.Material,
        center_x: float = 0.0,
        bevel: float = 0.07,
        segments: int = 2,
        top_width_scale: float = 1.0,
        uv_scale: float = 0.55,
    ) -> None:
        """Extrude a 2D side-view silhouette [(y_up, z_fwd), ...] across X with optional upper slope taper."""
        sub = bmesh.new()
        half_w = width_x * 0.5
        ys = [p[0] for p in yz_points]
        y_min, y_max = min(ys), max(ys)
        y_span = max(1e-5, y_max - y_min)

        left_verts = []
        right_verts = []
        for y, z in yz_points:
            t = (y - y_min) / y_span
            w_scale = 1.0 + (top_width_scale - 1.0) * (t ** 1.2)
            wx = half_w * w_scale
            left_verts.append(sub.verts.new(self._p(center_x - wx, y, z)))
            right_verts.append(sub.verts.new(self._p(center_x + wx, y, z)))

        n = len(yz_points)
        sub.faces.new(left_verts)
        sub.faces.new(list(reversed(right_verts)))
        for i in range(n):
            j = (i + 1) % n
            sub.faces.new([left_verts[i], right_verts[i], right_verts[j], left_verts[j]])

        ensure_outward_normals(sub)
        if bevel > 0.0:
            bmesh.ops.bevel(
                sub,
                geom=list(sub.edges),
                offset=bevel,
                offset_type="OFFSET",
                segments=min(segments, 2),
                profile=0.55,
                affect="EDGES",
                clamp_overlap=True,
            )
        self._add_submesh(sub, mat, uv_scale=uv_scale)

    def add_extruded_top_profile(
        self,
        xz_points: Sequence[Tuple[float, float]],
        y_bottom: float,
        y_top: float,
        mat: bpy.types.Material,
        bevel: float = 0.06,
        segments: int = 2,
        top_scale_xz: Tuple[float, float] = (0.86, 0.86),
        top_offset_z: float = 0.0,
        uv_scale: float = 0.65,
    ) -> None:
        """Extrude a top-down 2D polygon [(x, z_fwd), ...] vertically with inward armor slope taper."""
        sub = bmesh.new()
        cx = sum(p[0] for p in xz_points) / len(xz_points)
        cz = sum(p[1] for p in xz_points) / len(xz_points)

        bot_verts = []
        top_verts = []
        for x, z in xz_points:
            bot_verts.append(sub.verts.new(self._p(x, y_bottom, z)))
            tx = cx + (x - cx) * top_scale_xz[0]
            tz = cz + (z - cz) * top_scale_xz[1] + top_offset_z
            top_verts.append(sub.verts.new(self._p(tx, y_top, tz)))

        n = len(xz_points)
        sub.faces.new(list(reversed(bot_verts)))
        sub.faces.new(top_verts)
        for i in range(n):
            j = (i + 1) % n
            sub.faces.new([bot_verts[i], bot_verts[j], top_verts[j], top_verts[i]])

        ensure_outward_normals(sub)
        if bevel > 0.0:
            bmesh.ops.bevel(
                sub,
                geom=list(sub.edges),
                offset=bevel,
                offset_type="OFFSET",
                segments=min(segments, 2),
                profile=0.58,
                affect="EDGES",
                clamp_overlap=True,
            )
        self._add_submesh(sub, mat, uv_scale=uv_scale)

    def add_lathe(
        self,
        origin: Tuple[float, float, float],
        profile: Sequence[Tuple[float, float]],
        mat: bpy.types.Material,
        axis: str = "Z",
        segments: int = 14,
        cap_start: bool = True,
        cap_end: bool = True,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        uv_scale: float = 0.85,
    ) -> None:
        """Revolve a 2D profile [(along_axis, radius), ...] around `axis` ('X', 'Y', or 'Z')."""
        sub = bmesh.new()
        segs = max(6, min(segments, 18))
        rings = []
        for along, rad in profile:
            ring = []
            r = max(0.0008, rad)
            for i in range(segs):
                ang = (2.0 * math.pi * i) / segs
                c, s = math.cos(ang) * r, math.sin(ang) * r
                if axis == "Z":
                    pt = to_b(c, s, along)
                elif axis == "Y":
                    pt = to_b(c, along, s)
                else:  # X
                    pt = to_b(along, s, c)
                ring.append(sub.verts.new(pt))
            rings.append(ring)

        for r_idx in range(len(rings) - 1):
            r0, r1 = rings[r_idx], rings[r_idx + 1]
            for i in range(segs):
                j = (i + 1) % segs
                sub.faces.new([r0[i], r0[j], r1[j], r1[i]])

        if cap_start and profile[0][1] > 0.001:
            sub.faces.new(list(reversed(rings[0])))
        if cap_end and profile[-1][1] > 0.001:
            sub.faces.new(rings[-1])

        if any(abs(a) > 1e-4 for a in rot_deg):
            rot_m = self._local_rot_matrix(*rot_deg)
            bmesh.ops.transform(sub, matrix=rot_m, verts=sub.verts)

        shift = self._p(*origin)
        bmesh.ops.translate(sub, vec=shift, verts=sub.verts)
        self._add_submesh(sub, mat, uv_scale=uv_scale)

    def add_torus_ring(
        self,
        center: Tuple[float, float, float],
        major_r: float,
        minor_rx: float,
        minor_ry: float,
        mat: bpy.types.Material,
        major_segs: int = 20,
        minor_segs: int = 8,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> None:
        """Closed solid torus ring in XZ plane (+Y axis) with guaranteed outward normals (great for halos/shield rings!)."""
        sub = bmesh.new()
        rings = []
        for i in range(major_segs):
            phi = (2.0 * math.pi * i) / major_segs
            cp, sp = math.cos(phi), math.sin(phi)
            ring = []
            for j in range(minor_segs):
                th = (2.0 * math.pi * j) / minor_segs
                r = major_r + math.cos(th) * minor_rx
                y = math.sin(th) * minor_ry
                ring.append(sub.verts.new(to_b(cp * r, y, sp * r)))
            rings.append(ring)

        for i in range(major_segs):
            ni = (i + 1) % major_segs
            for j in range(minor_segs):
                nj = (j + 1) % minor_segs
                sub.faces.new([rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]])

        if any(abs(a) > 1e-4 for a in rot_deg):
            bmesh.ops.transform(sub, matrix=self._local_rot_matrix(*rot_deg), verts=sub.verts)
        bmesh.ops.translate(sub, vec=self._p(*center), verts=sub.verts)
        self._add_submesh(sub, mat, uv_scale=1.2)

    def add_sphere(
        self,
        center: Tuple[float, float, float],
        radius: float,
        mat: bpy.types.Material,
        scale_xyz: Tuple[float, float, float] = (1.0, 1.0, 1.0),
        u_segs: int = 12,
        v_segs: int = 8,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        uv_scale: float = 0.8,
    ) -> None:
        sub = bmesh.new()
        bmesh.ops.create_uvsphere(sub, u_segments=min(u_segs, 14), v_segments=min(v_segs, 10), radius=radius)
        sx, sy, sz = scale_xyz
        for v in sub.verts:
            v.co = Vector((v.co.x * sx, v.co.y * sz, v.co.z * sy))
        if any(abs(a) > 1e-4 for a in rot_deg):
            bmesh.ops.transform(sub, matrix=self._local_rot_matrix(*rot_deg), verts=sub.verts)
        bmesh.ops.translate(sub, vec=self._p(*center), verts=sub.verts)
        self._add_submesh(sub, mat, uv_scale=uv_scale)

    def add_cylinder(
        self,
        center: Tuple[float, float, float],
        radius_a: float,
        radius_b: float,
        length: float,
        mat: bpy.types.Material,
        axis: str = "Y",
        segments: int = 12,
        bevel: float = 0.0,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
        uv_scale: float = 0.85,
    ) -> None:
        half = length * 0.5
        if bevel > 0.0 and length > bevel * 3:
            b = min(bevel, radius_a * 0.32, radius_b * 0.32, length * 0.24)
            prof = [
                (-half, max(0.002, radius_a - b)),
                (-half + b, radius_a),
                (half - b, radius_b),
                (half, max(0.002, radius_b - b)),
            ]
        else:
            prof = [(-half, radius_a), (half, radius_b)]
        self.add_lathe(center, prof, mat, axis=axis, segments=min(segments, 16), rot_deg=rot_deg, uv_scale=uv_scale)

    def add_star_badge(
        self,
        center: Tuple[float, float, float],
        outer_r: float,
        inner_r: float,
        thickness: float,
        mat: bpy.types.Material,
        rot_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> None:
        """Chunky beveled 3D 5-point hero star badge lying in XZ plane (+Y up) before rot_deg."""
        sub = bmesh.new()
        half_t = thickness * 0.5
        bot_v = []
        top_v = []
        for i in range(10):
            ang = math.pi / 2 + i * (math.pi / 5)
            r = outer_r if i % 2 == 0 else inner_r
            x = math.cos(ang) * r
            z = math.sin(ang) * r
            bot_v.append(sub.verts.new(to_b(x, -half_t, z)))
            top_v.append(sub.verts.new(to_b(x, half_t, z)))
        c_top = sub.verts.new(to_b(0.0, half_t * 1.45, 0.0))
        c_bot = sub.verts.new(to_b(0.0, -half_t, 0.0))
        for i in range(10):
            j = (i + 1) % 10
            sub.faces.new([top_v[i], top_v[j], c_top])
            sub.faces.new([bot_v[j], bot_v[i], c_bot])
            sub.faces.new([bot_v[i], bot_v[j], top_v[j], top_v[i]])
        if any(abs(a) > 1e-4 for a in rot_deg):
            bmesh.ops.transform(sub, matrix=self._local_rot_matrix(*rot_deg), verts=sub.verts)
        bmesh.ops.translate(sub, vec=self._p(*center), verts=sub.verts)
        self._add_submesh(sub, mat, uv_scale=1.5)

    def add_rivet_line(
        self,
        p0: Tuple[float, float, float],
        p1: Tuple[float, float, float],
        count: int,
        radius: float,
        mat: bpy.types.Material,
    ) -> None:
        """Place a neat line of lightweight chunky cartoon dome bolts between p0 and p1."""
        for i in range(count):
            t = i / max(1, count - 1) if count > 1 else 0.5
            x = p0[0] + (p1[0] - p0[0]) * t
            y = p0[1] + (p1[1] - p0[1]) * t
            z = p0[2] + (p1[2] - p0[2]) * t
            self.add_sphere((x, y, z), radius, mat, u_segs=6, v_segs=4)

    def add_track_unit(
        self,
        center_x: float,
        length_z: float,
        height_y: float,
        width_x: float,
        tread_mat: bpy.types.Material,
        wheel_rim_mat: bpy.types.Material,
        tire_mat: bpy.types.Material,
        steel_mat: bpy.types.Material,
        num_road_wheels: int = 4,
        cleat_count: int = 16,
        front_lift: float = 0.08,
    ) -> None:
        """
        Mobile-optimized detailed cartoon tank track assembly:
          - Smooth continuous track belt loop with arc-length V UVs (scrollable!)
          - Sculpted 3D raised rubber/steel tread cleats all around the perimeter
          - Recessed inner suspension beam
          - Front drive sprocket + rear idler wheel + layered road wheels
        """
        r_end = height_y * 0.45
        belt_thick = height_y * 0.13
        cleat_h = height_y * 0.055
        y_center = r_end + cleat_h
        half_flat = max(0.12, length_z * 0.5 - r_end)

        pts_2d: List[Tuple[float, float]] = []
        arc_segs = 5
        fy = y_center + front_lift
        fz = half_flat
        fr = r_end * 0.92
        for i in range(arc_segs + 1):
            ang = -math.pi * 0.5 + math.pi * (i / arc_segs)
            pts_2d.append((fy + math.sin(ang) * fr, fz + math.cos(ang) * fr))
        ry = y_center + front_lift * 0.65
        rz = -half_flat
        rr = r_end * 0.92
        for i in range(arc_segs + 1):
            ang = math.pi * 0.5 + math.pi * (i / arc_segs)
            pts_2d.append((ry + math.sin(ang) * rr, rz + math.cos(ang) * rr))

        min_y = min(p[0] for p in pts_2d)
        y_shift = cleat_h - min_y
        pts_2d = [(p[0] + y_shift, p[1]) for p in pts_2d]
        fy += y_shift
        ry += y_shift

        n = len(pts_2d)
        cy = sum(p[0] for p in pts_2d) / n
        cz = sum(p[1] for p in pts_2d) / n
        normals_2d = []
        cum_len = [0.0]
        for i in range(n):
            p_prev = pts_2d[(i - 1) % n]
            p_next = pts_2d[(i + 1) % n]
            ty = p_next[0] - p_prev[0]
            tz = p_next[1] - p_prev[1]
            ln = max(1e-6, math.hypot(ty, tz))
            ny, nz = tz / ln, -ty / ln
            if ny * (pts_2d[i][0] - cy) + nz * (pts_2d[i][1] - cz) < 0:
                ny, nz = -ny, -nz
            normals_2d.append((ny, nz))
            if i > 0:
                d = math.hypot(pts_2d[i][0] - pts_2d[i - 1][0], pts_2d[i][1] - pts_2d[i - 1][1])
                cum_len.append(cum_len[-1] + d)
        total_len = cum_len[-1] + math.hypot(pts_2d[0][0] - pts_2d[-1][0], pts_2d[0][1] - pts_2d[-1][1])

        # 1) Track belt loop with arc-length V UVs
        sub = bmesh.new()
        uv_layer = sub.loops.layers.uv.verify()
        hw = width_x * 0.5
        outer_l, outer_r, inner_l, inner_r = [], [], [], []
        for i in range(n):
            py, pz = pts_2d[i]
            ny, nz = normals_2d[i]
            iy, iz = py - ny * belt_thick, pz - nz * belt_thick
            outer_l.append(sub.verts.new(self._p(center_x - hw, py, pz)))
            outer_r.append(sub.verts.new(self._p(center_x + hw, py, pz)))
            inner_l.append(sub.verts.new(self._p(center_x - hw * 0.94, iy, iz)))
            inner_r.append(sub.verts.new(self._p(center_x + hw * 0.94, iy, iz)))

        v_repeats = 4.0
        for i in range(n):
            j = (i + 1) % n
            v0 = (cum_len[i] / total_len) * v_repeats
            v1 = ((cum_len[j] if j > 0 else total_len) / total_len) * v_repeats

            f_out = sub.faces.new([outer_l[i], outer_r[i], outer_r[j], outer_l[j]])
            for lp, uv in zip(f_out.loops, [(0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1)]):
                lp[uv_layer].uv = uv
            f_in = sub.faces.new([inner_r[i], inner_l[i], inner_l[j], inner_r[j]])
            for lp, uv in zip(f_in.loops, [(0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1)]):
                lp[uv_layer].uv = uv
            f_sl = sub.faces.new([inner_l[i], outer_l[i], outer_l[j], inner_l[j]])
            for lp, uv in zip(f_sl.loops, [(0.05, v0), (0.2, v0), (0.2, v1), (0.05, v1)]):
                lp[uv_layer].uv = uv
            f_sr = sub.faces.new([outer_r[i], inner_r[i], inner_r[j], outer_r[j]])
            for lp, uv in zip(f_sr.loops, [(0.8, v0), (0.95, v0), (0.95, v1), (0.8, v1)]):
                lp[uv_layer].uv = uv

        self._add_submesh(sub, tread_mat, keep_existing_uv=True)

        # 2) Raised 3D tread cleats (clean lightweight chamfered bars, 12 tris each!)
        eff_cleats = max(12, int(cleat_count * 0.78))
        cleat_w = width_x * 1.04
        cleat_len = (total_len / eff_cleats) * 0.40
        for c_idx in range(eff_cleats):
            target_s = (c_idx / eff_cleats) * total_len
            seg_i = 0
            for k in range(n):
                s0 = cum_len[k]
                s1 = cum_len[k + 1] if k + 1 < n else total_len
                if s0 <= target_s <= s1:
                    seg_i = k
                    frac = (target_s - s0) / max(1e-6, s1 - s0)
                    break
            else:
                frac = 0.0
            j = (seg_i + 1) % n
            py = pts_2d[seg_i][0] + (pts_2d[j][0] - pts_2d[seg_i][0]) * frac
            pz = pts_2d[seg_i][1] + (pts_2d[j][1] - pts_2d[seg_i][1]) * frac
            ny = normals_2d[seg_i][0] + (normals_2d[j][0] - normals_2d[seg_i][0]) * frac
            nz = normals_2d[seg_i][1] + (normals_2d[j][1] - normals_2d[seg_i][1]) * frac
            nlen = max(1e-6, math.hypot(ny, nz))
            ny, nz = ny / nlen, nz / nlen
            rx_deg = math.degrees(math.atan2(nz, ny))
            self.add_beveled_box(
                (center_x, py + ny * (cleat_h * 0.45), pz + nz * (cleat_h * 0.45)),
                (cleat_w, cleat_h, cleat_len),
                tread_mat,
                bevel=0.0,
                rot_deg=(rx_deg, 0.0, 0.0),
                uv_scale=1.2,
                taper_top=(0.94, 0.76),
            )

        # 3) Inner recessed steel track chassis block
        self.add_beveled_box(
            (center_x, y_center + front_lift * 0.25, 0.0),
            (width_x * 0.56, height_y * 0.48, length_z * 0.72),
            steel_mat,
            bevel=0.03,
            segments=1,
        )

        # 4) Drive sprocket (front) & idler wheel (rear)
        sprocket_r = fr - belt_thick * 0.85
        for wy, wz, rad in [(fy, fz, sprocket_r), (ry, rz, sprocket_r * 0.94)]:
            self.add_cylinder((center_x, wy, wz), rad, rad, width_x * 0.86, tire_mat, axis="X", segments=12, bevel=0.02)
            self.add_cylinder((center_x, wy, wz), rad * 0.66, rad * 0.66, width_x * 0.94, wheel_rim_mat, axis="X", segments=12)
            self.add_cylinder((center_x, wy, wz), rad * 0.30, rad * 0.30, width_x * 1.04, steel_mat, axis="X", segments=8)

        # 5) Bottom road wheels
        rw_r = r_end * 0.68
        rw_y = cleat_h + belt_thick + rw_r * 0.90
        z_span = half_flat * 1.48
        for i in range(num_road_wheels):
            t = i / max(1, num_road_wheels - 1) if num_road_wheels > 1 else 0.5
            wz = -z_span * 0.5 + z_span * t
            self.add_cylinder((center_x, rw_y, wz), rw_r, rw_r, width_x * 0.88, tire_mat, axis="X", segments=12, bevel=0.02)
            self.add_cylinder((center_x, rw_y, wz), rw_r * 0.64, rw_r * 0.64, width_x * 0.96, wheel_rim_mat, axis="X", segments=10)
            self.add_cylinder((center_x, rw_y, wz), rw_r * 0.28, rw_r * 0.28, width_x * 1.04, steel_mat, axis="X", segments=8)

        # 6) Top return rollers
        top_y = max(p[0] for p in pts_2d) - belt_thick - r_end * 0.24
        for rz_off in (-half_flat * 0.42, half_flat * 0.42):
            self.add_cylinder((center_x, top_y, rz_off), r_end * 0.24, r_end * 0.24, width_x * 0.80, steel_mat, axis="X", segments=8)

    def build_object(
        self,
        name: str,
        parent: Optional[bpy.types.Object] = None,
        local_origin_three: Optional[Tuple[float, float, float]] = None,
        crease_angle_deg: float = 54.0,
    ) -> bpy.types.Object:
        orig = local_origin_three if local_origin_three is not None else (self.pivot.x, self.pivot.y, self.pivot.z)
        return finalize_bmesh_to_object(
            self.bm,
            name=name,
            materials=self.materials,
            origin_three=orig,
            parent=parent,
            crease_angle_deg=crease_angle_deg,
        )
