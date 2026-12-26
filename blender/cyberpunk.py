"""Neon apartment over a rainy city. Run: blender -b --factory-startup -P blender/cyberpunk.py [-- draft]"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import *  # noqa: E402,F403

DRAFT = "draft" in sys.argv
F, C, W = -2.5, 4.5, 6.5
CY, MG, OR = (0.02, 0.75, 1.0), (1.0, 0.03, 0.42), (1.0, 0.38, 0.08)
reset()

floor = pbr("floor", "concrete_floor_worn_001", 1024, tint=(.42, .45, .50))
panel = pbr("panel", "concrete_wall_008", 1024, tint=(.62, .68, .78))
metal = pbr("metal", "metal_plate_02", 512, tint=(.75, .82, .92))
sofa = pbr("sofa", "poly_wool_herringbone", 512, tint=(.62, .40, .85))
black = plain("black", (.014, .015, .018), .28, .3)
steel = plain("steel", (.30, .33, .37), .3, 1.0)
rubber = plain("rubber", (.02, .02, .022), .7)
glass = plain("tabletop", (.02, .03, .04), .06, .5)
neon_c = plain("neon_cyan", (0, 0, 0), 1, 0, CY, 5.5)
neon_m = plain("neon_magenta", (0, 0, 0), 1, 0, MG, 5.5)
neon_o = plain("neon_orange", (0, 0, 0), 1, 0, OR, 5.0)
nprng = np.random.default_rng(5)

# ---- shell with a big window in the back wall
WX, WY0, WY1 = 5.5, -1.0, 4.0
T = 3.0


def wallq(name, p, mat=panel, t=T):
    (ax, ay, az), (bx, by, bz) = p
    L, H = math.hypot(bx - ax, bz - az), by - ay
    quad(name, [(ax, ay, az), (bx, ay, bz), (bx, by, bz), (ax, by, az)], mat, [(0, ay / t), (L / t, ay / t), (L / t, by / t), (0, by / t)])


wallq("right", ((W, F, -W), (W, C, W)))
wallq("front", ((W, F, W), (-W, C, W)))
wallq("left", ((-W, F, W), (-W, C, -W)))
wallq("back", ((-W, F, -W), (W, WY0, -W)))
wallq("back", ((-W, WY1, -W), (W, C, -W)))
wallq("back", ((-W, WY0, -W), (-WX, WY1, -W)))
wallq("back", ((WX, WY0, -W), (W, WY1, -W)))
f = 13 / 3.2
quad("floor", [(-W, F, W), (W, F, W), (W, F, -W), (-W, F, -W)], floor, [(0, 0), (f, 0), (f, f), (0, f)])
quad("ceil", [(-W, C, -W), (W, C, -W), (W, C, W), (-W, C, W)], metal, [(0, 0), (0, 5), (5, 5), (5, 0)])
# window reveal, sill, mullions
for x in (-WX, WX):
    box("reveal", (x + math.copysign(.06, x), 1.5, -W - .2), (.12, 5.2, .5), black, 1, .01)
for y in (WY0, WY1):
    box("reveal", (0, y + math.copysign(.06, y), -W - .2), (11.2, .12, .5), black, 1, .01)
box("sill", (0, WY0 - .02, -W + .16), (11.3, .1, .36), metal, 2, .015, grain="u")
for x in (-1.85, 1.85):
    box("mullion", (x, 1.5, -W - .12), (.09, 5, .12), black, 1, .01)
# wall ribs and skirting
for z in (-4.4, -1.5, 1.5, 4.4):
    for s in (-1, 1):
        box("rib", (s * (W - .07), 1, z), (.14, 7, .3), metal, 2, .02)
for x in (-4.4, -1.5, 1.5, 4.4):
    box("rib", (x, 1, W - .07), (.3, 7, .14), metal, 2, .02)
for s in (-1, 1):
    box("skirt", (s * (W - .06), F + .16, 0), (.12, .32, 13), black, 1, .015)
box("skirt", (0, F + .16, W - .06), (13, .32, .12), black, 1, .015)


# ---- neon: thin tubes, with area lights doing the lighting in the bake
def strip(a, b, mat, color, look, watts, r=.028):
    tube("neon", [a, b], r, mat, 8)
    for s in (-1, 1):
        e = V(*(a if s < 0 else b))
        box("clip", (e.x, e.z, -e.y), (.1, .1, .1), rubber, 1, .015)
    m = [(p + q) / 2 for p, q in zip(a, b)]
    L = math.dist(a, b)
    n = max(1, round(L / 2.2))
    for i in range(n):
        u = (i + .5) / n
        p = [p0 + (q0 - p0) * u for p0, q0 in zip(a, b)]
        light([pp + l * .12 for pp, l in zip(p, look)], watts / n, color, .16)


for x in (-3, 3):
    strip((x, C - .12, -6.1), (x, C - .12, 6.1), neon_m, MG, (0, -1, 0), 170)
strip((-6.0, F + .38, -6.38), (6.0, F + .38, -6.38), neon_c, CY, (0, 0, 1), 95)
for s in (-1, 1):
    strip((s * 6.36, F + .38, -6.0), (s * 6.36, F + .38, 6.0), neon_c, CY, (-s, 0, 0), 100)
strip((-WX - .12, WY0 - .1, -6.4), (-WX - .12, WY1 + .1, -6.4), neon_c, CY, (0, 0, 1), 60)
strip((WX + .12, WY0 - .1, -6.4), (WX + .12, WY1 + .1, -6.4), neon_c, CY, (0, 0, 1), 60)
strip((-6.3, 1.1, 2.0), (-6.3, 1.1, 5.2), neon_m, MG, (1, 0, 0), 55)

# sign on the right wall: ring, bolt and a frame
sx = W - .22
box("board", (W - .08, 1.0, 0), (.08, 2.9, 2.5), black, 1, .03)
tube("neon", [(sx, 1.0 + 1.05 * math.sin(a), 1.05 * math.cos(a)) for a in (2 * math.pi * k / 40 for k in range(40))], .035, neon_m, 8, True)
tube("neon", [(sx, 1.78, -.22), (sx, 1.02, .30), (sx, 1.12, -.10), (sx, .22, .22)], .035, neon_c, 8)
tube("neon", [(sx, 1.0 + .82 * math.sin(a), .82 * math.cos(a)) for a in (math.radians(d) for d in range(200, 341, 10))], .022, neon_o, 6)
light((W - .6, 1.0, 0), 95, (1.0, .10, .55), .5)

# ---- desk with screens
desk = import_model("metal_office_desk", 3000)
place(desk, (3.9, F, -5.6), 0, 1.25)
bpy.data.objects.remove(desk)
DY = F + .79 * 1.25
screen = plain("screen", (0, 0, 0), 1, 0, (1, 1, 1), 1.6)
for x, z, yaw, w in ((3.35, -5.85, .16, 1.25), (4.68, -5.78, -.26, 1.0)):
    q = Matrix.Rotation(yaw, 3, "Z")
    at = V(x, DY + .52, z)

    def loc(dx, dy, dz):
        p = at + q @ V(dx, dy, dz)
        return (p.x, p.z, -p.y)
    box("bezel", loc(0, 0, 0), (w, .66, .05), black, 1, .012, q)
    box("stand", loc(0, -.36, -.06), (.07, .34, .05), steel, 1, .01, q)
    box("foot", loc(0, -.505, -.02), (.42, .025, .26), steel, 1, .008, q)
    h, k = w / 2 - .03, .3
    quad("screen", [loc(-h, -k, .028), loc(h, -k, .028), loc(h, k, .028), loc(-h, k, .028)], screen, [(0, 0), (1, 0), (1, 1), (0, 1)])
    light(loc(0, 0, .4), 16, (.25, .8, 1.0), .25)
box("keyboard", (3.45, DY + .02, -5.35), (.72, .035, .25), black, 1, .01)
for r in range(4):
    box("keys", (3.45, DY + .042, -5.44 + r * .056), (.66, .014, .042), rubber, 1, .004)
box("keyglow", (3.45, DY + .008, -5.35), (.76, .012, .29), neon_m, 1)
lathe("mug", [(0, 0), (.055, 0), (.06, .15), (.05, .15), (.045, .02), (0, .02)], (4.25, DY, -5.3), steel, 14)
chair = import_model("modern_arm_chair_01", 3000)
place(chair, (3.6, F, -3.95), math.pi - .35, 1.2)
bpy.data.objects.remove(chair)
tv = import_model("television_02", 1800)
box("crate", (-5.35, F + .4, -5.7), (1.1, .8, .9), metal, 1.2, .03)
place(tv, (-5.35, F + .8, -5.75), .45, 1.7)
bpy.data.objects.remove(tv)

# ---- sofa and glass table
X, Z = -5.25, -1.2
box("plinth", (X, F + .1, Z), (1.25, .2, 3.6), black, 1, .02)
box("seat", (X + .05, F + .32, Z), (1.35, .28, 3.7), sofa, .7, .07)
for k in (-1, 0, 1):
    box("cushion", (X + .14, F + .55, Z + k * 1.05), (1.1, .24, 1.03), sofa, .7, .08)
    box("cushion", (X - .33, F + .98, Z + k * 1.05), (.3, .72, 1.0), sofa, .7, .1, Matrix.Rotation(-.16, 3, "Y"))
box("backrest", (X - .58, F + .75, Z), (.26, 1.15, 3.7), sofa, .7, .08)
for s in (-1, 1):
    box("arm", (X + .02, F + .58, Z + s * 1.8), (1.35, .62, .28), sofa, .7, .09)
tube("neon", [(X + .66, F + .1, Z - 1.7), (X + .66, F + .1, Z + 1.7)], .02, neon_m, 6)
light((X + .95, F + .16, Z), 26, MG, .3)
box("top", (-3.1, F + .62, Z), (1.1, .05, 1.9), glass, 1, .015)
box("under", (-3.1, F + .22, Z), (.9, .03, 1.7), black, 1, .01)
for sx_ in (-1, 1):
    for sz in (-1, 1):
        box("leg", (-3.1 + sx_ * .5, F + .3, Z + sz * .9), (.045, .6, .045), steel, 1, .006)
for z, h, m in ((-1.5, .34, steel), (-.95, .22, black)):
    lathe("cup", [(0, 0), (.06, 0), (.07, h), (.06, h), (.05, .03), (0, .03)], (-3.1, F + .645, z), m, 14)
plant = import_model("potted_plant_04", 3500)
place(plant, (-3.3, F, -5.75), .4, 3.6)
place(plant, (5.6, F, 5.5), 1.4, 4.2)
bpy.data.objects.remove(plant)

# ---- ceiling services
for z, r, m in ((-1.2, .11, metal), (-.85, .06, steel), (1.6, .14, metal), (2.0, .05, black)):
    tube("pipe", [(-W, C - .42, z), (-1, C - .42, z), (1, C - .42, z), (W, C - .42, z)], r, m, 10)
    for x in (-4.5, 0, 4.5):
        box("strap", (x, C - .22, z), (.06, .4, r * 2 + .06), black, 1, .008)
for n in range(5):
    x, sag = -5.8 + n * .16, .5 + .12 * n
    tube("cable", [(x + u * 1.2, C - .35 - sag * math.sin(math.pi * u), -6.2 + 3 * u) for u in (k / 10 for k in range(11))], .014, rubber, 4)


# ---- the city: boxes with painted windows, hazier with distance
def windows(name, haze, strength):
    w, h = 256, 512
    a = np.ones((h, w, 3)) * np.array((.012, .016, .035)) * (1 - haze) + np.array((.13, .05, .17)) * haze
    pal = [(.1, .8, 1), (1, .25, .6), (1, .75, .35), (.95, .9, .8), (.35, .55, .95)]
    for y in range(4, h - 8, 12):
        run = 0
        for x in range(4, w - 6, 9):
            if run <= 0 and nprng.random() < .25:
                run, c = int(nprng.integers(1, 6)), np.array(pal[int(nprng.integers(5))]) * nprng.uniform(.25, .95)
            if run > 0:
                a[y:y + 7, x:x + 6] = c * (1 - haze * .55) + a[0, 0] * haze
                run -= 1
    m = plain(name, (0, 0, 0), 1, 0, (1, 1, 1), strength)
    t = m.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = painted(name + "_em", a)
    m.node_tree.links.new(t.outputs[0], next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"])
    return m


for lay, (z, haze, st, n) in enumerate(((-15, .0, 1.5, 9), (-24, .35, 1.2, 12), (-36, .65, 1.0, 14))):
    m = windows(f"city{lay}", haze, st)
    span = 11 + lay * 9
    for i in range(n):
        w = nprng.uniform(2.0, 3.6) * (1 + lay * .25)
        h = nprng.uniform(7, 15) + lay * 5
        x = -span + 2 * span * (i + nprng.uniform(.2, .8)) / n
        if abs(x - 1.2) < 1.6 and lay < 2:
            h *= .5
        zz = z - nprng.uniform(0, 3)
        for face in ([(x - w / 2, zz), (x + w / 2, zz)], [(x + w / 2, zz), (x + w / 2, zz - 3)], [(x - w / 2, zz - 3), (x - w / 2, zz)]):
            (ax, az), (bx, bz) = face
            L, u0 = math.dist(*face), nprng.integers(0, 28) / 28
            y0, y1 = -9, -9 + h
            quad("tower", [(ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)], m,
                 [(u0, 0), (u0 + L / 9, 0), (u0 + L / 9, h / 18), (u0, h / 18)])
        c = (neon_c, neon_m, neon_o)[int(nprng.integers(3))]
        if nprng.random() < .6 and lay < 2:
            box("billboard", (x + nprng.uniform(-.3, .3), -9 + h * nprng.uniform(.62, .9), zz + .1), (nprng.uniform(.3, w * .7), nprng.uniform(.3, 1.6), .08), c, 1)
n = 256
y, x = np.mgrid[0:n, 0:n]
v, u = (y + .5) / n, (x + .5) / n
skyc = np.array((.16, .04, .20)) * (1 - v)[..., None] ** 1.5 * 2.2 + np.array((.015, .02, .06))
r = np.hypot((u - .56) * 1.75, v - .52)
sunm = (r < .15) & ~((v < .50) & ((v * 60) % 2 < .75))
skyc[sunm] = (np.array((1, .16, .42)) * (1 - ((v - .37) / .30))[..., None] + np.array((1, .72, .28)) * ((v - .37) / .30)[..., None])[sunm]
skyc += (np.exp(-np.maximum(r - .15, 0) * 11) * .30)[..., None] * np.array((1, .22, .45))
sky = plain("citysky", (0, 0, 0), 1, 0, (1, 1, 1), 1.0)
t = sky.node_tree.nodes.new("ShaderNodeTexImage")
t.image = painted("citysky_em", skyc)
sky.node_tree.links.new(t.outputs[0], next(n for n in sky.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"])
quad("sky", [(-46, -12, -46), (46, -12, -46), (46, 38, -46), (-46, 38, -46)], sky, [(0, 0), (1, 0), (1, 1), (0, 1)])
area((0, 1.5, -W - .1), (0, -1.4, 0), (10.6, 4.8), 190, (.62, .40, 1.0), "amb")

bake_and_export("cyberpunk", 512 if DRAFT else 1024, 8 if DRAFT else 128,
                unlit=("neon_cyan", "neon_magenta", "neon_orange", "screen", "city0", "city1", "city2", "citysky"))
