"""Things in the sea, and the sunset sky. The water itself is a shader (src/worlds/ocean.js).
Run: blender -b --factory-startup -P blender/ocean.py"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from common import *  # noqa: E402,F403

reset()
img = bpy.data.images.load(str(CACHE / "belfast_sunset_puresky" / "sky.hdr"))
w, h = img.size
px = np.empty(w * h * 4, np.float32)
img.pixels.foreach_get(px)
rgb = px.reshape(h, w, 4)[..., :3]
lum = rgb.max(2)
yy, xx = np.nonzero(lum > lum.max() * 0.6)
y, x = yy.mean() + .5, xx.mean() + .5
print("sky", w, h, "max", lum.max(), "median", np.median(lum), "sun u v", x / w, y / h)
SCALE = 16.0  # src/worlds/ocean.js undoes this and the cube root
print("bright spot", xx.min() / w, xx.max() / w, yy.min() / h, yy.max() / h)
v = np.clip(rgb / SCALE, 0, 1) ** (1 / 3)
out = np.ones((h, w, 4), np.float32)
out[..., :3] = v
sky = bpy.data.images.new("sky", w, h)
sky.pixels.foreach_set(out.ravel())
sky.filepath_raw = str(OUT / "ocean_sky.webp")
sky.file_format = "WEBP"
sky.save(quality=90)

buoy = import_model("ocean_buoy", 4500, 512)
prop(buoy, "buoy", (0, 0, 0))
join_glow = plain("beacon", (0, 0, 0), 1, 0, (1.0, .25, .08), 5.0)
o = lathe("beacon", [(0, 0), (.09, .02), (.11, .1), (.07, .2), (0, .22)], (0, 2.66, 0), join_glow, 10)
prop(o, "beacon", (0, 0, 0))
export("ocean")
