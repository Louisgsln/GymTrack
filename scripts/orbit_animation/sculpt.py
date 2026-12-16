"""Procedural anatomy for Cime. Geometry is specified in centimetres, +Y faces forward."""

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

    def relief(self, front, back):
        """Offset the field along the front-back axis before extracting normals."""
        shift = np.stack((back, -front), axis=1).astype("f") / self.step
        src = self.f.copy()
        for i in range(src.shape[1]):
            y = self.lo[1] + self.step * i
            weight = np.clip((abs(y) - 1) / 6, 0, 1)
            offset = shift[:, int(y >= 0)] * (weight * weight * (3 - 2 * weight))
            sample = np.clip(i + offset, 0, src.shape[1] - 1.001)
            j = sample.astype(np.int32)
            x, z = np.ogrid[: src.shape[0], : src.shape[2]]
            self.f[:, i, :] = src[x, j, z] + (sample - j) * (
                src[x, j + 1, z] - src[x, j, z]
            )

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
    a = Form((-29, -20, 84), (29, 21, 164), 0.30)
    # Continuous rib cage. The waist falls in just below the lower ribs,
    # then widens over the iliac crest and flows into the waistband.
    a.profile(
        [
            (87, 12, 8, 0, 0),
            (96, 15, 10.4, 0, 0),
            (104, 15.2, 10.8, 0, 0.25),
            (111, 14.15, 10.15, 0, 0.81),
            (116, 14.65, 10.38, 0, 0.84),
            (123, 16.65, 11.14, 0, 0.56),
            (130, 18.1, 11.85, 0, 0.22),
            (137, 19.2, 11.94, 0, -0.07),
            (143, 19.55, 11.15, 0, -0.15),
            (147.5, 18.94, 9.38, 0, -0.54),
            (150.3, 16, 7.72, 0, -1.02),
            (153, 9.1, 6.7, 0, -0.94),
            (156, 6.05, 5.95, 0, -0.35),
            (160, 5.4, 5.5, 0, 0.35),
        ],
        power=2.24,
    )
    for s in (-1, 1):
        a.spindle((s * 2, -2.8, 154), (s * 26, -0.6, 145.5), 4.3, 7.6, 3.8)
        a.spindle((s * 2, -4.2, 159.2), (s * 20.8, -5.7, 145.6), 2.88, 3.75, 2.1)
        # Axillary folds are continuations of the broad chest and back.
        a.spindle((s * 7, 8.8, 136.7), (s * 22.9, 4.35, 145.4), 4.45, 3.9, 2.9)
        a.spindle((s * 11.4, -5.2, 113.8), (s * 19.4, -5.4, 144.1), 4.92, 5.25, 2.8)
        a.spindle((s * 9, -8.55, 133.7), (s * 22.4, -4.3, 145.1), 4.9, 3.9, 2.4)

    # Displace the continuous skin envelope in centimetres. Its slope rather
    # than a collection of separate ellipsoids defines the muscle boundaries.
    xx, zz = np.ogrid[: a.f.shape[0], : a.f.shape[2]]
    x = xx.astype("f") * a.step + a.lo[0]
    z = zz.astype("f") * a.step + a.lo[2]
    r = np.sqrt(x * x + 0.12)

    def g(t, width):
        return np.exp(-((t / width) ** 2))

    def fade(v, lo, hi):
        t = np.clip((v - lo) / (hi - lo), 0, 1)
        return t * t * (3 - 2 * t)

    # Fibres fan from the sternum to the upper arm. Roll the lower border
    # upwards laterally and taper the clavicular head into the shoulder.
    low = 131.9 + 0.031 * (r - 6.8) ** 2
    high = 146.4 + 0.13 * r
    outer = fade(r, 21.5, 15.2)
    inner = 1.0 - 0.54 * g(x, 1.11)
    pec = inner * outer * fade(z - low, -1.25, 4.0) * fade(z - high, 1.8, -5.7)
    front = pec * (1.52 + 1.48 * g(r - 10, 6.45) + 0.45 * g(z - low - 4.3, 3.1))
    front -= 0.23 * outer * g(z - low + 0.35, 0.95) * fade(r, 1, 4.1)
    collar = 146.4 + 0.21 * r + 0.64 * np.sin(0.29 * r)
    front += 0.62 * g(z - collar, 1.28) * fade(r, 0.36, 3.3) * fade(r, 20, 14.2)
    front -= 0.43 * g(z - 147.1, 1.21) * g(x, 2.56)
    # The rectus is one sheet with a linea alba and three shallow, slightly
    # asymmetric tendinous intersections. Obliques wrap around its flanks.
    waist = 7.5 + 0.058 * (z - 118)
    abs_area = (
        fade(r, waist + 1.6, waist - 1.6) * fade(z, 102, 109) * fade(z, 133.5, 129.8)
    )
    front += abs_area * (1.06 + 0.88 * g(r - 4.61, 3.22) - 0.67 * g(x, 0.91))
    for h, angle in ((112.2, 0.09), (118.8, -0.055), (125.1, -0.12)):
        front -= 0.52 * g(z - h - angle * r - 0.42 * np.tanh(x), 1.01) * abs_area
    front -= 0.67 * g(x, 0.68) * g(z - 111.7, 0.98)
    front += 1.5 * g(r - 11.2 - 0.19 * (z - 115), 3.12) * g(z - 115, 9.3)
    front -= 0.48 * g(z - 99.0 - 0.82 * r, 1.18) * fade(r, 5, 10) * fade(r, 16, 13)
    for k in range(3):
        front += (
            0.64
            * g(z - 130.5 + 3.1 * k - 0.68 * (r - 14), 1.46)
            * g(r - 14.4 + 0.67 * k, 3.5)
        )

    # Scapular spine, posterior deltoid insertion and rhomboids sweep
    # outwards. Keep the lumbar valley narrow where the erectors border it.
    back = 2.11 * g(r - 3.1 - 0.032 * (z - 119), 2.97) * g(z - 119, 15.2)
    back += 2.37 * g(r - 4.25 - 0.26 * (z - 136), 4.22) * g(z - 137, 10.5)
    back += 2.45 * g(z - 151 + 0.42 * r, 3.03) * g(r - 8.8, 8.45)
    back += 2.14 * g(r - 13.6, 4.88) * g(z - 138 - 0.39 * (r - 13.6), 4.1)
    back += 2.67 * g(r - 10.1 - 0.39 * (z - 122), 5.41) * g(z - 126.8, 10.62)
    back += 1.1 * g(z - 133 - 0.59 * (r - 14), 2.5) * g(r - 15.5, 5.7)
    back += 0.86 * g(z - 142 + 0.21 * r, 1.48) * g(r - 11.3, 5.64)
    back -= 0.48 * g(r - 8.8 - 0.58 * (z - 131), 1.42) * g(z - 133, 7.88)
    back -= 0.85 * g(x, 1.11) * g(z - 135, 22)
    a.relief(front, back)
    return a.mesh("Anatomy • trunk", mat)


def head(mat):
    a = Form((-11, -13, 146), (11, 16, 185), 0.2)
    a.profile(
        [
            (148, 6.7, 6.75, 0, -1.0),
            (155, 6.0, 6.6, 0, -0.6),
            (161, 5.65, 6.6, 0, 0.1),
            (166, 5.7, 6.0, 0, 0.3),
            (168, 4.6, 5.3, 0, 0.6),
        ],
        power=2.1,
    )
    a.put((0, 5.66, 156.3), (1.42, 0.91, 1.95), 0.8)
    # Cranial vault and occiput. Taper the lower face from the jaw hinge to the chin.
    a.put((0, -0.38, 173.6), (7.94, 9.89, 9.15), 1.6, power=2.12)
    a.profile(
        [
            (159.5, 0.65, 0.8, 0, 8.2),
            (160.2, 3.2, 3.4, 0, 6.8),
            (162.4, 5.88, 5.8, 0, 4.55),
            (165.3, 6.32, 7.0, 0, 3.65),
            (168.8, 7.15, 7.94, 0, 2.66),
            (170.7, 7.19, 8.0, 0, 2.39),
            (173.6, 7.12, 8.35, 0, 2.22),
            (176.9, 6.47, 8.1, 0, 1.66),
            (180.6, 4.5, 5.3, 0, 0.78),
        ],
        1.22,
        2.38,
    )
    a.put((0, 9.47, 161.12), (2.37, 1.42, 1.45), 0.83, power=2.24)
    a.put((0, 9.46, 164.12), (3.4, 1.51, 1.85), 0.73)
    # Closed, relaxed lips and a shallow seam that survives mesh reduction.
    a.put((0, 10.67, 163.64), (2.15, 0.68, 0.49), 0.29)
    a.put((0, 10.73, 164.31), (2.35, 0.68, 0.44), 0.28)
    a.put((0, 11.18, 163.98), (2.46, 0.46, 0.15), 0.12, cut=True)
    for s in (-1, 1):
        a.spindle((s * 5.1, 3.74, 162), (s * 5.8, 4.46, 168.8), 1.18, 2.31, 1.0)
        a.put((s * 4.18, 7.23, 168.36), (2.35, 2.37, 1.96), 1.05)
        a.spindle((s * 0.21, 10.09, 172.2), (s * 6.32, 8.1, 172.36), 0.86, 1.07, 0.81)
        a.put((s * 3.2, 10.64, 170.63), (2.62, 1.69, 1.39), 0.58, cut=True)
        a.spindle((s * 1.29, 9.58, 170.54), (s * 5.21, 8.44, 170.79), 0.74, 0.94, 0.43)
        a.spindle((s * 7.39, 0.78, 165.66), (s * 8.08, -0.58, 171.86), 0.99, 1.39, 0.55)
        a.put((s * 8.91, 0, 169.39), (0.73, 0.91, 1.86), 0.28, cut=True)
        # Sternocleidomastoid from the mastoid behind the ear to the sternum.
        a.spindle((s * 5.78, 0.65, 166.4), (s * 1.27, 5.82, 150.7), 1.15, 1.55, 1.15)
    a.spindle((0, 9.91, 172.7), (0, 11.89, 166.77), 0.86, 0.98, 0.8)
    a.put((0, 11.75, 167.15), (0.97, 1.02, 0.85), 0.58)
    for s in (-1, 1):
        a.put((s * 1.03, 10.82, 166.8), (0.78, 0.91, 0.62), 0.49)
    return a.mesh("Anatomy • head", mat)


def upper(mat):
    a = Form((-11, -12, -11), (11, 11, 38), 0.28)
    a.profile(
        [
            (-4, 4, 4, 0, 0),
            (0, 6.1, 6.25, 0, 0),
            (9, 5.3, 5.78, 0, -0.35),
            (17, 5.03, 5.55, 0, -0.4),
            (22, 4.58, 4.93, 0, -0.55),
            (28, 3.56, 3.85, 0, -0.12),
            (31, 3.91, 3.27, 0, 0),
            (34, 2, 2, 0, 0),
        ]
    )
    # Two heads flank the flat triceps tendon above the olecranon.
    a.spindle((-2.44, -3.25, 2), (-1.72, -4.69, 26.4), 3.38, 3.35, 1.13)
    a.spindle((3.59, -2.72, 7.5), (1.74, -5.46, 23.8), 2.62, 3.29, 0.96)
    a.spindle((-2.85, -2.29, 17), (-2.47, -2.51, 30.7), 1.79, 2.61, 1.18)
    a.spindle((0, -4.5, 16.7), (0, -3.4, 32.8), 2.13, 1.62, 1.1)
    a.spindle((4.18, 0.53, 12), (2.72, 1.22, 30.7), 1.71, 2.83, 1.02)
    a.put((0, -0.8, 31.4), (3.83, 3.47, 3.76), 1.14)
    a.put((0, -3.61, 31.94), (1.93, 1.23, 2.24), 1.18)
    a.put((-3.05, -0.48, 30.9), (1.46, 2, 1.86), 0.92)
    a.put((0, 0, 1.4), (6.23, 6.58, 7.31), 1.71)
    return a.mesh("Anatomy • upper arm", mat)


def biceps(mat):
    a = Form((-7, -3, 4), (7, 10, 33), 0.23)
    a.spindle((-1.9, 2.17, 5.4), (-1.07, 3.89, 28.47), 3.18, 3.98, 1.08)
    a.spindle((2.01, 2.43, 4.6), (0.95, 3.68, 27.53), 2.91, 3.89, 1.32)
    a.spindle((0.12, 4.33, 21.3), (0.47, 3.25, 31.97), 1.36, 1.37, 1.03)
    return a.mesh("Biceps", mat)


def deltoid(mat):
    a = Form((-10, -11, -10), (12, 11, 20), 0.235)
    # An acromial shelf, tapering into the humerus rather than a ball joint.
    a.profile(
        [
            (-6.62, 1.9, 2.74, -0.53, -0.28),
            (-5, 5.69, 5.71, -0.21, -0.22),
            (-1.6, 7.46, 7.22, 0.19, -0.15),
            (3.4, 7.05, 7.11, 0.88, 0),
            (9.1, 3.87, 5.06, 2.51, 0),
            (15.8, 0.97, 1.13, 4.28, 0),
        ]
    )
    a.spindle((3.04, -0.3, -5.32), (4.55, -0.22, 16.13), 4.38, 4.18, 1.3)
    a.spindle((-1.7, 4.9, -4.75), (5.28, 2.04, 14.65), 4.65, 4.4, 1.19)
    a.spindle((-2.83, -5.55, -4.29), (5.19, -2.43, 13.33), 4.35, 4.16, 1.28)
    return a.mesh("Deltoid", mat)


def forearm(mat):
    a = Form((-9, -9, -6), (9, 10, 32), 0.245)
    a.profile(
        [
            (-3, 1, 1, 0, 0),
            (0, 3.64, 3.9, 0, -0.45),
            (6.85, 4.58, 4.42, -0.12, 0),
            (12, 4.04, 3.94, -0.21, 0.15),
            (21, 3.18, 2.94, -0.06, 0),
            (26.5, 2.84, 2.03, 0, 0),
            (29.8, 3.04, 2, 0, 0),
        ],
        power=2.13,
    )
    a.spindle((2.79, 0.31, -2.27), (2.11, 1.54, 22.16), 2.8, 3.3, 1.2)
    a.spindle((3.12, -1.66, 1), (0.84, -2.13, 20.9), 1.88, 2.37, 0.87)
    a.spindle((-2.72, 1.42, -1.49), (-0.84, 2.3, 18.86), 2.76, 3.16, 1.05)
    a.spindle((-1.52, -2.24, -2.47), (0.66, -1.69, 22), 2.87, 2.42, 1.06)
    a.put((0, -0.67, 0.3), (3.48, 3.64, 3.84), 1.16)
    a.put((-2.41, -0.37, 27.31), (0.84, 1.43, 1.52), 0.49)
    a.spindle((2.88, 1.95, 13), (2.2, 1.25, 28), 0.98, 0.77, 0.68)
    a.spindle((-0.5, 3.24, 16), (-0.89, 1.83, 29.29), 0.68, 0.63, 0.58)
    return a.mesh("Anatomy • forearm", mat)


def grip(mat):
    # Local X along the handle. Bridge the knuckles over the bar, wrap fingers underneath.
    a = Form((-7, -7, -10), (7, 7, 7), 0.16)
    a.spindle((-0.15, -0.15, -7.85), (0, -2.55, 3.23), 3.82, 1.72, 0.88, power=2.4)
    a.put((0, -2.25, 1.1), (4.24, 1.79, 2.16), 0.8, power=2.3)
    a.put((1.93, -1.32, -4.13), (2.18, 2.08, 2.84), 0.92)
    for i, x in enumerate([-3.12, -1.05, 1.06, 3.12]):
        r = (0.89, 0.98, 1.01, 0.96)[i]
        z = (1.42, 2.02, 2.24, 2.1)[i]
        a.put((x, -2.73, z), (r, 1.14, 1.3), 0.51)
        a.spindle((0.55 * x, -1.79, -5.3), (x, -3.48, z), 0.68, 0.62, 0.57)
        a.spindle((x, -3.75, z), (x, 2.7, 2.35), r, 1.1, 0.39, ref=(0, 0, 1), power=2.8)
        a.spindle((x, 1.9, 3), (x, 2.7, -1.5), r, 1.09, 0.41, power=2.5)
        a.spindle((x, 2.55, -0.2), (x * 0.95, 0.89, -z - 0.76), r * 0.91, 1, 0.4)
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
    a = Form((-7, -10, 0), (7, 23, 15), 0.205)
    a.put((0, -0.75, 6.72), (4.34, 5.86, 5.1), 0.85, power=2.65)
    a.put((0, 10, 4.68), (5.06, 10.36, 2.94), 0.88, power=2.45)
    a.spindle((0, 14, 5.2), (0, 0.3, 10), 4.04, 2.9, 0.95, ref=(0, 0, 1))
    # Padded collar, tongue and low laces follow the angle of the instep.
    a.put((0, -0.75, 10.43), (4.45, 5.36, 1.87), 0.55)
    a.put((0, -0.53, 12.66), (3.45, 4.35, 2.72), 0.48, cut=True)
    a.spindle((0, 12.51, 7.42), (0, 3.1, 12.56), 2.57, 0.98, 0.62, ref=(0, 0, 1))
    for i in range(4):
        y = 5.5 + 1.65 * i
        z = 14.2 - 0.5 * y
        a.spindle((-2.66, y, z), (2.66, y, z), 0.42, 0.51, 0.29)
    return a.mesh("Trainers", mat)
