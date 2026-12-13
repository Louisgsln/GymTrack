"""Render selected movements or an entire module. GIFs stay outside the mobile bundle."""

import argparse
import importlib
import json
import re
import time
import unicodedata
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import av
import cv2
import numpy as np
from gpu import CACHE, Studio
from model import Scene
from PIL import Image

DEST = Path("assets/orbit-training/catalog")
GIF = Path("artifacts/Orbit-GIF/catalog")
FPS = 24
cv2.setNumThreads(1)
OLD = {
    55: "lateral-raise",
    62: "hammer-curl",
    171: "alternating-hammer-curl",
    357: "dumbbell-curl",
    411: "front-raise",
    809: "shoulder-press",
    810: "reverse-curl",
    830: "neutral-press",
    905: "zottman-curl",
}


def slug(row):
    name = unicodedata.normalize("NFKD", row["name"]).encode("ascii", "ignore").decode()
    return f"{row['i']:03}-" + re.sub("[^a-z0-9]+", "-", name.lower()).strip("-")


def gif(path, images):
    # One palette per cycle prevents flicker and greatly reduces GIF file size.
    strips = np.concatenate(images[:: max(1, len(images) // 6)], axis=0)
    palette = Image.fromarray(strips[::3, ::3]).quantize(
        colors=248, method=Image.Quantize.MEDIANCUT
    )
    frames = [
        Image.fromarray(rgb).quantize(palette=palette, dither=Image.Dither.NONE)
        for rgb in images
    ]
    timing = [
        10 * (round((k + 1) * 100 / 12) - round(k * 100 / 12))
        for k in range(len(images))
    ]
    frames[0].save(
        path,
        save_all=True,
        append_images=frames[1:],
        loop=0,
        duration=timing,
        optimize=False,
        disposal=1,
    )


def encode(row, images, thumb, poster):
    name = f"orbit_{row['i']:03}"
    movie = DEST / (name + ".mp4")
    with av.open(
        str(movie), mode="w", options={"movflags": "+faststart", "movie_timescale": "12288"}
    ) as out:
        track = out.add_stream(
            "libx264", rate=FPS, options={"crf": "26", "preset": "slow", "threads": "2"}
        )
        track.codec_context.width, track.codec_context.height = (
            images[0].shape[1],
            images[0].shape[0],
        )
        track.codec_context.pix_fmt = "yuv420p"
        for img in images:
            frame = av.VideoFrame.from_ndarray(img, format="rgb24")
            for packet in track.encode(frame):
                out.mux(packet)
        for packet in track.encode(None):
            out.mux(packet)
    Image.fromarray(images[poster]).save(
        DEST / (name + ".jpg"), quality=80, optimize=True
    )
    Image.fromarray(thumb).save(DEST / (name + "_thumb.jpg"), quality=82, optimize=True)
    gif(
        GIF / (slug(row) + ".gif"),
        [
            cv2.resize(img, (448, 252), interpolation=cv2.INTER_AREA)
            for img in images[::2]
        ],
    )
    return movie.stat().st_size


def render(s, make, row):
    i = row["i"]
    start = make(i, 0)
    total = 2 * round(start.duration * FPS / 2)
    frames = [Scene(make(i, p / total), row["primary"]) for p in range(total)]
    s.cameras(frames, start.yaw, start.elevation)
    images = [
        cv2.resize(s.draw(f), (640, 360), interpolation=cv2.INTER_AREA) for f in frames
    ]
    # Use an active frame of the demo as its cover.
    small = np.stack(
        [cv2.resize(im, (80, 45), interpolation=cv2.INTER_AREA) for im in images]
    ).astype(np.float32)
    dist = np.mean(np.abs(small - small[0]), axis=(1, 2, 3))
    peak = float(dist.max())
    if peak < 0.008:
        raise ValueError(f"{i} motion not visible ({peak})")
    poster = (
        int(np.argmax(dist))
        if not hasattr(start, "poster")
        else round(start.poster * total) % total
    )
    s.cameras([frames[poster]], start.yaw, start.elevation, dual=False)
    img = s.draw(frames[poster])
    # Crop just the single, centered view to the 1.14:1 gallery cell.
    l = img.shape[1] // 2
    radius = round(img.shape[0] * 0.57)
    thumb = cv2.resize(
        img[:, l - radius : l + radius], (192, 168), interpolation=cv2.INTER_AREA
    )
    return images, thumb, poster


def package(rows):
    template = Path(__file__).with_name("gallery.html").read_text(encoding="utf-8")

    def gallery(packed):
        entries = []
        for i, row in enumerate(rows):
            name = slug(row) + ".gif"
            file = (
                name if packed else OLD[i] + ".gif" if i in OLD else "catalog/" + name
            )
            entries.append([row["fr"], row["name"], file])
        return template.replace(
            "ORBIT_ROWS", json.dumps(entries).replace("<", "\\u003c")
        )

    (GIF.parent / "Orbit.html").write_text(gallery(False), encoding="utf-8")
    archive = GIF.parent / f"Orbit-{len(rows)}-exercices.zip"
    pending = archive.with_suffix(".part")
    with zipfile.ZipFile(pending, "w", zipfile.ZIP_DEFLATED, compresslevel=2) as out:
        out.writestr("Orbit.html", gallery(True))
        for i, row in enumerate(rows):
            path = (
                GIF.parent / (OLD[i] + ".gif")
                if i in OLD
                else GIF / (slug(row) + ".gif")
            )
            out.write(path, slug(row) + ".gif")
        out.writestr(
            "index.csv",
            (
                "\ufeff"
                + "\n".join(f'{slug(r)}.gif;"{r["fr"]}";"{r["name"]}"' for r in rows)
            ).encode(),
        )

    pending.replace(archive)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "module",
        choices=[
            "upper",
            "lower",
            "ground",
            "dynamic",
            "fp_squat",
            "fp_back",
            "fp_glutes",
            "fp_guided",
            "pure_row",
            "pure_chest",
            "pure_dual",
            "package",
        ],
    )
    parser.add_argument("indices", nargs="*", type=int)
    parser.add_argument("--missing", action="store_true")
    args = parser.parse_args()
    rows = json.loads((CACHE / "catalog.json").read_text(encoding="utf-8"))
    if args.module == "package":
        package(rows)
        return
    mod = importlib.import_module(args.module)
    ids = args.indices or sorted(
        mod.IDS if hasattr(mod, "IDS") else mod.MOVES,
        key=lambda i: (bool(rows[i].get("photo")), i),
    )
    DEST.mkdir(parents=True, exist_ok=True)
    GIF.mkdir(parents=True, exist_ok=True)
    s = Studio(1280)
    begin = time.monotonic()
    size = 0
    futures = []
    failed = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        for n, i in enumerate(ids, 1):
            row = rows[i]
            if args.missing and (GIF / (slug(row) + ".gif")).exists():
                continue
            try:
                data = render(s, mod.make, row)
                futures.append(pool.submit(encode, row, *data))
                if len(futures) >= 4:
                    size += futures.pop(0).result()
            except (ArithmeticError, ValueError, RuntimeError, OSError):
                import traceback

                traceback.print_exc()
                failed.append(i)
                continue
            if n % 10 == 0 or n == len(ids):
                print(
                    args.module,
                    n,
                    "/",
                    len(ids),
                    i,
                    round(time.monotonic() - begin, 1),
                    "sec",
                    size // 1024,
                    "kB",
                    flush=True,
                )
        for task in futures:
            size += task.result()
    print(
        "Encoded",
        size // 1024,
        "kB in",
        round(time.monotonic() - begin, 2),
        "seconds",
        flush=True,
    )
    if failed:
        raise ValueError(f"Failed: {failed}")


if __name__ == "__main__":
    main()
