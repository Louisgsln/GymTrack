"""Optional Blender reference renders. Use batch.py arm_studio for the app."""

import argparse
import subprocess as sp
import sys
import zipfile
from pathlib import Path

STUDIO = Path(__file__).with_name("studio.py")
CLIPS = Path("artifacts/Cime-Blender/clips")
CACHE = Path("artifacts/orbite-check/orbit-render/final")
OUTPUT = Path("artifacts/Cime-Blender")
# Length (frames at 24 fps), thumbnail pose (fraction of the lift).
MOVES = {
    "dumbbell-curl": (72, 0.65),
    "lateral-raise": (72, 0.73),
    "shoulder-press": (72, 0.36),
    "hammer-curl": (72, 0.68),
    "neutral-press": (72, 0.28),
    "reverse-curl": (72, 0.54),
    "alternating-hammer-curl": (120, 0.79),
    "front-raise": (120, 0.76),
    "zottman-curl": (96, 0.72),
}


def call(*args):
    sp.run([str(x) for x in args], check=True)


def ffmpeg(*args):
    call("ffmpeg", "-v", "error", "-nostdin", "-y", *args)


def encode(slug):
    n, _ = MOVES[slug]
    folder = CACHE / slug
    frames = folder / "double_%03d.png"
    movie = CLIPS / f"{slug}.mp4"
    # Gallery thumbnail and static poster. Keep the larger GIFs out of Metro.
    ffmpeg(
        "-i",
        folder / "thumb_000.png",
        "-frames:v",
        1,
        "-q:v",
        3,
        CLIPS / f"{slug}-thumb.jpg",
    )
    ffmpeg(
        "-i",
        folder / "double_000.png",
        "-vf",
        "scale=768:432:flags=lanczos",
        "-frames:v",
        1,
        "-q:v",
        3,
        CLIPS / f"{slug}.jpg",
    )
    ffmpeg(
        "-framerate",
        24,
        "-i",
        frames,
        "-frames:v",
        n,
        "-an",
        "-c:v",
        "libx264",
        "-crf",
        26,
        "-preset",
        "slow",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-movie_timescale",
        12288,
        movie,
    )
    palette = (
        "fps=16,scale=736:414:flags=lanczos,split[a][b];"
        "[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle"
    )
    ffmpeg("-i", movie, "-filter_complex", palette, "-loop", 0, OUTPUT / f"{slug}.gif")
    print(f"ENCODED {slug}", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("moves", nargs="*")
    parser.add_argument("--encode-only", action="store_true")
    parser.add_argument("--samples", type=int, default=12)
    opts = parser.parse_args()
    clips = opts.moves or list(MOVES)
    if set(clips) - MOVES.keys():
        parser.error("Unknown exercise")
    CLIPS.mkdir(exist_ok=True, parents=True)
    OUTPUT.mkdir(exist_ok=True, parents=True)
    if not opts.encode_only:
        for n in dict.fromkeys(MOVES[c][0] for c in clips):
            group = [c for c in clips if MOVES[c][0] == n]
            call(
                sys.executable,
                STUDIO,
                *group,
                "--size",
                1024,
                "--samples",
                opts.samples,
                "--frames",
                n,
                "--out",
                CACHE,
            )
        call(
            sys.executable,
            STUDIO,
            *clips,
            "--size",
            256,
            "--samples",
            16,
            "--view",
            "thumb",
            "--out",
            CACHE,
            "--thumbnails",
        )
    for slug in clips:
        encode(slug)
    if set(clips) == MOVES.keys():
        with zipfile.ZipFile(
            OUTPUT / "Cime-Blender-9-exercices.zip", "w", zipfile.ZIP_DEFLATED
        ) as archive:
            for slug in clips:
                archive.write(OUTPUT / f"{slug}.gif", f"{slug}.gif")


if __name__ == "__main__":
    main()
