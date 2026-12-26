"""Download the CC0 Poly Haven sources used by the Blender scripts into blender/cache/.

Only needed to rebuild the worlds: the finished files are in assets/worlds/.
Usage: python scripts/get_assets.py
"""
import concurrent.futures as cf
import hashlib
import json
import pathlib
import urllib.request

CACHE = pathlib.Path(__file__).resolve().parent.parent / "blender" / "cache"
API = "https://api.polyhaven.com/files/"
TEXTURES = ["castle_wall_slates", "monastery_stone_floor", "rough_wood", "dark_wooden_planks", "quatrefoil_jacquard_fabric",
            "wood_planks", "bark_brown_02", "rustic_stone_wall", "poly_wool_herringbone", "concrete_floor_worn_001",
            "concrete_wall_008", "metal_plate_02"]
MODELS = ["treasure_chest", "wine_barrel_01", "kite_shield", "large_castle_door", "metal_office_desk", "modern_arm_chair_01",
          "television_02", "potted_plant_04", "ocean_buoy"]
SKIES = ["belfast_sunset_puresky"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "asset-fetch/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def save(entry, path):
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == entry["md5"]:
        return
    data = get(entry["url"])
    if hashlib.md5(data).hexdigest() != entry["md5"]:
        raise RuntimeError(f"checksum mismatch: {entry['url']}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def jobs_for(slug, kind):
    files = json.loads(get(API + slug))
    base = CACHE / slug
    if kind == "sky":
        yield files["hdri"]["2k"]["hdr"], base / "sky.hdr"
    elif kind == "model":
        g = files["gltf"]["1k"]["gltf"]
        yield g, base / f"{slug}.gltf"
        for rel, entry in g["include"].items():
            target = (base / rel).resolve()
            if base.resolve() not in target.parents:
                raise RuntimeError(f"unsafe path in {slug}: {rel}")
            yield entry, target
    else:
        for key, name in (("Diffuse", "diff"), ("nor_gl", "nor"), ("arm", "arm")):
            yield files[key]["1k"]["jpg"], base / f"{name}.jpg"


def main():
    with cf.ThreadPoolExecutor(8) as ex:
        lists = ex.map(lambda a: list(jobs_for(*a)), [(t, "tex") for t in TEXTURES] + [(m, "model") for m in MODELS]
                       + [(s, "sky") for s in SKIES])
        jobs = [j for l in lists for j in l]
        list(ex.map(lambda j: save(*j), jobs))
    print(f"{len(jobs)} files ready in {CACHE}")


if __name__ == "__main__":
    main()
