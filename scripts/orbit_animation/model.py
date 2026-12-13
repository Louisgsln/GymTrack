"""Pose the segments, clothing and apparatus. All joints are in world space."""

from collections import defaultdict
from math import cos, pi, sin

import numpy as np
from rig import X, Y, Z, axes, cross, perpendicular, unit

COLORS = {
    "skin": (0.835, 0.865, 0.923),
    "white": (0.962, 0.972, 1),
    "metal": (0.49, 0.58, 0.72),
    "night": (0.082, 0.138, 0.26),
    "blue": (0.08, 0.32, 0.94),
    "ice": (0.43, 0.74, 0.98),
    "rubber": (0.061, 0.088, 0.15),
    "pad": (0.12, 0.205, 0.366),
    "band": (0.01, 0.59, 0.9),
    "wood": (0.73, 0.54, 0.35),
    "cable": (0.225, 0.287, 0.39),
    "active": (0.105, 0.395, 0.955),
}
BODY = {
    "chest": 1,
    "upper_chest": 2,
    "abs": 3,
    "obliques": 4,
    "lats": 5,
    "back": 6,
    "traps": 7,
    "lower_back": 8,
    "neck": 9,
}
SHOULDER = {"front_delts": 11, "rear_delts": 12, "side_delts": 13}


def primitives():
    # Bevelled rim normals prevent hard edges from sparkling at phone sizes.
    for name in ("box", "sphere", "cylinder"):
        vertices, faces = [], []
        if name == "box":
            for n in (X, Y, Z, -X, -Y, -Z):
                x, y, _ = axes(n, Y)
                k = len(vertices)
                for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
                    vertices.append([*((n + i * x + j * y) * 0.5), *n])
                faces.extend(((k, k + 1, k + 2), (k, k + 2, k + 3)))
        else:
            profile = [
                (0.001, -0.5, 0, -1),
                (0.94, -0.5, 0.15, -1),
                (1, -0.465, 1, -0.1),
                (1, 0.465, 1, 0.1),
                (0.94, 0.5, 0.15, 1),
                (0.001, 0.5, 0, 1),
            ]
            if name == "sphere":
                profile = [
                    (sin(t), cos(t), sin(t), cos(t)) for t in np.linspace(0, pi, 19)
                ]
            for row, (r, h, n, z) in enumerate(profile):
                for i in range(32):
                    a = i * pi / 16
                    k = len(vertices)
                    vertices.append(
                        [cos(a) * r, sin(a) * r, h, cos(a) * n, sin(a) * n, z]
                    )
                    if row:
                        j = k + 1 if i != 31 else k - 31
                        faces.extend(((k, j, j - 32), (k, j - 32, k - 32)))
        yield name, np.array(vertices, dtype="f"), np.array(faces, dtype="i")


class Scene:
    def __init__(self, frame, primary):
        self.instances = defaultdict(list)
        self.contacts = []
        self.pose(frame.finish(), primary)
        self.instances = {
            k: np.asarray(items, dtype="f") for k, items in self.instances.items()
        }

    def add(
        self, mesh, pos, basis, material="skin", region=0, curve=0, waist=1, twist=0
    ):
        rgb = COLORS[material] if isinstance(material, str) else material
        spec = (
            {"metal": 1, "blue": 0.51, "rubber": 0.04, "skin": 0.12}.get(material, 0.2)
            if isinstance(material, str)
            else 0.18
        )
        self.instances[mesh].append(
            (
                *pos,
                *basis[0],
                *basis[1],
                *basis[2],
                *rgb,
                region,
                curve,
                waist,
                spec,
                twist,
            )
        )

    def pose(self, f, primary):
        u, d, x, h = f.up, f.front, f.x, f.hip
        self.add(
            "torso",
            h - u * 94,
            (x, d, u),
            "skin",
            BODY.get(primary, 0),
            getattr(f, "curve", 0),
            getattr(f, "waist", 1),
            getattr(f, "twist", 0),
        )
        self.add(
            "head",
            h + u * 61 - f.neck[2] * 155,
            f.neck,
            "skin",
            9 if primary == "neck" else 0,
        )
        pelvis = getattr(f, "pelvis", (x, d, u))
        self.add("hips", h, pelvis, "night", 18 if primary == "glutes" else 0)
        self.add("belt", h, pelvis, "pad")

        def shadow(pt, width, strength):
            z = max(0.0, pt[2])
            if z < 58:
                self.contacts.append(
                    (pt[0], pt[1], 0.0, width + z * 0.44, strength * 16 / (16 + z))
                )

        shadow(h, 34, 0.5)
        shadow(h + u * 47, 35, 0.54)
        for s in (-1, 1):
            a, c, b = f.arms[s]
            hum, dist = unit(c - a), unit(b - c)
            # Biceps face the inside of a flexed elbow. Fade to neutral in extension.
            bend = dist - hum * (hum @ dist)
            ref = d if abs(hum @ d) < 0.92 else u
            bend = perpendicular(
                hum, bend + ref * max(0.0, 0.16 - float(bend @ bend) * 2)
            )
            arm = s * cross(hum, bend), bend, (c - a) / 31.7
            self.add("upper", a, arm, "skin", 10 if primary == "triceps" else 0)
            self.add("deltoid", a, arm, "skin", SHOULDER.get(primary, 0))
            self.add("biceps", a, arm, "active" if primary == "biceps" else "skin")
            palm, axis, opened = f.hands[s]
            if palm is None:
                palm = -x * s if abs(dist @ x) < 0.84 else -u
            if axis is None:
                normal = perpendicular(dist, palm)
                axis = cross(normal, dist)
            else:
                axis = unit(axis)
                normal = unit(cross(dist, axis), perpendicular(dist, palm))
                if normal @ palm < 0:
                    normal = -normal
                    axis = -axis
            hand_z = perpendicular(axis, getattr(f, "hand_directions", {}).get(s, dist))
            normal = unit(cross(hand_z, axis), normal)
            if opened:
                normal = unit(palm)
                hand_z = perpendicular(
                    normal, getattr(f, "fingers", {}).get(s, dist + d * 0.52)
                )
                axis = cross(normal, hand_z)
            grip = (axis * s, normal, hand_z)
            wrist = b - hand_z * 6.2
            wrist_axis = unit(wrist - c)
            fore_y = perpendicular(wrist_axis, normal)
            self.add(
                "forearm",
                c,
                (cross(wrist_axis, fore_y) * s, fore_y, (wrist - c) / 29.0),
                "skin",
                14 if primary == "forearms" else 0,
            )
            self.add("open" if opened else "grip", b, grip)
            shadow(c, 14, 0.32)
            shadow(b, 12, 0.48)
            hip, knee, ankle = f.legs[s]
            shoe = f.feet[s]
            thigh, shin = unit(knee - hip), unit(ankle - knee)
            front = perpendicular(thigh, -shin + 0.19 * shoe[1] + 0.1 * d)
            basis = cross(thigh, front) * s, front, (knee - hip) / 44.0
            self.add(
                "thigh",
                hip,
                basis,
                "skin",
                {"quadriceps": 15, "hamstrings": 16, "adductors": 19}.get(primary, 0),
            )
            self.add(
                "shorts",
                hip,
                basis,
                "night",
                {
                    "quadriceps": 15,
                    "hamstrings": 16,
                    "adductors": 19,
                    "abductors": 20,
                    "glutes": 22,
                }.get(primary, 0),
            )
            front = perpendicular(shin, shoe[1] + front * 0.5)
            self.add(
                "shin",
                knee,
                (cross(shin, front) * s, front, (ankle - knee) / 42.1),
                "skin",
                17 if primary == "calves" else 0,
            )
            floor = ankle - shoe[2] * 8
            self.add("shoe", floor, shoe, "night")
            self.add("sole", floor, shoe, "ice")
            shadow(knee, 17, 0.42)
            shadow(floor + shoe[1] * 6, 18, 0.64)
            shadow(floor + shoe[1] * 6, 28, 0.32)
        for name, c, basis, size, col in f.objects:
            self.add(
                name,
                c,
                tuple(ax * max(0.001, abs(k)) for ax, k in zip(basis, size)),
                col,
            )
            if c[2] < 30 and max(size) > 6:
                shadow(c, min(45, max(size) * 0.7), 0.26)
        for other in f.others:
            self.pose(other, "")
