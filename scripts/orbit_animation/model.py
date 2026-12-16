"""Pose the segments, clothing and apparatus. All joints are in world space."""

from collections import defaultdict
from math import cos, pi, sin

import numpy as np
from rig import X, Y, Z, axes, cross, perpendicular, unit

# Cime studio materials. Keep the brightest cyan for primary muscle groups.
COLORS = {
    "skin": (0.888, 0.933, 0.946),
    "white": (0.91, 0.984, 1.0),
    "metal": (0.49, 0.61, 0.69),
    "night": (0.136, 0.235, 0.297),
    "blue": (0.025, 0.322, 0.49),
    "ice": (0.44, 0.91, 1.0),
    "rubber": (0.061, 0.104, 0.148),
    "pad": (0.176, 0.301, 0.37),
    "band": (0.03, 0.5, 0.79),
    "wood": (0.73, 0.54, 0.35),
    "cable": (0.43, 0.58, 0.66),
}
# Surface families used for the lighting pass. Regions are muscle masks,
# independent of the material of the underlying segment.
SURFACES = {
    "shorts": 2,
    "hips": 3,
    "belt": 4,
    "shoe": 5,
    "sole": 6,
    "cylinder": 7,
    "torso": 8,
    "upper": 9,
    "thigh": 10,
    "shin": 11,
    "deltoid": 12,
    "biceps": 13,
    "forearm": 14,
    "head": 15,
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
        self.primary = primary
        self.instances = defaultdict(list)
        self.contacts = []
        self.pose(frame.finish(), primary)
        self.instances = {
            k: np.asarray(items, dtype="f") for k, items in self.instances.items()
        }

    def add(
        self,
        mesh,
        pos,
        basis,
        material="skin",
        region=0,
        curve=0,
        waist=1,
        twist=0,
        tension=(0.0, 0.0, 0.0, 0.0),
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
                SURFACES.get(mesh, 1 if material == "skin" else 0),
                *tension,
            )
        )

    def pose(self, f, primary):
        u, d, x, h = f.up, f.front, f.x, f.hip
        # Drive each shoulder girdle from its own upper arm. Project in
        # anatomical space, so prone, upright and supine movements agree.
        reach = []
        for side in (-1, 1):
            joint, elbow, _ = f.arms[side]
            axis = unit(elbow - joint)
            lift = (1 + axis @ u) * 0.5
            across = (axis @ d) - 0.45 * side * (axis @ x)
            reach.extend((lift, across))
        self.add(
            "torso",
            h - u * 94,
            (x, d, u),
            "skin",
            BODY.get(primary, 0),
            getattr(f, "curve", 0),
            getattr(f, "waist", 1),
            getattr(f, "twist", 0),
            tension=reach,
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
            flex = min(1.0, max(0.0, (1.0 - float(hum @ dist)) / 1.7))
            self.add(
                "upper",
                a,
                arm,
                "skin",
                10 if primary == "triceps" else 0,
                tension=(flex, 0, 0, 0),
            )
            # Keep the cap anchored to the clavicle. Transport the anterior
            # direction with elevation instead of spinning it with the elbow.
            cap_front = perpendicular(
                hum, d + (hum @ d) * (u - hum) / max(0.5, 1.0 - hum @ u)
            )
            cap = (s * cross(hum, cap_front), cap_front, arm[2])
            self.add("deltoid", a, cap, "skin", SHOULDER.get(primary, 0))
            # The muscle belly shortens and thickens as the elbow bends.
            # Keep the insertion near the elbow and leave both bones unchanged.
            belly = (
                arm[0] * (1.0 + 0.045 * flex),
                arm[1] * (1.0 + 0.17 * flex),
                arm[2] * (1.0 - 0.10 * flex),
            )
            self.add(
                "biceps",
                a + 1.35 * flex * hum,
                belly,
                "skin",
                23 if primary == "biceps" else 0,
            )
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
            # The thumb is on the radial side, towards the torso when prone.
            grip = (-axis * s, normal, hand_z)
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
            bend_angle = (1.0 - float(thigh @ shin)) * 0.5
            self.add(
                "thigh",
                hip,
                basis,
                "skin",
                {"quadriceps": 15, "hamstrings": 16, "adductors": 19}.get(primary, 0),
                tension=(bend_angle, 0, 0, 0),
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
                tension=(float(shin @ shoe[1]), bend_angle, 0, 0),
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


def stabilize_shoulders(frames):
    """Choose one continuous cap orientation per arm, including the loop seam."""

    def unit_rows(x):
        return x / np.maximum(1e-8, np.linalg.norm(x, axis=1, keepdims=True))

    def angle_step(x):
        dot = np.sum(x * np.roll(x, 1, axis=0), axis=1)
        return np.arccos(np.clip(dot, -1.0, 1.0))

    torso = np.stack([f.instances["torso"][0, 3:12] for f in frames]).reshape(-1, 3, 3)
    x, d, u = torso.transpose(1, 0, 2)
    changes = []
    for index, side in enumerate((-1, 1)):
        caps = [f.instances["deltoid"][index] for f in frames]
        hum = unit_rows(np.stack([c[9:12] for c in caps]))
        swing = angle_step(hum)
        front = np.stack([c[6:9] for c in caps])
        score = float(np.max(angle_step(front) - swing))
        if score <= np.deg2rad(40):
            continue

        # A near-vertical reach can reverse the projected forward axis.
        # Transport it from a lateral reference chosen for the whole motion
        # rather than changing the reference halfway through the lift.
        best = front
        projection = np.sum(hum * d, axis=1, keepdims=True)
        for angle in (0.66, 0.90, 1.18, pi / 2, 1.85):
            via = side * x * sin(angle) - u * cos(angle)
            denom = 1.0 + np.sum(hum * via, axis=1, keepdims=True)
            if np.min(denom) < 0.05:
                continue
            candidate = unit_rows(d - projection * (via + hum) / denom)
            residual = float(np.max(angle_step(candidate) - swing))
            if residual < score:
                best, score = candidate, residual
        for c, across, normal in zip(caps, side * np.cross(hum, best), best):
            c[3:6] = across
            c[6:9] = normal
        changes.append(float(np.degrees(score)))
    return changes
