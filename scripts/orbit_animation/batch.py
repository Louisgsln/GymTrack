"""Render selected movements or an entire module. GIFs stay outside the mobile bundle."""

import argparse
import base64
import importlib
import json
import os
import re
import time
import unicodedata
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import av
import cv2
import numpy as np
from gpu import CACHE, TILE_RATIO, Studio
from model import Scene, stabilize_shoulders
from PIL import Image

DEST = Path(os.environ.get("CIME_MEDIA_DIR", "assets/orbit-training")) / "catalog"
GIF = Path(os.environ.get("CIME_GIF_DIR", "artifacts/Cime-GIF")) / "catalog"
MODULES = (
    "arm_studio",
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
)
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
        10 * (round((k + 1) * 100 / FPS) - round(k * 100 / FPS))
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


def outputs(row):
    i = row["i"]
    # Preserve the nine legacy asset URLs already imported by the app.
    if i in OLD:
        name = OLD[i]
        return (
            DEST.parent / name,
            DEST.parent / (name + "-thumb"),
            GIF.parent / (name + ".gif"),
        )
    name = f"orbit_{i:03}"
    return DEST / name, DEST / (name + "_thumb"), GIF / (slug(row) + ".gif")


def encode(row, images, thumb, poster):
    base, tile, loop = outputs(row)
    cover = Image.fromarray(poster)
    cover.resize((480, 270), Image.Resampling.LANCZOS).save(
        base.with_suffix(".jpg"), quality=73, optimize=True
    )
    square = Image.fromarray(thumb)
    square.save(tile.with_suffix(".jpg"), quality=79, optimize=True)
    if row["i"] in OLD:
        cover.save(base.with_suffix(".png"))
        square.save(tile.with_suffix(".png"))
    if images is None:
        return 0
    movie = base.with_suffix(".mp4")
    with av.open(
        str(movie),
        mode="w",
        options={"movflags": "+faststart", "movie_timescale": "12288"},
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
    gif(
        loop,
        [cv2.resize(img, (512, 288), interpolation=cv2.INTER_AREA) for img in images],
    )
    return movie.stat().st_size


def cycle(make, row):
    i = row["i"]
    start = make(i, 0)
    total = 2 * round(start.duration * FPS / 2)
    frames = [Scene(make(i, p / total), row["primary"]) for p in range(total)]
    residuals = stabilize_shoulders(frames)
    if any(v > 40.0 for v in residuals):
        raise ValueError(f"Unstable shoulder orientation in {i}: {residuals}")
    return start, frames


def render(s, make, row, stills_only=False):
    start, frames = cycle(make, row)
    total = len(frames)
    s.cameras(frames, start.yaw, start.elevation)

    def draw(frame):
        return cv2.resize(s.draw(frame), (640, 360), interpolation=cv2.INTER_AREA)

    # Select the same active pose with or without a full video render.
    if hasattr(start, "poster"):
        poster = round(start.poster * total) % total
    else:
        bones = ("torso", "head", "upper", "forearm", "thigh", "shin", "shoe")
        points = np.stack(
            [
                np.concatenate([frame.instances[m][:, :12] for m in bones])
                for frame in frames
            ]
        )
        delta = points - points[0]
        delta[:, :, 3:] *= 6  # Include rotation for small wrist and neck movements.
        displacement = np.sum(delta**2, axis=(1, 2))
        poster = int(np.argmax(displacement)) if displacement.max() > 0 else total // 2

    images = None if stills_only else [draw(f) for f in frames]
    cover = draw(frames[poster]) if stills_only else images[poster]
    s.cameras([frames[poster]], start.yaw, start.elevation, dual=False)
    img = s.draw(frames[poster])
    # Crop just the single, centered view to the 1.14:1 gallery cell.
    center = img.shape[1] // 2
    radius = round(img.shape[0] * TILE_RATIO / 2)
    thumb = cv2.resize(
        img[:, center - radius : center + radius],
        (192, 168),
        interpolation=cv2.INTER_AREA,
    )
    return images, thumb, cover


def package(rows):
    template = Path(__file__).with_name("gallery.html").read_text(encoding="utf-8")

    logo = Path("assets/images/cime-horizontal.png").read_bytes()
    fonts = json.loads(Path("src/theme/webFonts.json").read_text(encoding="utf-8"))
    faces = "".join(
        f'@font-face{{font-family:"{family}";font-weight:{weight};'
        f'src:url("data:font/woff2;base64,{fonts[key]}") format("woff2")}}'
        for key, family, weight in (
            ("dm-sans-400", "DM Sans", 400),
            ("manrope-700", "Manrope", 700),
        )
    )
    template = template.replace("ORBIT_LOGO", base64.b64encode(logo).decode("ascii"))
    template = template.replace("/* CIME_FONTS */", faces)

    def gallery(packed):
        entries = []
        for i, row in enumerate(rows):
            name = slug(row) + ".gif"
            file = (
                name if packed else OLD[i] + ".gif" if i in OLD else "catalog/" + name
            )
            entries.append([row["fr"], row["name"], file, row["muscleFr"]])
        return template.replace(
            "ORBIT_ROWS", json.dumps(entries).replace("<", "\\u003c")
        )

    (GIF.parent / "Cime.html").write_text(gallery(False), encoding="utf-8")
    archive = GIF.parent / f"Cime-{len(rows)}-exercices.zip"
    pending = archive.with_suffix(".part")
    with zipfile.ZipFile(pending, "w", zipfile.ZIP_DEFLATED, compresslevel=2) as out:
        out.writestr("Cime.html", gallery(True))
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
        choices=[*MODULES, "package"],
    )
    parser.add_argument("indices", nargs="*", type=int)
    parser.add_argument("--missing", action="store_true")
    parser.add_argument("--stills-only", action="store_true")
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
    with ThreadPoolExecutor(max_workers=2) as pool:
        for n, i in enumerate(ids, 1):
            row = rows[i]
            if (
                args.missing
                and outputs(row)[2].exists()
                and outputs(row)[0].with_suffix(".mp4").exists()
            ):
                continue
            try:
                data = render(s, mod.make, row, args.stills_only)
                futures.append(pool.submit(encode, row, *data))
                if len(futures) >= 3:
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
