"""Bake the same procedural anatomy as the nine studio shots, for local GPU playback."""

from pathlib import Path

import numpy as np
import sculpt
from fast_simplification import simplify
from sculpt import Form
from skimage.measure import marching_cubes

CACHE = Path("artifacts/orbite-check/orbit-render")
meshes = {}


def bake(self, name, mat):
    points, faces, _, _ = marching_cubes(self.f, 0, allow_degenerate=False)
    points, faces = simplify(
        self.lo + points.astype(float) * self.step,
        faces,
        target_count=5600 if "trunk" in name else 1750,
        agg=5,
    )
    a, b, c = points[faces].transpose(1, 0, 2)
    normals = np.cross(b - a, c - a)
    if np.sum(a * normals) < 0:
        normals *= -1
    n = np.zeros_like(points)
    for ids in faces.T:
        np.add.at(n, ids, normals)
    n /= np.maximum(1e-8, np.linalg.norm(n, axis=1, keepdims=True))
    meshes[mat] = np.hstack((points, n)).astype("f")
    meshes[mat + "_faces"] = faces.astype("i")


def legs():
    # Separate segments allow full knee flexion. Local z always points distal.
    a = Form((-13, -12, -12), (13, 14, 52), 0.38)
    a.spindle((0, 0, -9), (0, 0.2, 47), 8.65, 9.7, 1.35)
    a.spindle((5, 2, 6), (2, 2, 42), 4.45, 6.45, 1.6)
    a.spindle((0, 6, 9), (0, 5, 39.2), 4.0, 4.35, 1.75)
    a.spindle((-3, 2, 17), (-3.1, 3.8, 43), 4.0, 4.05, 1.4)
    a.spindle((0, 0, 28), (0, 0, 50), 5.45, 5.5, 1.25)
    a.put((0, 3.7, 44), (3.5, 2.1, 4.1), 1.25)
    a.mesh("thigh", "thigh")
    a = Form((-9, -12, -7), (9, 9, 48), 0.3)
    a.spindle((0, 0, -5), (0, 0, 46), 4.32, 4.8, 1.2)
    a.spindle((0, 0, -4), (0.1, -4, 26), 5.75, 5.22, 1.35)
    a.spindle((0, 1.65, -4), (0, 0.8, 41), 3.7, 3.1, 1.6)
    a.spindle((0, 0, 18), (0, 0, 46), 3.06, 3.11, 1.2, power=2.3)
    a.put((0, 0, 41), (3.11, 3.18, 4.2), 1.2)
    a.mesh("shin", "shin")
    a = Form((-23, -18, -17), (23, 16, 14), 0.36)
    a.profile(
        [
            (-14, 4, 5, 0, -1),
            (-11, 14, 10, 0, -2),
            (-6, 18.1, 12.95, 0, -1.15),
            (1, 18, 12.62, 0, -0.2),
            (9, 15.85, 11.58, 0, 0.1),
        ],
        power=2.3,
    )
    for s in (-1, 1):
        a.put((s * 8, -4, -1.5), (10, 10.5, 10), 2)
    a.mesh("hips", "hips")
    a = Form((-18, -14, 6), (18, 15, 12), 0.28)
    a.profile(
        [
            (6, 15.95, 12, 0, 0.2),
            (7, 16.3, 12.33, 0, 0.2),
            (10, 15.92, 12.17, 0, 0.2),
            (10.6, 15.6, 11.9, 0, 0.2),
        ],
        power=2.3,
    )
    a.mesh("belt", "belt")
    a = Form((-13, -15, -11), (13, 15, 33), 0.33)
    a.profile(
        [
            (-9, 2, 3, 0, 0),
            (-5, 8, 9.5, 0, 0),
            (0, 9.7, 11, 0, 0),
            (8, 10.12, 11.6, 0, -0.25),
            (18, 10.1, 11.55, 0, 0.13),
            (28, 9.95, 11, 0, 0.32),
            (28.8, 9.88, 10.95, 0, 0.32),
        ],
        power=2.2,
    )
    a.mesh("shorts", "shorts")
    a = Form((-7, -10, -1), (7, 23, 5), 0.22)
    a.profile(
        [
            (0, 4.42, 13.16, 0, 6.7),
            (0.8, 5.08, 13.92, 0, 6.7),
            (2.6, 5.15, 13.87, 0, 6.7),
            (3.6, 4.78, 13.57, 0, 6.7),
        ],
        power=2.6,
    )
    a.mesh("sole", "sole")


def hand():
    a = Form((-8, -4, -10), (8, 5, 14), 0.2)
    a.spindle((0, 0, -8), (0, 0, 6), 4.45, 1.96, 0.98, power=2.4)
    for i, x in enumerate([-3.05, -1.05, 0.96, 2.96]):
        a.spindle(
            (x, 0, 1),
            (x * 1.12, 0.54, [9.9, 11.4, 12.2, 11.6][i]),
            0.94,
            1.12,
            0.5,
            power=2.65,
        )
    a.spindle((1.9, -0.15, -5.7), (6.85, 1.35, 4.45), 1.65, 1.71, 0.9)
    a.mesh("hand", "open")


if __name__ == "__main__":
    Form.mesh = bake
    for part in (
        "torso",
        "head",
        "upper",
        "biceps",
        "deltoid",
        "forearm",
        "grip",
        "shoe",
    ):
        getattr(sculpt, part)(part)
    legs()
    hand()
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez(CACHE / "figure.npz", **meshes)
    print("Baked", len(meshes) // 2, "parts")
