"""Verify that the native packager kept every offline animation, even if renamed."""

import hashlib
import sys
from pathlib import Path
from zipfile import ZipFile


def audit(package):
    root = Path(__file__).resolve().parents[1] / "assets" / "orbit-training"
    videos = list(root.rglob("*.mp4"))
    expected = {hashlib.sha256(p.read_bytes()).digest(): p for p in videos}
    if not expected or len(expected) != len(videos):
        raise ValueError("Missing or duplicate source animations")
    sizes = {p.stat().st_size for p in videos}
    found = set()

    def check(content):
        key = hashlib.sha256(content).digest()
        if key in expected:
            if key in found:
                raise ValueError(f"Duplicate packaged video: {expected[key]}")
            found.add(key)

    if package.is_dir():
        files = [p for p in package.rglob("*") if p.is_file()]
        total = sum(p.stat().st_size for p in files)
        for path in files:
            if path.stat().st_size in sizes:
                check(path.read_bytes())
    else:
        with ZipFile(package) as archive:
            total = sum(entry.file_size for entry in archive.infolist())
            print(f"{package.name} archive: {package.stat().st_size:,} bytes")
            for entry in archive.infolist():
                if entry.file_size in sizes:
                    check(archive.read(entry))
    missing = [expected[key].name for key in expected.keys() - found]
    if missing:
        raise ValueError(f"Missing {len(missing)} videos, including {missing[:5]}")
    print(f"{package.name} unpacked: {total:,} bytes, {len(found)} verified videos")


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
