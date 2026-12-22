"""Download the vosk small English model and repack as .tar.gz for vosk-browser."""
import io
import os
import tarfile
import urllib.request
import zipfile

URL = "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"
NAME = "vosk-model-small-en-us-0.15"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "models", NAME + ".tar.gz")


def main():
    if os.path.exists(OUT) and os.path.getsize(OUT) > 1_000_000:
        print("already present:", OUT)
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    print("downloading", URL)
    data = urllib.request.urlopen(URL).read()
    z = zipfile.ZipFile(io.BytesIO(data))
    tmp = OUT + ".part"
    with tarfile.open(tmp, "w:gz") as t:
        # vosk-browser needs explicit directory entries (0755), else it cannot
        # save the unpacked model ("Failed to sync file system").
        files = [i for i in z.infolist() if not i.is_dir()]
        dirs = set()
        for info in files:
            parts = info.filename.split("/")[:-1]
            dirs.update("/".join(parts[:n + 1]) for n in range(len(parts)))
        for d in sorted(dirs):
            ti = tarfile.TarInfo(d)
            ti.type = tarfile.DIRTYPE
            ti.mode = 0o755
            t.addfile(ti)
        for info in files:
            ti = tarfile.TarInfo(info.filename)
            ti.size = info.file_size
            ti.mode = 0o644
            t.addfile(ti, io.BytesIO(z.read(info)))
    os.replace(tmp, OUT)
    print("wrote", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
