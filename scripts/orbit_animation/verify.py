"""Decode every loop. Report camera cuts, blank media or duplicate choreography."""

import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256

import av
import cv2
import numpy as np
from batch import CACHE, DEST, GIF, OLD, slug
from PIL import Image


def inspect(row):
    i = row["i"]
    if i in OLD:
        base = DEST.parent / OLD[i]
        stills = [base.with_suffix(".jpg"), base.parent / (base.name + "-thumb.jpg")]
        loop = GIF.parent / (OLD[i] + ".gif")
    else:
        base = DEST / f"orbit_{i:03}"
        stills = [base.with_suffix(".jpg"), DEST / (base.name + "_thumb.jpg")]
        loop = GIF / (slug(row) + ".gif")
    for photo in stills:
        with Image.open(photo) as img:
            img.load()
            assert img.width >= 168 and img.height >= 144, photo
    movie = base.with_suffix(".mp4")
    with av.open(str(movie)) as data:
        assert len(data.streams) == 1, movie
        track = data.streams.video[0]
        codec = track.codec_context
        codec.thread_count = 1
        assert codec.name == "h264" and codec.format.name == "yuv420p", movie
        assert codec.width * 9 == codec.height * 16 and track.average_rate == 24, movie
        samples = []
        for frame in data.decode(video=0):
            luma = np.frombuffer(frame.planes[0], np.uint8).reshape(
                -1, frame.planes[0].line_size
            )[: codec.height, : codec.width]
            samples.append(cv2.resize(luma, (80, 45), interpolation=cv2.INTER_AREA))
        assert len(samples) == track.frames and len(samples) >= 12, movie
        frames = np.stack(samples).astype("f")
        variation = float(np.mean(abs(frames - frames[0]), axis=(1, 2)).max())
        seam = float(np.mean(abs(frames[0] - frames[-1])))
        assert variation > 0.005, (movie, variation)
    with Image.open(loop) as img:
        assert img.info["loop"] == 0, loop
        duration = 0
        count = 0
        while True:
            img.load()
            duration += img.info["duration"]
            count += 1
            try:
                img.seek(count)
            except EOFError:
                break
        assert count >= 2 and abs(duration - len(samples) * 1000 / 24) < 100, (
            loop,
            count,
            duration,
        )
    return {
        "i": i,
        "frames": len(samples),
        "gif": count,
        "seam": round(seam, 3),
        "change": round(variation, 3),
        "hash": sha256(movie.read_bytes()).hexdigest(),
    }


def main():
    rows = json.loads((CACHE / "catalog.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(max_workers=6) as pool:
        report = list(pool.map(inspect, rows))
    (CACHE / "check-media.json").write_text(json.dumps(report, indent=2))
    unique = defaultdict(list)
    for result in report:
        unique[result["hash"]].append(result["i"])
    print(
        "Videos and GIFs",
        len(report),
        "video frames",
        sum(r["frames"] for r in report),
        "GIF frames",
        sum(r["gif"] for r in report),
    )
    print("Same video content", [ids for ids in unique.values() if len(ids) > 1])
    print(
        "Loop transitions > 1", [(r["i"], r["seam"]) for r in report if r["seam"] > 1]
    )
    print(
        "Small changes", [(r["i"], r["change"]) for r in report if r["change"] < 0.35]
    )


if __name__ == "__main__":
    main()
