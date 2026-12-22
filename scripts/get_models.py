"""Download the vosk small English model and repack as .tar.gz for vosk-browser."""
import io
import os
import sys
import tarfile
import urllib.request
import zipfile

URL = "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"
NAME = "vosk-model-small-en-us-0.15"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "models", NAME + ".tar.gz")


def usable():
    """True if OUT exists and starts with a directory entry (older archives lack them)."""
    try:
        with tarfile.open(OUT, "r:gz") as t:
            first = t.next()
            return first is not None and first.isdir()
    except (OSError, EOFError, tarfile.TarError):
        return False


def build():
    print("downloading", URL)
    with urllib.request.urlopen(URL, timeout=60) as r:
        data = r.read()
    z = zipfile.ZipFile(io.BytesIO(data))
    tmp = OUT + ".part"
    try:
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
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    print("wrote", OUT, os.path.getsize(OUT), "bytes")


def main():
    if usable():
        print("already present:", OUT)
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    try:
        build()
    except Exception as e:
        sys.exit(f"Could not get the voice model: {e}\n"
                 "Check the internet connection and run this script again.")


if __name__ == "__main__":
    main()
