"""Procedural anatomy for Orbit. Geometry is specified in centimetres, +Y faces forward."""

import bpy
import numpy as np
from mathutils import Vector
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes


class Form:
    """A small, local signed field per body segment. Smooth joins, no external models."""

    def __init__(self, lo, hi, step=0.36):
        self.lo = np.array(lo)
        self.step = step
        self.f = np.full(
            np.ceil((np.array(hi) - self.lo) / step).astype(int) + 1, 200, np.float32
        )

    def put(self, pos, radius, blend=1.0, basis=None, power=2.0, cut=False):
        radius = np.array(radius)
        pos = np.array(pos)
        extent = (radius if basis is None else np.abs(basis) @ radius) + 2 * blend + 1
        bounds = np.array([pos - extent, pos + extent])
        a, b = np.clip(
            np.round((bounds - self.lo) / self.step).astype(int), 0, self.f.shape
        )
        box = tuple(slice(i, j) for i, j in zip(a, b))
        x, y, z = [
            v.astype("f") * self.step + float(offset)
            for v, offset in zip(np.ogrid[box], self.lo - pos)
        ]
        if basis is not None:
            x, y, z = [
                float(i) * x + float(j) * y + float(k) * z for i, j, k in basis.T
            ]
        x, y, z = [a / float(b) for a, b in zip((x, y, z), radius)]
        if power == 2:
            d = np.sqrt(x * x + y * y + z * z)
        else:
            d = (np.abs(x) ** power + np.abs(y) ** power + np.abs(z) ** power) ** (
                1 / power
            )
        d = (d - 1) * float(radius.min())
        prev = self.f[box]
        if cut:
            prev = -prev
        mix = np.maximum(0, blend - np.abs(prev - d))
        d = np.minimum(prev, d) - 0.25 * mix * mix / blend
        self.f[box] = -d if cut else d

    def spindle(self, a, b, rx, ry=None, blend=1, ref=(0, 1, 0), **kwargs):
        a, b = Vector(a), Vector(b)
        w = (b - a).normalized()
        u = Vector(ref).cross(w)
        if u.length < 0.01:
            u = Vector((0, 0, 1)).cross(w)
        u.normalize()
        v = w.cross(u)
        self.put(
            (a + b) * 0.5,
            (rx, ry or rx, (a - b).length * 0.5),
            blend,
            np.array([u, v, w]).T,
            **kwargs,
        )

    def profile(self, rings, blend=1.0, power=2.0):
        z, rx, ry, cx, cy = np.array(rings).T
        x, y, h = [
            v.astype("f") * self.step + float(o)
            for v, o in zip(np.ogrid[tuple(slice(n) for n in self.f.shape)], self.lo)
        ]
        a, b, u, v = [
            PchipInterpolator(z, q)(h.clip(z[0], z[-1])).astype("f")
            for q in (rx, ry, cx, cy)
        ]
        f = (np.abs((x - u) / a) ** power + np.abs((y - v) / b) ** power) ** (1 / power)
        d = np.maximum(np.maximum(z[0] - h, h - z[-1]), (f - 1) * np.minimum(a, b))
        mix = np.maximum(0, blend - np.abs(self.f - d))
        self.f[:] = np.minimum(self.f, d) - 0.25 * mix * mix / blend

    def mesh(self, name, mat):
        v, f, _, _ = marching_cubes(
            self.f, 0, allow_degenerate=False, gradient_direction="descent"
        )
        v = self.lo + v * self.step
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(v.tolist(), [], f.tolist())
        mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), dtype=bool))
        mesh.materials.append(mat)
        mesh.update()
        return mesh


def torso(mat):
    a = Form((-29, -18, 84), (29, 19, 164), 0.41)
    a.profile(
        [
            (87, 12, 8, 0, 0),
            (94, 15, 10.5, 0, 0),
            (106, 14.4, 10.2, 0, 0.4),
            (112, 14, 9.4, 0, 0.65),
            (119, 15.2, 10.3, 0, 0.6),
            (129, 18.3, 11.8, 0, 0.4),
            (138, 20.2, 12.2, 0, 0.1),
            (146, 19.5, 10.5, 0, 0),
            (150, 16.3, 8.5, 0, -0.8),
            (154, 7, 6, 0, -1),
            (159, 6.1, 5.6, 0, -0.8),
            (162, 5.7, 5.6, 0, -0.5),
        ],
        power=2.3,
    )
    for s in (-1, 1):
        a.spindle((s * 3, -1, 154), (s * 26, 0, 146), 5.4, 7, 2.4)
        a.spindle((s * 3, -4.8, 160), (s * 19, -4.8, 144), 3, 3.8, 2)
        a.spindle((s * 10.4, -5, 115), (s * 20, -4.5, 144), 5.2, 5.8, 2.4)
        a.spindle((s * 6, -9.6, 128), (s * 11.4, -8.2, 151), 5.3, 3.3, 1.9)
        a.spindle((s * 3, -8, 104), (s * 4, -10.3, 141), 2.6, 2.0, 1.7)
        a.spindle((s * 13.9, 2.7, 104), (s * 12, 6, 125), 2.35, 3.45, 1.6)
        a.put((s * 9, 10.5, 138.6), (8.9, 4.32, 6.8), 1.1, power=2.5)
        a.spindle((s * 0.8, 11, 140), (s * 21, 5.2, 145.6), 4.4, 3.8, 1.8)
        a.spindle((s * 1, 10.5, 146), (s * 18, 6.7, 148), 1.1, 1.2, 1.1)
        for z, y, width, height in [
            (128.5, 11.3, 4.9, 3.45),
            (121.5, 10.6, 4.7, 3.6),
            (114.7, 9.6, 4.15, 3.4),
            (107.85, 9.9, 4.15, 4.45),
        ]:
            a.put((s * (width + 0.17), y, z), (width, 2.5, height), 1.13, power=2.25)
        for i in range(3):
            a.spindle(
                (s * (10.6 - 0.42 * i), 9.7 - 0.64 * i, 125 - 3 * i),
                (s * (17 - 0.84 * i), 5.5, 132 - 3.1 * i),
                1.8,
                1.65,
                1.1,
            )
    return a.mesh("Anatomy • trunk", mat)


def head(mat):
    a = Form((-12, -14, 146), (12, 17, 185), 0.24)
    a.profile(
        [
            (148, 6.5, 5.9, 0, -0.9),
            (155, 6.25, 6.45, 0, -0.4),
            (161, 5.9, 6.5, 0, 0.55),
            (166, 5.4, 5.6, 0, 1),
            (168, 4.6, 5.3, 0, 1),
        ],
        power=2.1,
    )
    a.put((0, 0.15, 172.5), (8.2, 9.95, 10.25), 1.2, power=2.08)
    a.profile(
        [
            (159.5, 0.7, 0.9, 0, 7.68),
            (160.1, 2.5, 2.4, 0, 7.63),
            (161, 4.1, 4.3, 0, 6.3),
            (163.4, 6.1, 6.15, 0, 4.7),
            (166, 6.83, 8.04, 0, 2.8),
            (170, 7.52, 8.2, 0, 2.5),
            (174, 7.36, 8.6, 0, 2.1),
            (179, 4.9, 6, 0, 1),
        ],
        0.95,
        2.25,
    )
    for s in (-1, 1):
        a.spindle((s * 7.7, 0.45, 164.6), (s * 8.34, -0.1, 170.3), 1.12, 1.48, 0.5)
        a.spindle((s * 5.2, 2, 164), (s * 1, 6.1, 151), 1, 1.25, 1.05)
    return a.mesh("Anatomy • head", mat)


def upper(mat):
    a = Form((-11, -12, -11), (11, 11, 38), 0.28)
    a.profile(
        [
            (-4, 4, 4, 0, 0),
            (0, 6.2, 6.75, 0, 0),
            (9, 5.35, 6.1, 0, -0.5),
            (17, 5.15, 6.1, 0, -0.55),
            (22, 4.65, 5.6, 0, -0.65),
            (28, 3.72, 4.4, 0, -0.35),
            (31, 3.85, 3.75, 0, 0),
            (34, 2, 2, 0, 0),
        ]
    )
    a.put((0, 0, 31.7), (4.1, 3.95, 4.2), 1)
    a.put((0.2, -4.05, 15.9), (4.7, 3.9, 12.6), 1.45)
    a.spindle((4.7, -2.7, 9), (1.2, -5.7, 27), 2.2, 2.5, 1.1)
    a.spindle((4.5, 0, 14), (2.9, 1, 31), 1.55, 2.7, 1)
    a.put((0, 0, 1.4), (6.75, 7.25, 8.3), 1.9)
    return a.mesh("Anatomy • upper arm", mat)


def biceps(mat):
    a = Form((-7, -3, 4), (7, 10, 33), 0.23)
    a.spindle((-0.98, 2.1, 6.1), (-1.6, 4.05, 29.3), 3.37, 3.7, 1.0)
    a.spindle((2.3, 1.95, 6), (1.65, 3.55, 28.5), 3.02, 3.75, 1.6)
    return a.mesh("Biceps", mat)


def deltoid(mat):
    a = Form((-10, -11, -10), (12, 11, 20), 0.235)
    a.spindle((2, 0, -7.2), (4.25, -0.2, 16.5), 6.1, 5.9, 1.65)
    a.spindle((-0.2, 4.2, -5.4), (4.1, 2.6, 14), 5.4, 4.8, 2.4)
    a.spindle((-0.25, -4.45, -5.5), (3.8, -3.3, 13.8), 5.5, 4.6, 2.15)
    a.put((0, 0, 0.7), (7.55, 7.85, 8.42), 1.75)
    return a.mesh("Deltoid", mat)


def forearm(mat):
    a = Form((-9, -9, -6), (9, 10, 32), 0.245)
    a.profile(
        [
            (-3, 1, 1, 0, 0),
            (0, 3.64, 3.9, 0, -0.45),
            (7, 4.9, 4.9, 0, 0),
            (12, 4.48, 4.47, 0, 0),
            (22, 3.03, 3, 0, 0),
            (27, 2.95, 2.3, 0, 0),
            (29.8, 3.1, 2.35, 0, 0),
        ],
        power=2.13,
    )
    a.spindle((2.7, 1, -1.7), (2.9, 1.25, 22.7), 2.5, 3.1, 1.15)
    a.spindle((-2.4, 1.1, -0.8), (-1.5, 2.1, 20.3), 2.9, 3.1, 1.0)
    a.spindle((-1.5, -2.35, -3), (1, -1.65, 25), 2.65, 2.1, 1.0)
    a.put((0, -1, 0.3), (3.7, 3.65, 4.1), 1.1)
    return a.mesh("Anatomy • forearm", mat)


def grip(mat):
    # Local X along the handle. Bridge the knuckles over the bar, wrap fingers underneath.
    a = Form((-7, -7, -10), (7, 7, 7), 0.16)
    a.spindle((-0.15, -0.15, -7.85), (0, -2.55, 3.23), 3.82, 1.72, 0.88, power=2.4)
    a.put((0, -2.25, 1.1), (4.34, 1.95, 2.37), 0.8, power=2.3)
    for i, x in enumerate([-3.12, -1.05, 1.06, 3.12]):
        r = 1.07 if i != 0 else 0.96
        a.spindle(
            (x, -3.75, 1.6), (x, 2.7, 2.35), r, 1.27, 0.41, ref=(0, 0, 1), power=2.8
        )
        a.spindle((x, 1.9, 3), (x, 2.7, -1.5), r, 1.21, 0.38, power=2.5)
        a.spindle((x, 2.55, -0.2), (x, 0.9, -2.85), r, 1, 0.4)
    a.spindle((2.8, -2.5, -5), (4.5, 0.9, -1.25), 1.61, 1.7, 0.8)
    a.spindle((4.6, 1, -2.3), (0.55, 3.9, -1.45), 1.19, 1.3, 0.64)
    return a.mesh("Anatomy • closed grip", mat)


def legs(mat):
    a = Form((-25, -17, 4), (25, 16, 92), 0.39)
    for s in (-1, 1):
        a.spindle((s * 9, 0, 90), (s * 12.6, 2.1, 46), 7.25, 8.45, 1.2)
        a.spindle((s * 15.3, 3, 83), (s * 14, 4.2, 51), 4.5, 5.4, 1.75)
        a.spindle((s * 9, 5.25, 79), (s * 11.2, 6.75, 52.6), 4.34, 4.1, 1.8)
        a.spindle((s * 9, 3.4, 72), (s * 9.2, 5.3, 49.3), 4.15, 4.07, 1.6)
        a.spindle((s * 11.3, 2, 64), (s * 12, 3, 42), 5.5, 5.4, 1.15)
        a.put((s * 12, 7, 49.6), (3.45, 1.90, 4.45), 1.1)
        a.spindle((s * 11.9, 1.65, 54), (s * 14, -0.6, 5), 4.74, 4.8, 1.6)
        a.spindle((s * 12.2, -1.9, 46.6), (s * 13.4, -4.3, 21), 5.68, 5.1, 1.35)
        a.spindle((s * 12.2, 2.6, 45), (s * 14, 1.05, 9), 3.86, 3.5, 1.6)
        a.spindle((s * 13, -0.25, 31), (s * 14, -0.8, 5.6), 3.1, 3.7, 1.2, power=2.3)
    return a.mesh("Anatomy • legs", mat)


def shorts(mat):
    a = Form((-27, -18, 59), (27, 17, 107), 0.33)
    a.profile(
        [
            (76, 7, 6, 0, 0),
            (81, 16, 11, 0, 0),
            (88, 19.25, 13.2, 0, -1.2),
            (94, 18.4, 12.62, 0, -0.1),
            (101, 16.3, 12.03, 0, 0.1),
            (104, 15.6, 11.92, 0, 0.35),
        ],
        power=2.36,
    )
    for s in (-1, 1):
        a.profile(
            [
                (62, 9.6, 10.7, s * 11.45, 2),
                (64, 9.63, 10.77, s * 11.4, 2),
                (75, 10, 11.45, s * 10.8, 1),
                (86, 10.84, 12.4, s * 9.8, -1.25),
                (90, 10.2, 10.3, s * 8, -1),
                (97, 7.1, 7.2, s * 8, 0.6),
            ],
            1.8,
            2.22,
        )
    return a.mesh("Training shorts", mat)


def shoe(mat):
    a = Form((-7, -10, 0), (7, 23, 14), 0.205)
    a.put((0, 1, 7), (4.72, 8.2, 5.4), 0.6, power=2.45)
    a.put((0, 8, 4.9), (5.5, 12.3, 3.01), 0.9, power=2.25)
    a.spindle((0, 13, 5.7), (0, 2, 10.7), 4.28, 2.75, 0.92, ref=(0, 0, 1))
    return a.mesh("Trainers", mat)
