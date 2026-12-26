"""Medieval stone hall. Run: blender -b --factory-startup -P blender/medieval.py [-- draft]"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import *  # noqa: E402,F403

DRAFT = "draft" in sys.argv
FLOOR, CEIL, W = -2.5, 4.5, 6.5
FIRE = (1.0, 0.66, 0.36)
reset()

stone = pbr("stone", "castle_wall_slates", tint=(0.72, 0.68, 0.64))
flags = pbr("floor", "monastery_stone_floor", tint=(0.8, 0.76, 0.72))
timber = pbr("timber", "rough_wood", 512, tint=(0.62, 0.47, 0.35))
planks = pbr("planks", "dark_wooden_planks", 512, tint=(0.95, 0.78, 0.62))
iron = plain("iron", (0.045, 0.042, 0.04), 0.5, 0.9)
brass = plain("brass", (0.72, 0.45, 0.14), 0.32, 1.0)
wax = plain("wax", (0.85, 0.74, 0.55), 0.6)
flame = plain("flame", (0, 0, 0), 1, 0, (1.0, 0.48, 0.12), 7.0)
moon = plain("moon", (0, 0, 0), 1, 0, (0.35, 0.5, 1.0), 1.6)

# ---- painted cloth
GOLD, RED, BLUE, INK = (np.array(c) for c in ((0.78, 0.57, 0.20), (0.48, 0.07, 0.08), (0.09, 0.15, 0.42), (0.10, 0.06, 0.12)))


def canvas(w, h, base):
    a = np.ones((h, w, 3)) * base
    y, x = np.mgrid[0:h, 0:w]
    u, v = (x + 0.5) / w, (y + 0.5) / h
    weave = 1 + 0.06 * np.sin(x * 2.1) * np.sin(y * 2.1) + np.random.default_rng(3).normal(0, 0.035, (h, w))
    return a, u, v, weave[..., None]


def tapestry():
    a, u, v, weave = canvas(512, 512, RED)
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    sm = (np.sin(u * 40 * math.pi) * np.sin(v * 40 * math.pi) > 0.55) & (edge > 0.13)
    a[sm] = RED * 1.55
    a[(edge > 0.02) & (edge < 0.115)] = GOLD
    a[(edge > 0.045) & (edge < 0.09)] = INK * 1.3
    zig = np.abs(((u + v) * 16) % 1 - 0.5) < 0.18
    a[(edge > 0.05) & (edge < 0.085) & zig] = GOLD
    d = np.abs(u - 0.5) + np.abs(v - 0.5)
    a[d < 0.33] = GOLD
    a[d < 0.305] = RED * 0.75
    r, th = np.hypot(u - 0.5, v - 0.5), np.arctan2(v - 0.5, u - 0.5)
    a[r < 0.10 + 0.10 * np.abs(np.cos(4 * th)) ** 1.5] = GOLD  # eight-ray sun
    a[r < 0.075] = INK
    a[np.abs(r - 0.048) < 0.008] = GOLD
    return painted("tapestry_diff", a * weave)


def banner():
    a, u, v, weave = canvas(256, 512, BLUE)
    a[np.abs(u - 0.5) > 0.44] = GOLD
    a[np.abs(u - 0.5) < 0.09] = GOLD
    r = np.hypot(u - 0.5, (v - 0.6) * 2)
    a[r < 0.30] = GOLD
    a[r < 0.26] = BLUE * 0.8
    a[(np.abs(u - 0.5) + np.abs(v - 0.6) * 2) < 0.18] = GOLD
    return painted("banner_diff", a * weave)


def rug():
    a, u, v, weave = canvas(512, 512, RED * 0.9)
    edge = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    a[edge < 0.16] = INK * 1.4
    a[(edge < 0.13) & (edge > 0.03)] = GOLD * 0.8
    a[(edge < 0.115) & (edge > 0.045) & (np.sin(u * 56) * np.sin(v * 56) > 0)] = RED * 0.6
    lat = np.abs(np.sin((u + v) * 9 * math.pi)) * np.abs(np.sin((u - v) * 9 * math.pi))
    a[(edge > 0.18) & (lat < 0.05)] = GOLD * 0.7
    a[(edge > 0.18) & (lat > 0.86)] = BLUE * 0.9
    return painted("rug_diff", a * weave)


tapestry_m = pbr("tapestry", "quatrefoil_jacquard_fabric", 512, diffuse=tapestry())
banner_m = pbr("banner", "quatrefoil_jacquard_fabric", 256, diffuse=banner())
rug_m = pbr("rug", "quatrefoil_jacquard_fabric", 512, diffuse=rug())

# ---- shell
T = 3.2


def wall(name, a, b):
    L = math.dist(a, b)
    quad(name, [(a[0], FLOOR, a[1]), (b[0], FLOOR, b[1]), (b[0], CEIL, b[1]), (a[0], CEIL, a[1])], stone,
         [(0, 0), (L / T, 0), (L / T, (CEIL - FLOOR) / T), (0, (CEIL - FLOOR) / T)])


wall("back", (-W, -W), (W, -W))
wall("right", (W, -W), (W, W))
wall("front", (W, W), (-W, W))
wall("left", (-W, W), (-W, -W))
f = 2 * W / 3.4
quad("floor", [(-W, FLOOR, W), (W, FLOOR, W), (W, FLOOR, -W), (-W, FLOOR, -W)], flags, [(0, 0), (f, 0), (f, f), (0, f)])
c = 2 * W / 2.6
quad("ceil", [(-W, CEIL, -W), (W, CEIL, -W), (W, CEIL, W), (-W, CEIL, W)], planks, [(0, 0), (0, c), (c, c), (c, 0)])

# plinth, stone piers, beams with braces
for s in (-1, 1):
    box("plinth", (0, FLOOR + 0.2, s * (W - 0.08)), (2 * W, 0.4, 0.16), stone, T, grain="u")
    box("plinth", (s * (W - 0.08), FLOOR + 0.2, 0), (0.16, 0.4, 2 * W), stone, T, grain="u")
BEAM_Y = 4.15
for z in (-5.7, -3, 0, 3, 5.7):
    box("beam", (0, BEAM_Y, z), (2 * W, 0.42, 0.42), timber, 1.5, 0.03)
    for s in (-1, 1):
        if abs(z) == 3:  # only these two leave the wall decorations clear
            box("pier", (s * (W - 0.19), 0.2, z), (0.38, 5.4, 0.62), stone, T, 0.03, grain="u")
            box("corbel", (s * (W - 0.32), 3.05, z), (0.64, 0.3, 0.74), stone, T, 0.05, grain="u")
            p0, p1 = V(s * (W - 0.45), 2.9, z), V(s * (W - 2.0), BEAM_Y - 0.1, z)
            q = (p1 - p0).to_track_quat("Z", "Y").to_matrix()
            m = (p0 + p1) / 2
            box("brace", (m.x, m.z, -m.y), (0.24, (p1 - p0).length, 0.24), timber, 1.5, 0.02, q)
box("ridge", (0, 4.3, 0), (0.46, 0.3, 2 * W), timber, 1.5, 0.03)

# arrow slits: glowing night behind a stone frame
for s, z in ((1, -4.6), (-1, -4.6)):
    x = s * (W - 0.05)
    box("moon", (s * (W - 0.02), 1.4, z), (0.04, 2.3, 0.26), moon)
    for dz in (-0.24, 0.24):
        box("jamb", (x, 1.4, z + dz), (0.3, 2.7, 0.22), stone, T, 0.03, grain="u")
    for y in (0.12, 2.68):
        box("sill", (x, y, z), (0.36, 0.24, 0.86), stone, T, 0.03, grain="u")
    area((s * (W - 0.25), 1.4, z), (s * 2, FLOOR, z + 2.4), (0.3, 2.2), 150, (0.42, 0.58, 1.0), "amb")


# ---- candles
def candle(x, y, z, h=0.2, r=0.028):
    lathe("candle", [(0.0, 0), (r, 0), (r, h), (r * 0.6, h + 0.006), (0.0, h - 0.004)], (x, y, z), wax, 8)
    lathe("flame", [(0.0, 0), (0.017, 0.02), (0.020, 0.04), (0.010, 0.085), (0.0, 0.125)], (x, y + h + 0.008, z), flame, 6)


def ring(cx, y, cz, r, n=20):
    return [(cx + r * math.cos(a), y, cz + r * math.sin(a)) for a in (2 * math.pi * k / n for k in range(n))]


def sconce(x, y, z, nx, nz):
    box("plate", (x + nx * 0.03, y - 0.1, z + nz * 0.03), (0.05 if nx else 0.16, 0.46, 0.05 if nz else 0.16), iron, 1, 0.012)
    pts = [(x + nx * d, y + h, z + nz * d) for d, h in ((0.04, -0.2), (0.16, -0.26), (0.28, -0.22), (0.32, -0.08), (0.32, 0.0))]
    tube("arm", pts, 0.018, iron)
    lathe("cup", [(0.0, 0), (0.05, 0.0), (0.085, 0.035), (0.075, 0.035), (0.0, 0.012)], (pts[-1][0], y, pts[-1][2]), iron, 12)
    candle(pts[-1][0], y + 0.012, pts[-1][2], 0.22, 0.034)
    light((x + nx * 0.42, y + 0.34, z + nz * 0.42), 48, FIRE)


for x in (-3.25, 3.25):
    sconce(x, 0.75, -W, 0, 1)
for s in (-1, 1):
    sconce(s * W, 0.75, -1.75, -s, 0)
    sconce(s * (W - 0.38), 0.75, 3, -s, 0)  # on the pier


def candelabrum(x, y, z, h, mat, spread, n, w):
    lathe("stem", [(0.0, 0), (h * 0.13, 0), (h * 0.13, h * 0.02), (h * 0.04, h * 0.06), (0.02, h * 0.12), (0.034, h * 0.3),
                   (0.018, h * 0.36), (0.018, h * 0.72), (0.036, h * 0.78), (0.016, h * 0.84), (0.016, h)], (x, y, z), mat, 10)
    for i in range(n):
        d = (i / (n - 1) * 2 - 1) * spread
        if abs(d) > 1e-3:
            tube("arm", [(x + d * a, y + h * b, z) for a, b in ((0, 0.74), (0.5, 0.68), (0.85, 0.74), (1, 0.86), (1, 1))], 0.012, mat)
        lathe("cup", [(0.0, 0), (0.03, 0.0), (0.055, 0.025), (0.045, 0.025), (0.0, 0.01)], (x + d, y + h, z), mat, 10)
        candle(x + d, y + h + 0.01, z, 0.2)
    light((x, y + h + 0.42, z), w, FIRE, 0.12)


candelabrum(4.1, -1.53, -5.4, 0.62, brass, 0.34, 5, 70)
candelabrum(-4.25, FLOOR, -5.75, 2.1, iron, 0.42, 3, 70)

# chandelier: iron wheel on chains
CY = 1.75
for r, y in ((0.95, CY), (0.95, CY + 0.1)):
    tube("wheel", ring(0, y, 0, r, 24), 0.022, iron, 6, True)
for k in range(8):
    a = 2 * math.pi * k / 8
    x, z = 0.95 * math.cos(a), 0.95 * math.sin(a)
    tube("post", [(x, CY - 0.03, z), (x, CY + 0.14, z)], 0.016, iron)
    lathe("cup", [(0.0, 0), (0.03, 0.0), (0.06, 0.03), (0.05, 0.03), (0.0, 0.01)], (x, CY + 0.13, z), iron, 10)
    candle(x, CY + 0.14, z, 0.18)
    if k % 2 == 0:
        tube("chain", [(x, CY + 0.1, z), (x * 0.05, CY + 1.55, z * 0.05)], 0.011, iron, 4)
        tube("spoke", [(x, CY, z), (0, CY, 0)], 0.016, iron)
tube("rod", [(0, CY + 1.5, 0), (0, CEIL - 0.3, 0)], 0.018, iron)
for a in range(4):
    light((0.7 * math.cos(a * math.pi / 2 + 0.8), CY + 0.5, 0.7 * math.sin(a * math.pi / 2 + 0.8)), 42, FIRE, 0.12)

# ---- cloth
cloth("tapestry", (0, 3.75, -W + 0.06), 4.6, 4.5, tapestry_m, "x", 1, 5, 0.09, 40, 10)
tube("pole", [(-2.55, 3.78, -W + 0.12), (2.55, 3.78, -W + 0.12)], 0.035, iron, 8)
for s in (-1, 1):
    lathe("knob", [(0, -0.07), (0.06, -0.03), (0.06, 0.03), (0, 0.07)], (s * 2.6, 3.78, -W + 0.12), brass, 10)
    cloth("banner", (s * (W - 0.06), 3.4, 0.6), 1.35, 3.4, banner_m, "z", -s, 3, 0.07, 16, 10, 0.4)
    tube("pole", [(s * (W - 0.12), 3.43, -0.2), (s * (W - 0.12), 3.43, 1.4)], 0.03, iron, 8)
box("rug", (0.1, FLOOR + 0.012, -0.1), (3.6, 0.024, 4.2), rug_m, 1)
o = bpy.data.objects["rug"]
for l in o.data.loops:
    p = o.data.vertices[l.vertex_index].co
    o.data.uv_layers[0].data[l.index].uv = ((p.x + 1.7) / 3.6, (p.y + 2.0) / 4.2)


# ---- furniture
def trestle(x, z, w, d, top, along):
    """Plank table with carved trestle legs; the long side runs along x or z."""
    n = max(3, round(min(w, d) / 0.3))
    y = top - 0.05
    for i in range(n):
        t = (i + 0.5) / n - 0.5
        if along == "x":
            box("plank", (x, y, z + t * d), (w - rng.random() * 0.05, 0.08, d / n - 0.012), timber, 1.4, 0.012)
        else:
            box("plank", (x + t * w, y, z), (w / n - 0.012, 0.08, d - rng.random() * 0.05), timber, 1.4, 0.012)
    L, D, h = (w, d, top - 0.09 - FLOOR) if along == "x" else (d, w, top - 0.09 - FLOOR)
    for s in (-1, 1):
        def at(u, v, yy):
            return (x + u, yy, z + v) if along == "x" else (x + v, yy, z + u)

        def dim(u, v, hh):
            return (u, hh, v) if along == "x" else (v, hh, u)
        u = s * (L / 2 - 0.35)
        box("foot", at(u, 0, FLOOR + 0.06), dim(0.14, D * 0.85, 0.12), timber, 1.4, 0.03)
        box("head", at(u, 0, FLOOR + h - 0.05), dim(0.14, D * 0.8, 0.1), timber, 1.4, 0.02)
        for v in (-0.2, 0.2):
            r = Matrix.Rotation((1 if v > 0 else -1) * 0.22, 3, "X" if along == "x" else "Y")
            box("leg", at(u, v * D, FLOOR + h / 2), dim(0.11, 0.13, h - 0.1), timber, 1.4, 0.02, r)
    if L > 1.6:
        box("rail", (x, FLOOR + h * 0.45, z), (L - 0.6, 0.12, 0.07) if along == "x" else (0.07, 0.12, L - 0.6), timber, 1.4, 0.015)


trestle(4.1, -5.4, 2.8, 1.1, -1.53, "x")
trestle(-3.3, 0.8, 1.2, 4.4, -1.6, "z")
trestle(-4.4, 0.8, 0.42, 3.8, -2.0, "z")
trestle(-2.2, 0.8, 0.42, 3.8, -2.0, "z")
for x, z in ((-3.4, 0.1), (-3.15, 1.2)):
    lathe("dish", [(0.0, 0), (0.05, 0), (0.09, 0.02), (0.085, 0.024), (0.0, 0.008)], (x, -1.6, z), brass, 12)
    candle(x, -1.592, z, 0.24, 0.032)
light((-3.28, -0.95, 0.65), 40, FIRE, 0.15)
GOBLET = [(0.0, 0), (0.042, 0), (0.04, 0.01), (0.01, 0.025), (0.01, 0.07), (0.036, 0.095), (0.046, 0.17), (0.041, 0.17), (0.03, 0.1), (0.0, 0.09)]
for x, z in ((-3.65, 0.5), (-2.95, 0.4), (-3.6, 1.9), (-2.98, 2.2), (3.2, -5.2)):
    lathe("goblet", GOBLET, (x, -1.61, z) if x < 0 else (x, -1.54, z), brass, 12)
for x, z, r in ((-3.3, 1.75, 0.17), (-3.35, -0.6, 0.2), (3.5, -5.55, 0.17)):
    y = -1.61 if x < 0 else -1.54
    lathe("bowl", [(0.0, 0), (r * 0.5, 0), (r, 0.075), (r * 0.94, 0.08), (r * 0.45, 0.02), (0.0, 0.015)], (x, y, z), brass, 14)

body, lid = import_model("treasure_chest", 6500, 1024, split=lambda n: "lid" in n)
place(body, (0, FLOOR, -5.25), 0, 1.75)
hinge = max(v.co.y for v in lid.data.vertices), min(v.co.z for v in lid.data.vertices)
prop(place(lid, (0, FLOOR, -5.25), 0, 1.75), "lid", (0, FLOOR + hinge[1] * 1.75, -5.25 - hinge[0] * 1.75))
bpy.data.objects.remove(body)
bpy.data.objects.remove(lid)
gold = plain("gold", (1.0, 0.68, 0.2), 0.28, 1.0)
for i in range(46):  # coins under the lid
    a, r = rng.random() * 6.28, rng.random() ** 0.5
    x, z = 0.62 * r * math.cos(a), 0.24 * r * math.sin(a)
    q = Matrix.Rotation(rng.uniform(-0.5, 0.5), 3, "X") @ Matrix.Rotation(rng.uniform(-0.5, 0.5), 3, "Y")
    o = lathe("coin", [(0, 0), (0.045, 0), (0.045, 0.012), (0, 0.012)], (0, 0, 0), gold, 8, False)
    o.data.transform(Matrix.Translation(V(x, FLOOR + 0.60 + 0.07 * (1 - r), -5.25 + z)) @ q.to_4x4())
barrel = import_model("wine_barrel_01", 1500)
for x, z, r, k in ((-5.55, 4.0, 0.3, 1.25), (-5.45, 5.3, 1.9, 1.25), (-4.25, 5.65, 3.0, 1.25), (5.6, -3.95, 0.8, 1.15), (5.55, 5.5, 2.2, 1.25)):
    place(barrel, (x, FLOOR, z), r, k)
bpy.data.objects.remove(barrel)
shield = import_model("kite_shield", 1500)
for s in (-1, 1):
    place(shield, (s * 4.55, 1.65, -W + 0.12), 0, 1.15)
bpy.data.objects.remove(shield)
door = import_model("large_castle_door", 3500, 1024)
place(door, (0, FLOOR, W - 0.12), math.pi, 1.45)
bpy.data.objects.remove(door)
light((0, 0.8, 5.2), 26, FIRE, 0.2)

if "noexport" not in sys.argv:
    bake_and_export("medieval", 512 if DRAFT else 1024, 8 if DRAFT else 128, unlit=("flame", "moon"))
