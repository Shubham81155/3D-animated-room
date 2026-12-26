"""Shared helpers for the world builders. All coordinates are three.js ones (y up); V() converts to Blender."""
import math
import pathlib
import os
import random
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / "blender" / "cache"
OUT = ROOT / "assets" / "worlds"
rng = random.Random(7)


def V(x, y, z):
    return Vector((x, -z, y))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "FIXED"  # leave some of the computer free
    s.render.threads = max(1, (os.cpu_count() or 4) - 4)
    s.world = bpy.data.worlds.new("World")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)


# ---------------------------------------------------------------- materials
def _image(path, size, data, tint=None, name=None):
    img = bpy.data.images.load(str(path), check_existing=False)
    img.name = name or f"{path.parent.name}_{path.stem}"
    img.colorspace_settings.name = "Non-Color" if data else "sRGB"
    if img.size[0] > size:
        img.scale(size, size)
    if tint:
        px = np.empty(len(img.pixels), dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        px[:, :3] = np.clip(px[:, :3] * np.array(tint), 0, 1)
        img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def painted(name, rgb):
    """sRGB float array (h, w, 3), row 0 at the bottom -> packed image."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h)
    px = np.ones((h, w, 4), dtype=np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def pbr(name, slug, size=1024, tint=None, diffuse=None, normal=1.0):
    """Textured material. `diffuse` replaces the colour map (e.g. a painted tapestry)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, d = m.node_tree, CACHE / slug
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    def tex(img):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    col = tex(diffuse or _image(d / "diff.jpg", size, False, tint, name + "_diff"))
    nt.links.new(col.outputs[0], bsdf.inputs["Base Color"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex(_image(d / "arm.jpg", size // 2, True, name=name + "_arm")).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal
    nt.links.new(tex(_image(d / "nor.jpg", size, True, name=name + "_nor")).outputs[0], nm.inputs["Color"])
    nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
    return m


def plain(name, color, rough=0.5, metal=0.0, emit=None, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


# ---------------------------------------------------------------- geometry
def add(name, bm, mat, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    if me.uv_layers:
        me.uv_layers[0].name = "UVMap"
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def box(name, c, s, mat, tile=1.0, bevel=0.0, rot=None, grain="v"):
    """Box at centre c with size s. UVs are in metres / tile, the grain running along the longest side."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    size = Vector((s[0], s[2], s[1]))
    for v in bm.verts:
        v.co = Vector(v.co[i] * size[i] for i in range(3))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect="EDGES", profile=0.5)
    uv = bm.loops.layers.uv.new("UVMap")
    order = sorted(range(3), key=lambda i: -size[i])
    ou, ov = rng.random(), rng.random()
    for f in bm.faces:
        n = max(range(3), key=lambda i: abs(f.normal[i]))
        ax = [i for i in order if i != n]  # longest first
        for l in f.loops:
            a, b = l.vert.co[ax[0]] / tile + ou, l.vert.co[ax[1]] / tile + ov
            l[uv].uv = (b, a) if grain == "v" else (a, b)
    if rot is not None:
        bmesh.ops.transform(bm, matrix=rot.to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=V(*c), verts=bm.verts)
    return add(name, bm, mat)


def quad(name, corners, mat, uvs):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    f = bm.faces.new([bm.verts.new(V(*c)) for c in corners])
    for l, t in zip(f.loops, uvs):
        l[uv].uv = t
    return add(name, bm, mat)


def lathe(name, profile, at, mat, seg=12, smooth=True):
    """Turned shape from (radius, height) points."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = [[bm.verts.new(V(at[0] + r * math.cos(a), at[1] + h, at[2] + r * math.sin(a)))
              for a in (2 * math.pi * k / seg for k in range(seg))] for r, h in profile]
    for i in range(len(rings) - 1):
        for k in range(seg):
            q = [rings[i][k], rings[i][(k + 1) % seg], rings[i + 1][(k + 1) % seg], rings[i + 1][k]]
            f = bm.faces.new(q)
            for l, t in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                l[uv].uv = (t[0] / seg, t[1] / len(rings))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, mat, smooth)


def tube(name, pts, r, mat, seg=6, closed=False):
    """Bent rod through three.js points."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    P = [V(*p) for p in pts]
    n, rings = len(P), []
    for i, p in enumerate(P):
        a, b = (P[i - 1], P[(i + 1) % n]) if closed else (P[max(i - 1, 0)], P[min(i + 1, n - 1)])
        t = (b - a).normalized()
        u = t.cross(Vector((0, 0, 1)) if abs(t.z) < 0.95 else Vector((1, 0, 0))).normalized()
        w = t.cross(u)
        rings.append([bm.verts.new(p + r * (math.cos(x) * u + math.sin(x) * w))
                      for x in (2 * math.pi * k / seg for k in range(seg))])
    for i in range(n if closed else n - 1):
        for k in range(seg):
            A, B = rings[i], rings[(i + 1) % n]
            f = bm.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]))
            for l, t in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                l[uv].uv = (t[0] / seg, t[1] / n)
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, mat, True)


def cloth(name, at, w, h, mat, axis="x", face=1, folds=5, depth=0.06, nx=20, ny=8, tail=0.0):
    """Hanging cloth. `at` is the top centre; axis: the wall direction it spans; face: which way it looks."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    grid = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            u, v = i / nx, j / ny
            d = depth * (0.35 + 0.65 * v) * (0.5 + 0.5 * math.sin(u * folds * 2 * math.pi + 1.3 * math.sin(v * 2.2)))
            y = at[1] - v * h - tail * v * (1 - abs(2 * u - 1))
            s = (u - 0.5) * w
            p = (at[0] + s * face, y, at[2] + d * face) if axis == "x" else (at[0] + d * face, y, at[2] - s * face)
            row.append(bm.verts.new(V(*p)))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1], grid[j][i]))
            for l, t in zip(f.loops, ((i, j + 1), (i + 1, j + 1), (i + 1, j), (i, j))):
                l[uv].uv = (t[0] / nx, 1 - t[1] / ny)
    return add(name, bm, mat, True)


def import_model(slug, tris, size=512):
    """Poly Haven model, joined, moved to stand on the origin, decimated to about `tris` triangles."""
    before = set(bpy.data.objects)
    imgs = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=str(CACHE / slug / f"{slug}.gltf"))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    extras = [o for o in new if o.type != "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        w = o.matrix_world.copy()
        o.parent = None
        o.data.transform(w)
        o.matrix_world = Matrix()
        o.select_set(True)
        o.data.uv_layers[0].name = "UVMap"
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in extras:
        bpy.data.objects.remove(o)
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        mod = ob.modifiers.new("d", "DECIMATE")
        mod.ratio = tris / n
        bpy.ops.object.modifier_apply(modifier="d")
    co = np.array([v.co for v in ob.data.vertices])
    lo, hi = co.min(0), co.max(0)
    ob.data.transform(Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))))
    for img in set(bpy.data.images) - imgs:
        if img.size[0] > size:
            img.scale(size, size)
            img.pack()
    ob.name = slug
    return ob


def place(src, at, yaw=0.0, scale=1.0, pitch=0.0, lay=0.0):
    ob = src.copy()
    ob.data = src.data.copy()
    s = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    M = Matrix.Translation(V(*at)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "X") \
        @ Matrix.Rotation(lay, 4, "Y") @ Matrix.Diagonal((s[0], s[2], s[1], 1))
    ob.data.transform(M)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def light(at, watts, color, radius=0.05):
    d = bpy.data.lights.new("L", "POINT")
    d.energy, d.color, d.shadow_soft_size = watts, color, radius
    o = bpy.data.objects.new("L", d)
    o.location = V(*at)
    bpy.context.scene.collection.objects.link(o)


def area(at, look, size, watts, color):
    d = bpy.data.lights.new("A", "AREA")
    d.energy, d.color, d.shape = watts, color, "RECTANGLE"
    d.size, d.size_y = size
    o = bpy.data.objects.new("A", d)
    o.location = V(*at)
    o.rotation_euler = (V(*look) - V(*at)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)


# ---------------------------------------------------------------- bake + export
def _blur(px, valid, passes):
    """3x3 average inside UV islands only: removes bake noise without bleeding across seams."""
    for _ in range(passes):
        acc, wt = np.zeros_like(px), np.zeros(valid.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                w = np.roll(valid, (dy, dx), (0, 1)).astype(np.float32) * (2 - abs(dy)) * (2 - abs(dx))
                acc += np.roll(px, (dy, dx), (0, 1)) * w[..., None]
                wt += w
        px = np.where(valid[..., None], acc / np.maximum(wt, 1e-6)[..., None], px)
    return px


def bake_and_export(world, size=1024, samples=512, unlit=()):
    """Joins objects per material, bakes one shared lightmap, writes <world>.glb and <world>_light.webp.
    Materials named in `unlit` (flames, glass, neon) get no lightmap."""
    sc = bpy.context.scene
    groups = {}
    for o in [o for o in sc.objects if o.type == "MESH"]:
        groups.setdefault(o.data.materials[0].name if len(o.data.materials) == 1 else o.name, []).append(o)
    lit = []
    for mat, obs in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        obs[0].name = mat
        if mat not in unlit:
            lit.append(obs[0])

    bpy.ops.object.select_all(action="DESELECT")
    for o in lit:
        o.data.uv_layers.active = o.data.uv_layers.new(name="Light")
        o.select_set(True)
    bpy.context.view_layer.objects.active = lit[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=1.5 / size, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    img = bpy.data.images.new("bake", size, size, float_buffer=True, alpha=True)
    img.generated_color = (0, 0, 0, 0)
    for o in lit:
        for slot in o.material_slots:
            nt = slot.material.node_tree
            for n in nt.nodes:
                n.select = False
            t = nt.nodes.new("ShaderNodeTexImage")
            t.name, t.image, t.select = "BAKE", img, True
            uv = nt.nodes.new("ShaderNodeUVMap")
            uv.name, uv.uv_map = "BAKEUV", "Light"
            nt.links.new(uv.outputs[0], t.inputs[0])
            nt.nodes.active = t
        o.data.uv_layers["UVMap"].active_render = True
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 6
    sc.cycles.sample_clamp_indirect = 4
    sc.render.bake.margin = 0
    t0 = time.time()
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=0, use_clear=True)

    print("bake seconds", round(time.time() - t0))
    px = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(size, size, 4)
    valid, rgb = px[..., 3] > 0.5, _blur(px[..., :3].copy(), px[..., 3] > 0.5, 2)
    print("coverage", round(float(valid.mean()), 3), "mean", rgb[valid].mean(0))
    for _ in range(4):  # grow islands so filtering never picks up black
        acc, wt = np.zeros_like(rgb), np.zeros(valid.shape, np.float32)
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            w = np.roll(valid, d, (0, 1)).astype(np.float32)
            acc += np.roll(rgb, d, (0, 1)) * w[..., None]
            wt += w
        grow = ~valid & (wt > 0)
        rgb[grow] = acc[grow] / wt[grow][:, None]
        valid = valid | grow
    scale = float(np.percentile(rgb[valid].max(1), 99.7))
    x = np.clip(rgb / scale, 0, 1)
    enc = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)
    out = np.ones((size, size, 4), np.float32)
    out[..., :3] = enc
    save = bpy.data.images.new("light", size, size)
    save.pixels.foreach_set(out.ravel())
    save.filepath_raw = str(OUT / f"{world}_light.webp")
    save.file_format = "WEBP"
    OUT.mkdir(parents=True, exist_ok=True)
    save.save(quality=88)

    for o in lit:
        for slot in o.material_slots:
            nt = slot.material.node_tree
            for n in ("BAKE", "BAKEUV"):
                if n in nt.nodes:
                    nt.nodes.remove(nt.nodes[n])
    for o in list(sc.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o)
    sc["lightScale"] = scale
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f"{world}.glb"), export_format="GLB", export_extras=True, export_apply=True,
        export_image_format="WEBP", export_image_quality=80, export_animations=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14)
    print("lightScale", scale, "glb KB", (OUT / f"{world}.glb").stat().st_size // 1024)
