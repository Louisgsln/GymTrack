"""Decode every loop. Report camera cuts, blank media or duplicate choreography."""

import argparse
import importlib
import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256

import av
import cv2
import numpy as np
from batch import CACHE, MODULES, Studio, cycle, outputs
from PIL import Image


def inspect(row):
    i = row["i"]
    base, tile, loop = outputs(row)
    for photo, size in (
        (base.with_suffix(".jpg"), (480, 270)),
        (tile.with_suffix(".jpg"), (192, 168)),
    ):
        with Image.open(photo) as img:
            img.load()
            assert img.size == size, (photo, img.size)
    movie = base.with_suffix(".mp4")
    with av.open(str(movie)) as data:
        assert len(data.streams) == 1, movie
        track = data.streams.video[0]
        codec = track.codec_context
        codec.thread_count = 1
        assert codec.name == "h264" and codec.format.name == "yuv420p", movie
        assert (codec.width, codec.height) == (640, 360) and track.average_rate == 24, (
            movie
        )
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
        assert img.size == (512, 288) and img.info["loop"] == 0, loop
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


def check_athlete():
    """Catch split shoulders, invalid bone references or unmapped muscles."""
    from athlete import HERE, TARGET
    from scipy.sparse import coo_array
    from scipy.sparse.csgraph import connected_components

    with np.load(HERE / "athlete.npz") as data:
        vertices, faces = data["vertices"], data["faces"]
    assert vertices.dtype == np.float32 and vertices.shape[1] == 40
    assert np.isfinite(vertices).all() and faces.shape[1] == 3
    assert 0 <= faces.min() <= faces.max() < len(vertices)
    bones = vertices[:, 12:14]
    assert np.array_equal(np.unique(bones), np.arange(10))
    assert np.all((vertices[:, 14] >= 0) & (vertices[:, 14] <= 1))
    masks = vertices[:, 16:]
    assert masks.min() >= 0 and masks.max() <= 1
    for name, region in TARGET.items():
        assert masks[:, region].max() > 0.5, name

    # Both forearms must be connected to the trunk through the shoulders.
    edges = (faces.ravel(), faces[:, [1, 2, 0]].ravel())
    graph = coo_array(
        (np.ones(faces.size), edges), shape=(len(vertices), len(vertices))
    )
    _, component = connected_components(graph, directed=False)
    upper_body = component[np.isin(bones[:, 1], [2, 3, 4, 5])]
    assert np.unique(upper_body).size == 1, "Disconnected shoulder or arm"
    assert np.any((component == upper_body[0]) & (bones[:, 1] == 1)), "Detached neck"


def check_muscles(rows):
    # Measure after depth testing so an occluding bench or limb hides the mask.
    studio = Studio(256)
    coverage = {}
    for name in MODULES:
        module = importlib.import_module(name)
        for i in module.IDS if hasattr(module, "IDS") else module.MOVES:
            assert i not in coverage, (name, i)
            start, frames = cycle(module.make, rows[i])
            studio.cameras(frames, start.yaw, start.elevation)
            coverage[i] = []
            for quarter in range(4):
                frame = frames[round(quarter * len(frames) / 4)]
                studio.draw(frame)
                pixels = np.frombuffer(studio.scene.read(components=4), np.uint8)
                coverage[i].append(int(np.count_nonzero(pixels[3::4] > 127)))
    assert set(coverage) == {row["i"] for row in rows}
    (CACHE / "check-muscles.json").write_text(json.dumps(coverage, indent=2))
    hidden = [i for i, samples in coverage.items() if not max(samples)]
    print(
        "Small muscle projections",
        [i for i, samples in coverage.items() if max(samples) < 12],
    )
    if hidden:
        raise ValueError(f"No primary muscle visible at sampled poses: {hidden}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--muscles",
        action="store_true",
        help="Render and check the visible muscle masks at four poses.",
    )
    args = parser.parse_args()
    rows = json.loads((CACHE / "catalog.json").read_text(encoding="utf-8"))
    if args.muscles:
        check_athlete()
        check_muscles(rows)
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
    if len(unique) != len(report):
        duplicates = [ids for ids in unique.values() if len(ids) > 1]
        raise ValueError(f"Same video content: {duplicates}")
    print(
        "Loop transitions > 1", [(r["i"], r["seam"]) for r in report if r["seam"] > 1]
    )
    print(
        "Small changes", [(r["i"], r["change"]) for r in report if r["change"] < 0.35]
    )


if __name__ == "__main__":
    main()
