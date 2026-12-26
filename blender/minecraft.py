"""Blocky cabin, still made of blocks but with real materials. Run: blender -b --factory-startup -P blender/minecraft.py [-- draft]"""
import math
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import *  # noqa: E402,F403

DRAFT = "draft" in sys.argv
F, S = -2.5, 0.5
FIRE = (1.0, 0.72, 0.45)
reset()

oak = pbr("oak", "wood_planks", 1024, tint=(1.0, 0.94, 0.82))
dark = pbr("dark", "wood_planks", 1024, tint=(0.62, 0.51, 0.41))
log = pbr("log", "bark_brown_02", 512, tint=(0.9, 0.8, 0.7))
cobble = pbr("cobble", "rustic_stone_wall", 1024, tint=(0.80, 0.82, 0.86))
iron = plain("iron", (0.10, 0.10, 0.11), 0.42, 0.9)
clay = plain("clay", (0.42, 0.16, 0.08), 0.8)
leaf = plain("leaf", (0.09, 0.30, 0.06), 0.7)
soot = plain("soot", (0.018, 0.016, 0.015), 0.95)
flame = plain("flame", (0, 0, 0), 1, 0, (1.0, 0.42, 0.09), 6.0)
glow = plain("lamp", (0, 0, 0), 1, 0, (1.0, 0.68, 0.30), 5.0)
nprng = np.random.default_rng(11)


def wool(name, rgb):
    n = 256
    y, x = np.mgrid[0:n, 0:n]
    k = 1 + 0.10 * np.sin(x * math.pi / 4) * np.sin(y * math.pi / 4) + nprng.normal(0, 0.05, (n, n))
    return pbr(name, "poly_wool_herringbone", 512, diffuse=painted(name + "_diff", np.ones((n, n, 3)) * rgb * k[..., None]))


red, white = wool("red", (0.50, 0.10, 0.09)), wool("white", (0.86, 0.84, 0.80))


def pixels(name, rows, colours, up=16):
    a = np.array([[colours[c] for c in r] for r in rows[::-1]], float)
    return np.repeat(np.repeat(a, up, 0), up, 1)


def books():
    n = np.zeros((256, 512, 3)) + 0.02
    pal = [(.55, .10, .10), (.12, .27, .52), (.12, .42, .18), (.68, .52, .12), (.36, .14, .42), (.75, .72, .66), (.30, .18, .10)]
    x = 2
    while x < 508:
        w, h = int(nprng.integers(13, 26)), int(nprng.integers(190, 246))
        c = np.array(pal[int(nprng.integers(len(pal)))]) * nprng.uniform(0.75, 1.1)
        n[4:h, x:x + w] = c
        n[4:h, x:x + 2] *= 0.5
        for b in (0.18, 0.8):
            n[int(h * b):int(h * b) + 6, x + 2:x + w] = (0.72, 0.56, 0.2)
        x += w + 1
    return painted("books_diff", n)


book_m = pbr("books", "poly_wool_herringbone", 256, diffuse=books(), normal=0.3)
ART = ["sssssssssssssssss"[:16], "ssssssssssswwsss", "sswwwsssssswwwss", "swwwwwssssssssss", "ssssssssssssssss", "sssssssggsssssss",
       "ssssssgggggsssss", "ssgggggggggggsss", "gggggggggggggggg", "ddgggrgggggyggdd", "dddgggggggggdddd", "dddddggbbbgddddd"]
art_m = pbr("art", "poly_wool_herringbone", 256, normal=0.4, diffuse=painted("art_diff", pixels("a", ART, {
    "s": (.45, .70, .88), "w": (.95, .95, .95), "g": (.30, .58, .22), "d": (.18, .40, .16), "r": (.80, .16, .16), "y": (.93, .82, .25), "b": (.20, .42, .75)})))
VIEW = ["kkkkkkkkkkkkkkkkkkkk", "kkkkwwwkkkkkkkkkkkkk", "kkkwwwwwkkkkkwwkkkkk", "kkkkkkkkkkkkwwwwkkkk", "llllllllllllllllllll", "lllllllllggglllllll" + "l",
        "llggglllgggggllllggl", "ggggggggggggggglgggg", "gggggGGgggggggggGggg", "GGggGGGGggttgGGGGGgg", "GGGGGGGGGGttGGGGGGGG", "GGGGGGGGGGGGGGGGGGGG"]
view = painted("view_diff", pixels("v", VIEW, {"k": (.36, .62, .90), "l": (.62, .80, .94), "w": (1, 1, 1), "g": (.42, .66, .28), "G": (.27, .50, .18), "t": (.42, .27, .14)}))
sky = plain("sky", (0, 0, 0), 1, 0, (1, 1, 1), 1.5)
nt = sky.node_tree
t = nt.nodes.new("ShaderNodeTexImage")
t.image = view
nt.links.new(t.outputs[0], next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"])

# ---- blocks: only the faces you can see, each with a small chamfer so every block reads as a block
cells = {}


def fill(i0, j0, k0, i1, j1, k1, m):
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            for k in range(k0, k1 + 1):
                if m is None:
                    cells.pop((i, j, k), None)
                else:
                    cells[(i, j, k)] = m


for i in range(-14, 14):
    for j in range(0, 16):
        for k in range(-14, 14):
            wi, wk = i in (-14, 13), k in (-14, 13)
            if j == 0:
                cells[i, j, k] = oak
            elif j == 15:
                cells[i, j, k] = dark
            elif wi and wk:
                cells[i, j, k] = log
            elif wi or wk:
                cells[i, j, k] = cobble if j == 1 else dark
fill(-4, 1, -13, 3, 8, -11, cobble)
fill(-2, 9, -13, 1, 14, -12, cobble)
fill(-2, 1, -13, 1, 3, -11, None)
fill(-2, 1, -14, 1, 3, -14, soot)
for i in (-13, 12):  # corner posts
    for k in (-13, 12):
        fill(i, 1, k, i, 14, k, log)
fill(13, 6, -2, 13, 10, 2, None)  # window


def blocks():
    bms = {}
    g, d = 0.018, 0.018
    dirs = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    for (i, j, k), m in cells.items():
        c = Vector(((i + .5) * S, -3 + (j + .5) * S, (k + .5) * S))
        ou, ov = rng.random(), rng.random()
        for n in dirs:
            q = (i + n[0], j + n[1], k + n[2])
            if q in cells or not (-13 <= q[0] <= 12 and 1 <= q[1] <= 14 and -13 <= q[2] <= 12):
                continue
            if m.name not in bms:
                bms[m.name] = (bmesh.new(), m)
                bms[m.name][0].loops.layers.uv.new("UVMap")
            bm = bms[m.name][0]
            uv = bm.loops.layers.uv.active
            N = Vector(n)
            U = Vector((0, 0, 1)) if n[0] else Vector((1, 0, 0))
            W = N.cross(U)
            h = S / 2
            outer = [c + N * (h - d) + U * a * h + W * b * h for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            inner = [c + N * h + U * a * (h - g) + W * b * (h - g) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            O = [bm.verts.new(V(*p)) for p in outer]
            I = [bm.verts.new(V(*p)) for p in inner]
            tile = 1.6 if m is not log else 1.0
            for loop in [I] + [[O[a], O[(a + 1) % 4], I[(a + 1) % 4], I[a]] for a in range(4)]:
                f = bm.faces.new(loop)
                for l in f.loops:
                    p = l.vert.co
                    w = (p.x, p.z, -p.y)
                    # planks run sideways on walls; bark runs upwards
                    u, v = (w[2] if n[0] else w[0]), (w[2] if n[1] else w[1])
                    l[uv].uv = (u / tile + ou, v / tile + ov) if m is log else (u / tile + ou, v / tile + round(ov * 6) / 6)
    for bm, m in bms.values():
        add("blocks", bm, m)


blocks()

# ---- fireplace
box("mantel", (0, 1.75, -5.45), (4.4, 0.26, 1.9), log, 1.0, 0.03, grain="u")
for x, z, a in ((-0.28, -5.95, 0.15), (0.3, -5.85, -0.2), (0.02, -5.8, 0.05)):
    box("firewood", (x, F + 0.14, z), (0.95, 0.2, 0.2), log, 0.8, 0.03, Matrix.Rotation(a, 3, "Z"), grain="u")
for x, z, r, h in ((-0.35, -5.95, .13, .62), (-0.05, -6.0, .19, 1.0), (0.3, -5.92, .15, .74), (0.1, -5.75, .11, .5), (-0.2, -5.76, .1, .42)):
    lathe("flame", [(0, 0), (r, h * .16), (r * 1.05, h * .3), (r * .55, h * .65), (0, h)], (x, F + 0.2, z), flame, 6, False)
light((0, F + 0.75, -5.55), 230, FIRE, 0.22)
light((0, F + 0.5, -4.6), 60, FIRE, 0.25)


def torch(x, y, z, nx, nz):
    q = Matrix.Rotation(0.32, 3, V(nz, 0, -nx).normalized()) if (nx or nz) else None
    lean = V(nx, 0, nz) * 0.0
    box("stick", (x + nx * .12, y, z + nz * .12), (.09, .52, .09), oak, .8, .01, q)
    top = (x + nx * .21, y + .29, z + nz * .21)
    box("lamp", top, (.12, .12, .12), glow, 1, .008, q)
    light((x + nx * .36, y + .42, z + nz * .36), 62, FIRE, .07)


for x, z, nx, nz in ((-2.75, -6.5, 0, 1), (2.75, -6.5, 0, 1), (-6.5, -1.75, 1, 0), (-6.5, 2.75, 1, 0), (6.5, 2.75, -1, 0), (6.5, -1.9, -1, 0)):
    torch(x, .35, z, nx, nz)

# hanging lantern
box("lamp", (0, 2.35, .5), (.26, .30, .26), glow, 1, .02)
for y in (2.17, 2.53):
    box("cap", (0, y, .5), (.38, .06, .38), iron, 1, .012)
for dx in (-.16, .16):
    for dz in (-.16, .16):
        box("bar", (dx, 2.35, .5 + dz), (.035, .34, .035), iron, 1)
for n in range(8):
    box("link", (0, 2.62 + n * .24, .5), (.05, .2, .025) if n % 2 else (.025, .2, .05), iron, 1)
light((0, 2.0, .5), 70, FIRE, .16)

# ceiling logs
for x in (-4, 0, 4):
    if x:
        box("rafter", (x, 4.22, 0), (.5, .5, 13), log, 1.0, .03)

# ---- bed
box("frame", (-4.75, F + .3, -4.9), (2.0, .34, 3.4), oak, 1.4, .03)
for x in (-5.68, -3.82):
    box("post", (x, F + .32, -3.28), (.2, .64, .2), dark, 1.2, .02)
box("head", (-4.75, F + .75, -6.42), (2.0, 1.4, .16), dark, 1.4, .03, grain="u")
box("mattress", (-4.75, F + .58, -4.9), (1.86, .26, 3.24), white, .8, .06)
box("blanket", (-4.75, F + .66, -4.35), (1.96, .28, 2.2), red, .8, .07)
box("pillow", (-4.75, F + .82, -5.95), (1.3, .22, .6), white, .8, .08)

# ---- chest with a lid that opens
cx, cz = 2.95, -5.75
box("chest", (cx, F + .38, cz), (1.5, .76, .95), oak, 1.2, .025, grain="u")
box("rim", (cx, F + .72, cz), (1.54, .1, .99), dark, 1.2, .015, grain="u")
box("inside", (cx, F + .772, cz), (1.36, .01, .81), soot, 1)
lid = [box("lid", (cx, F + .95, cz), (1.54, .34, .99), oak, 1.2, .03, grain="u"),
       box("lid", (cx, F + .82, cz), (1.56, .07, 1.01), dark, 1.2, .012, grain="u"),
       box("latch", (cx, F + .80, cz + .53), (.17, .26, .07), iron, 1, .015)]
prop(join(lid, "lid"), "lid", (cx, F + .78, cz - .49))
gem = plain("gem", (.10, .75, .70), .08, .0, (.05, .5, .45), .6)
for n in range(9):
    x, z = cx + rng.uniform(-.5, .5), cz + rng.uniform(-.25, .25)
    lathe("gem", [(0, 0), (.055, .06), (.04, .1), (0, .1)], (x, F + .775, z), gem, 6, False)

# ---- crafting table
top = pbr("craft", "wood_planks", 256, normal=.5, diffuse=painted("craft_diff", pixels("c", [
    "dddddddddddddddd", "dooooooooooooood", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod", "dodddddddddddddd", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod",
    "dobbbbdbbbbdbbod", "dodddddddddddddd", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod", "dobbbbdbbbbdbbod", "dooooooooooooood", "dddddddddddddddd"],
    {"d": (.30, .19, .10), "o": (.55, .38, .20), "b": (.70, .52, .30)})))
box("table", (4.7, F + .5, -5.85), (1.0, .98, 1.0), oak, 1.2, .025, grain="u")
quad("top", [(4.2, F + 1.0, -5.35), (5.2, F + 1.0, -5.35), (5.2, F + 1.0, -6.35), (4.2, F + 1.0, -6.35)], top, [(0, 0), (1, 0), (1, 1), (0, 1)])
box("hammer", (4.55, F + 1.07, -5.7), (.09, .1, .24), iron, 1, .015)
box("handle", (4.72, F + 1.05, -5.7), (.4, .05, .05), oak, 1, .01)

# ---- bookshelf on the right wall
bx, bz = 6.2, -3.95
box("back", (6.42, F + 1.45, bz), (.1, 2.9, 3.0), dark, 1.4, .01)
for z in (bz - 1.5, bz + 1.5):
    box("side", (bx, F + 1.45, z), (.56, 2.96, .1), dark, 1.4, .012)
for r in range(5):
    box("shelf", (bx, F + .06 + r * .71, bz), (.56, .1, 3.0), dark, 1.4, .012, grain="u")
for r in range(4):
    y0 = F + .12 + r * .71
    u0 = rng.random()
    quad("books", [(6.02, y0, bz - 1.44), (6.02, y0, bz + 1.44), (6.02, y0 + .56, bz + 1.44), (6.02, y0 + .56, bz - 1.44)][::-1], book_m,
         [(u0, 1), (u0 + 1.4, 1), (u0 + 1.4, 0), (u0, 0)])

# ---- window: frame, view, daylight
wy = 1.25
for z in (-1.32, 1.32):
    box("jamb", (6.5, wy, z), (.3, 2.9, .16), log, 1, .02)
for y in (-.08, 2.58):
    box("jamb", (6.5, y, 0), (.34, .16, 2.9), log, 1, .02, grain="u")
box("bar", (6.6, wy, 0), (.1, 2.6, .08), oak, 1, .012)
box("bar", (6.6, wy, 0), (.1, .08, 2.6), oak, 1, .012, grain="u")
quad("sky", [(9.5, -2.2, -5), (9.5, -2.2, 5), (9.5, 4.8, 5), (9.5, 4.8, -5)], sky, [(0, 0), (1, 0), (1, 1), (0, 1)])
sun((9.0, 5.6, 2.6), 9.0, (1.0, .90, .74))
area((6.75, wy, 0), (0, -1, 0), (2.4, 2.4), 170, (.62, .80, 1.0), "amb")

# ---- painting, carpet, flowers
box("artframe", (-6.44, 1.3, .25), (.1, 2.1, 2.7), dark, 1.2, .02)
quad("art", [(-6.38, .4, 1.45), (-6.38, .4, -.95), (-6.38, 2.2, -.95), (-6.38, 2.2, 1.45)], art_m, [(0, 0), (1, 0), (1, 1), (0, 1)])
box("carpet", (0, F + .03, -1.4), (4.2, .06, 4.4), red, .9, .02)
for a, b, w, d in ((0, -3.45, 4.2, .22), (0, .65, 4.2, .22), (-1.98, -1.4, .22, 4.3), (1.98, -1.4, .22, 4.3)):
    box("trim", (a, F + .035, b), (w, .062, d), white, .9, .01)
petal = {"r": plain("petal", (.80, .06, .12), .6), "y": plain("petal2", (.92, .70, .08), .6)}
for x, z, c in ((3.0, -3.1, "r"), (5.6, 5.4, "y"), (-5.6, 5.5, "r")):
    box("pot", (x, F + .2, z), (.42, .4, .42), clay, 1, .03)
    for n in range(4):
        dx, dz, h = rng.uniform(-.12, .12), rng.uniform(-.12, .12), rng.uniform(.3, .55)
        box("stem", (x + dx, F + .4 + h / 2, z + dz), (.03, h, .03), leaf, 1)
        box("leaf", (x + dx + .05, F + .4 + h * .45, z + dz), (.13, .02, .07), leaf, 1)
        box("petal", (x + dx, F + .42 + h, z + dz), (.15, .07, .15), petal[c], 1, .015)

bake_and_export("minecraft", 512 if DRAFT else 1024, 8 if DRAFT else 128, unlit=("flame", "lamp", "sky"))
