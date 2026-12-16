"""Rebuild the unposed Cime input mesh from Blender Studio's CC0 bundle."""

import argparse
import hashlib
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import numpy as np

CACHE = Path(__file__).resolve().parents[2] / "artifacts/orbite-check/orbit-render"
BUNDLE = "human-base-meshes-bundle-v1.4.1"
URL = f"https://mirror.blender.org/demo/asset-bundles/human-base-meshes/{BUNDLE}.zip"
SHA256 = "811f43accbb31a88266d932f8f5563b2d13586fca0ba2693aad1f5fe582b3515"


def _verify(path):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != SHA256:
            raise ValueError(f"Incorrect SHA-256 for {path.name}. Run with --fetch.")


def _read_mesh(obj, origin, graph):
    mesh = obj.evaluated_get(graph).data
    points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get("co", points.ravel())
    points = points @ np.array(obj.matrix_world.to_3x3()).T + np.array(
        obj.location - origin
    )
    mesh.calc_loop_triangles()
    faces = np.empty((len(mesh.loop_triangles), 3), dtype=np.int32)
    mesh.loop_triangles.foreach_get("vertices", faces.ravel())
    # Mirroring Y for Cime changes the winding, so reverse each triangle.
    return points, faces[:, ::-1]


def load_source(archive=CACHE / "blender.zip", *, fetch=False):
    """Return vertices in cm and triangle indices. Network access is opt-in."""
    archive = Path(archive)
    if fetch:
        archive.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=archive.parent) as tmp:
            download = Path(tmp) / "blender.zip"
            request = urllib.request.Request(
                URL, headers={"User-Agent": "Cime Blender importer/1.0"}
            )
            with (
                urllib.request.urlopen(request, timeout=90) as src,
                download.open("wb") as dst,
            ):
                shutil.copyfileobj(src, dst)
            _verify(download)
            download.replace(archive)
    elif not archive.is_file():
        raise FileNotFoundError(f"Missing {archive}. Run blender_source.py --fetch.")
    else:
        _verify(archive)

    import bpy

    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(archive) as bundle:
            path = bundle.extract(f"{BUNDLE}/human_base_meshes_bundle.blend", tmp)
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            names = [
                name
                for name in src.objects
                if "body_male_realistic" in name and "primitive" not in name
            ]
            dst.objects = names.copy()
        try:
            for obj in dst.objects:
                bpy.context.scene.collection.objects.link(obj)
            bpy.context.view_layer.update()
            body = dst.objects[names.index("GEO-body_male_realistic")]
            body.modifiers[0].levels = 2
            graph = bpy.context.evaluated_depsgraph_get()
            vertices, triangles = [], []
            offset = 0
            for obj in dst.objects:
                points, faces = _read_mesh(obj, body.location, graph)
                vertices.append(points)
                triangles.append(faces + offset)
                offset += len(points)
            points = np.concatenate(vertices) * [100.0, -100.0, 100.0]
            return points, np.concatenate(triangles)
        finally:
            for obj in dst.objects:
                data = obj.data
                bpy.data.objects.remove(obj, do_unlink=True)
                if not data.users:
                    bpy.data.meshes.remove(data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fetch", action="store_true", help="Download the official ZIP"
    )
    parser.add_argument("--save", action="store_true", help="Cache the raw mesh as NPZ")
    args = parser.parse_args()
    p, f = load_source(fetch=args.fetch)
    print(f"{len(p)} vertices, {len(f)} triangles")
    if args.save:
        np.savez(CACHE / "blender.npz", p=p, f=f)
