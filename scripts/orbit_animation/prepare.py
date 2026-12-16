"""Bake Cime anatomy into independent, articulated meshes for local GPU playback."""

from pathlib import Path

import numpy as np
import sculpt
from fast_simplification import simplify
from scipy.ndimage import map_coordinates
from sculpt import Form
from skimage.measure import marching_cubes

CACHE = Path("artifacts/orbite-check/orbit-render")
meshes = {}


def bake(self, name, mat):
    points, faces, _, _ = marching_cubes(self.f, 0, allow_degenerate=False)
    points, faces = simplify(
        self.lo + points.astype(float) * self.step,
        faces,
        target_count={"torso": 9600, "head": 3200, "thigh": 2600}.get(mat, 2000),
        agg=5,
    )
    # Keep the sculpt's surface normals after decimation. Face-weighted normals
    # bias shallow muscle separations towards the adjacent, flatter large faces.
    sample = ((points - self.lo) / self.step).T
    n = np.stack(
        [
            map_coordinates(
                np.gradient(self.f, axis=i), sample, order=1, mode="nearest"
            )
            for i in range(3)
        ],
        axis=1,
    )
    n /= np.maximum(1e-8, np.linalg.norm(n, axis=1, keepdims=True))
    meshes[mat] = np.hstack((points, n)).astype("f")
    meshes[mat + "_faces"] = faces.astype("i")


def legs():
    # Separate segments allow full knee flexion. Local z always points distal.
    a = Form((-13, -13, -12), (13, 14, 52), 0.3)
    a.profile(
        [
            (0, 6, 7, 0, 0),
            (13, 8.75, 9.6, -0.3, -0.2),
            (22, 8.05, 8.9, -0.5, 0),
            (31, 6.65, 7.24, -0.4, 0.35),
            (39.5, 5.0, 5.42, 0, 0.36),
            (44, 5.16, 5.2, 0, 0.1),
            (47, 3.86, 3.8, 0, 0),
            (48.5, 1, 1, 0, 0),
        ]
    )
    # Vastus lateralis sweeps into the tendon above the lower medial teardrop.
    a.spindle((4.8, 2, 6), (3.15, 2.75, 41.5), 5.02, 6.15, 1.55)
    a.spindle((1.1, 6.1, 8), (-0.5, 5.4, 40.7), 3.82, 4.74, 1.25)
    a.spindle((-3.75, 3, 19), (-3.34, 3.89, 42.1), 3.81, 4.45, 1.22)
    a.spindle((-5.7, 0, 8), (-4.65, -0.65, 34), 3.7, 5.12, 1.55)
    # Paired hamstrings narrow into tendons on either side of the knee.
    a.spindle((2.52, -4.9, 6), (4.23, -3.52, 41.5), 4.35, 5.36, 1.35)
    a.spindle((-3.28, -5.06, 6), (-3.4, -3.14, 43), 4.12, 5.46, 1.28)
    for s in (-1, 1):
        a.spindle((s * 3.5, -5, 31), (s * 3.65, -2.6, 45.4), 1.38, 1.41, 1.1)
    a.spindle((0, 4.74, 36.2), (0, 4.48, 46.5), 2.38, 1.35, 1.12)
    a.put((0, 4.75, 43.7), (2.78, 1.7, 3.04), 0.83, power=2.3)
    a.mesh("thigh", "thigh")
    a = Form((-9, -12, -7), (9, 9, 48), 0.3)
    a.profile(
        [
            (-4, 1, 1, 0, 0),
            (0, 4.82, 5.08, 0, 0),
            (4, 4.84, 5.12, 0, 0),
            (12, 4.77, 5.56, 0, -0.95),
            (19, 4.63, 5.02, 0, -1.04),
            (28, 3.52, 3.88, 0, -0.57),
            (37, 2.77, 3.32, 0, -0.18),
            (42, 3.05, 3.58, 0, 0),
            (45, 2.43, 2.5, 0, 0),
        ]
    )
    # The longer medial gastrocnemius overlaps the soleus and Achilles.
    a.spindle((-1.94, -2.3, 0), (-2.35, -4.22, 25.8), 4.02, 5.65, 1.21)
    a.spindle((2.2, -2.15, 0.75), (2.23, -4.15, 22.12), 3.75, 5.01, 1.15)
    a.spindle((0, -3.15, 8), (0, -2.94, 34.18), 4.42, 3.37, 1.54)
    a.spindle((0, -4.85, 21), (0, -3.36, 44.6), 1.49, 1.23, 1.02)
    a.spindle((2.93, 1.4, 2.4), (0.82, 2.13, 35.1), 2.42, 2.78, 1.15)
    a.spindle((-0.41, 4.1, 1), (-0.19, 2.25, 37), 1.42, 1.42, 1.08)
    a.put((-2.5, 0.2, 39.5), (1.07, 1.65, 2.17), 0.85)
    a.put((2.63, -0.32, 40.51), (1.16, 1.71, 2.36), 0.85)
    a.mesh("shin", "shin")
    a = Form((-23, -18, -17), (23, 16, 14), 0.36)
    a.profile(
        [
            (-11, 3, 4, 0, -1),
            (-8, 13.5, 9.5, 0, -1.2),
            (-4, 18.2, 12.15, 0, -0.75),
            (1, 18.25, 12.33, 0, -0.12),
            (9, 15.85, 11.58, 0, 0.1),
        ],
        power=2.3,
    )
    for s in (-1, 1):
        a.put((s * 8.25, -5.45, -1.35), (9.94, 9.68, 10.42), 1.8)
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
            (0, 9.58, 11.25, -0.36, -0.22),
            (6, 10.38, 11.88, -0.35, -0.5),
            (11, 10.11, 11.3, -0.19, -0.17),
            (14.6, 9.78, 10.93, -0.16, 0),
            (15, 9.98, 11.08, -0.16, 0),
            (15.8, 9.92, 11, -0.16, 0),
        ],
        power=2.2,
    )
    a.mesh("shorts", "shorts")
    a = Form((-7, -10, -1), (7, 23, 6), 0.22)
    a.profile(
        [
            (0, 4.68, 13.22, 0, 6.7),
            (0.56, 5.36, 13.92, 0, 6.7),
            (2.36, 5.39, 13.93, 0, 6.7),
            (3.12, 5.11, 13.69, 0, 6.7),
        ],
        power=2.6,
    )
    # Narrow the heel and rock the toe up without moving the contact patch.
    i, j, k = np.indices(a.f.shape, dtype="f")
    y = a.lo[1] + j * a.step
    i += (i + a.lo[0] / a.step) * np.clip((9 - y) / 9, 0, 1) * 0.15
    k -= (
        np.maximum(y - 14, 0) ** 2 * 0.031 + np.maximum(-y - 4, 0) ** 2 * 0.06
    ) / a.step
    a.f = map_coordinates(a.f, (i, j, k), order=1, mode="nearest")
    a.mesh("sole", "sole")


def hand():
    a = Form((-8, -4, -10), (8, 5, 14), 0.16)
    a.spindle((0, 0, -8.34), (0, 0, 5.19), 4.26, 1.79, 0.98, power=2.55)
    a.put((2.02, 0.78, -2.42), (1.97, 1.47, 3.35), 0.72)
    for i, x in enumerate([-3.05, -1.05, 0.96, 2.96]):
        r = (0.81, 0.94, 0.99, 0.93)[i]
        end = (9.63, 11.44, 12.22, 11.54)[i]
        mid = end - 3.65
        a.spindle((x * 0.64, -0.92, -4.77), (x, -0.86, 4), r, 0.86, 0.62)
        a.spindle((x, 0, 1.1), (x * 1.09, 0.14, mid + 0.79), r, 1.05, 0.45, power=2.75)
        a.spindle(
            (x * 1.08, 0.15, mid - 0.94),
            (x * 1.14, 0.59, end - 1.35),
            r * 0.89,
            0.9,
            0.39,
        )
        a.spindle(
            (x * 1.12, 0.37, end - 2.57),
            (x * 1.15, 1.16, end),
            r * 0.82,
            0.78,
            0.38,
            power=2.4,
        )
    a.spindle((2.3, 0.04, -4.32), (5.97, 0.8, 1.33), 1.38, 1.38, 0.92)
    a.spindle((4.83, 0.62, -0.25), (6.32, 1.72, 4.85), 1.04, 1.03, 0.6, power=2.32)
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
