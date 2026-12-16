"""Fit Blender Studio's realistic male mesh to the Cime skeleton (centimetres)."""

from pathlib import Path

import numpy as np
from fast_simplification import simplify
from rig import Y, cross, perpendicular, unit
from scipy.interpolate import PchipInterpolator

HERE = Path(__file__).parent


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gauss(x, r):
    return np.exp(-((x / r) ** 2))


def patch(z, lo, hi, w=1.6):
    return ramp(z, lo - w, lo + w) * ramp(z, hi + w, hi - w)


def frame(p, origin, end, forward, length):
    z = unit(end - origin)
    y = perpendicular(z, forward)
    x = cross(z, y)
    basis = np.array([x, y, z])
    q = (p - origin) @ basis.T
    q[:, 2] *= length / np.linalg.norm(end - origin)
    return q, basis


def fit(p, faces):
    # Crop at the waistband, inside each shorts leg, shoe collar and hand.
    # This file contains no pelvis geometry. The shorts are a separate mesh.
    x, y, z = p.T
    r = np.abs(x)
    keep = (
        ((z > 90.5) & (r < 26))
        | ((r >= 20) & (z > 84.9 + 0.38 * (y - 7)))
        | ((z < 75.2) & (z > 6.05) & (r < 26))
    )
    faces = faces[keep[faces].all(axis=1)]
    idx, tri = np.unique(faces.ravel(), return_inverse=True)
    p, faces = simplify(
        p[idx], tri.reshape(-1, 3).astype("i"), target_count=45800, agg=5
    )
    x, y, z = p.T
    r = np.abs(x)
    s = np.where(x < 0, -1.0, 1.0)
    arm = (r > 18.55 - 0.42 * (z - 117.5)) & (z < 135) & (r > 16)
    leg = z < 79.0
    # Restrict the arm/torso boundary to the anatomical axillary crease.
    arm &= ~leg
    side = np.stack([r, y, z], axis=1)
    shoulder = np.array([18.55, -0.4, 131.35])
    elbow = np.array([30.75, -1.0, 104.2])
    wrist = np.array([38.2, 8.05, 84.2])
    hip = np.array([9.1, 1.3, 86.2])
    knee = np.array([13.15, -1.7, 46.6])
    ankle = np.array([17.82, -5.15, 7.75])
    upper, ua = frame(side, shoulder, elbow, Y, 31.7)
    lower, fa = frame(side, elbow, wrist, Y, 28.5)
    thigh, ta = frame(side, hip, knee, Y, 44.0)
    shin, sa = frame(side, knee, ankle, Y, 42.1)
    # Fit the Cime athlete to the reference's ratio of waist to shoulder
    # breadth. Keep the fine bone landmarks and natural asymmetry of the base mesh.
    tx = x * (1 + 0.032 * gauss(z - 124, 10) - 0.059 * ramp(z, 144, 153))
    tz = PchipInterpolator(
        [87, 94, 105, 117.5, 131.35, 139, 145, 168.5],
        [94, 102.7, 115.5, 131.1, 147.2, 154, 159.5, 182.6],
    )(z)
    ty = y - np.interp(
        z, [87, 102, 120, 132, 142, 152], [1.9, 3.35, 2.1, 1.0, 1.15, 3.1]
    )
    ty *= 1.0 - 0.065 * ramp(z, 143, 153)
    # Blend each end of the chest into the anterior axillary fold.
    tz += 1.38 * gauss(z - 118.2, 8) * ramp(y, 1.0, 10.0) * ramp(r, 20.0, 12.0)
    # Soft volume under the pectoral fold and across the rectus. The clavicles,
    # spine, scapulae and ribs are the original continuous surface.
    tx *= 1.0 - 0.015 * gauss(z - 105, 9.5)
    chest = patch(z, 117.8 + 0.028 * (r - 6) ** 2, 131.3 + 0.16 * r, 2.6) * patch(
        r, 0.9, 17, 2.0
    )
    line = gauss(r - 4.1, 3.8) * patch(z, 93, 119, 3)
    belly = line * (
        1.00
        - 0.58 * gauss(z - 105 + 0.12 * r, 1.05)
        - 0.56 * gauss(z - 111.4 + 0.12 * r, 0.96)
        - 0.41 * gauss(z - 99, 0.98)
    )
    ty += ramp(y, 5, 11) * (
        1.02 * chest + belly - 0.31 * gauss(r, 0.85) * patch(z, 105, 129)
    )
    ty -= ramp(y, -3, -9) * (
        0.78 * gauss(r - 10 - 0.27 * (z - 113), 5.5) * gauss(z - 118, 13)
        + 0.52 * gauss(r - 4, 2.55) * gauss(z - 118, 17)
    )
    ty += (
        0.38 * gauss(r - 10 - 0.28 * (z - 108), 2.3) * gauss(z - 108, 9) * ramp(y, 3, 7)
    )
    ty += 0.46 * gauss(z - 131.6 - 0.19 * r, 1.17) * patch(r, 2, 16) * ramp(y, 3, 8)
    ty += 0.38 * gauss(r - 4.1, 3.8) * gauss(z - 110.0, 11) * ramp(y, 6, 11)
    ty += (
        0.54
        * gauss(r - 12 - 0.24 * (z - 110.0), 2.9)
        * gauss(z - 110.0, 9)
        * ramp(y, 4, 8)
    )
    ty -= (
        0.39
        * gauss(z - 117.3 - 0.028 * (r - 6) ** 2, 1.22)
        * patch(r, 0.7, 16)
        * ramp(y, 7, 10)
    )
    ty -= 0.66 * gauss(r - 3.1, 2.1) * gauss(z - 114, 12.5) * ramp(y, -2, -7)
    ty -= (
        0.59
        * gauss(r - 9 - 0.28 * (z - 115), 3.7)
        * gauss(z - 116, 11)
        * ramp(y, -2, -7)
    )
    trunk = np.stack([tx, ty, tz], axis=1)
    # Additional breadth is concentrated in the muscle belly, away from elbows.
    upper[:, 0] += 0.47 * gauss(upper[:, 2] - 1.6, 7.0) * ramp(upper[:, 0], 1.0, 5.0)
    upper[:, :2] *= (1.07 + 0.088 * gauss(upper[:, 2] - 17, 8))[:, None]
    lower[:, :2] *= (1.04 + 0.04 * gauss(lower[:, 2] - 9, 8))[:, None]
    thigh[:, :2] *= (1.0 + 0.037 * gauss(thigh[:, 2] - 23, 9))[:, None]
    shin[:, :2] *= (1.0 + 0.042 * gauss(shin[:, 2] - 15, 8))[:, None]
    # Tuck the skin into the cuffs; wrists end underneath the hand mesh.
    lower[:, 2] += 2.65 * ramp(lower[:, 2], 21.0, 26.0)
    lower[:, :2] *= (1.0 - 0.45 * ramp(lower[:, 2], 27, 32))[:, None]
    thigh[:, :2] *= (0.865 + 0.135 * ramp(thigh[:, 2], 12.0, 19.0))[:, None]
    # Two local transforms per vertex. A broad clavicle/shoulder transition
    # narrows towards the armpit. Never cut the upper arm from the rib cage.
    u, v, t = upper.T
    c = lower[:, 2]
    # The divide is narrow at the axilla and widens across the
    # clavicle. Along the acromion the skin follows the scapula.
    axilla = 18.5 + 0.048 * (z - 122.0)
    span = 1.2 + 5.3 * ramp(z, 116.8, 130.0)
    hum = ramp(r, axilla - span, axilla + span) * ramp(z, 143.0, 128.0)
    hum = np.where(z < 116, arm, hum)
    side_id = (s > 0).astype(int)
    head = (z > 138) & (r < 15)
    neck = ramp(z - 0.09 * r, 139, 147)
    blend = np.where(head, neck, hum)
    one = np.zeros(len(p), int)
    two = np.where(head, 1, 2 + side_id)
    p1 = trunk.copy()
    p2 = np.where(head[:, None], trunk, upper)
    fore = arm & (t > 24)
    p1[fore] = upper[fore]
    p2[fore] = lower[fore]
    blend[fore] = ramp(0.5 * (t[fore] - 31.7 + c[fore]), -4.7, 4.7)
    one[fore] = 2 + side_id[fore]
    two[fore] = 4 + side_id[fore]
    p1[leg] = thigh[leg]
    p2[leg] = shin[leg]
    one[leg] = 6 + side_id[leg]
    two[leg] = 8 + side_id[leg]
    blend[leg] = ramp(0.5 * (thigh[leg, 2] - 44 + shin[leg, 2]), -5.8, 5.8)
    # Smooth surface gradients on the fitted mesh in anatomical rest pose.
    rest = p.copy()
    rest[:, 1] += (
        (
            ty
            - y
            + np.interp(
                z, [87, 102, 120, 132, 142, 152], [1.9, 3.35, 2.1, 1.0, 1.15, 3.1]
            )
        )
        * ramp(z, 92.0, 103.0)
        * ramp(z, 144, 135)
    )
    normals = np.zeros_like(rest)
    a0, b0, c0 = rest[faces].transpose(1, 0, 2)
    face_n = np.cross(b0 - a0, c0 - a0)
    for k in range(3):
        np.add.at(normals, faces[:, k], face_n)
    normals /= np.maximum(1e-8, np.linalg.norm(normals, axis=1, keepdims=True))
    outside = (y > 11) & (z > 120) & (z < 128) & (r < 14)
    if normals[outside, 1].mean() < 0:
        normals *= -1
    # Low-pass triangle noise but preserve facial detail.
    links = faces[:, [1, 2, 0]].ravel()
    centers = faces.ravel()
    count = np.bincount(centers, minlength=len(p))
    # Diffuse attachment weights along the actual surface near the armpit.
    # This leaves a crease between the lat and medial arm, even under load.
    influence = (
        patch(z, 117.0, 137.0, 2.0)
        * patch(r, 12.0, 23.0, 2.0)
        * (two >= 2)
        * (two <= 3)
    )
    for _ in range(13):
        adjacent = np.bincount(
            centers, weights=blend[links], minlength=len(p)
        ) / np.maximum(count, 1)
        blend += 0.78 * influence * (adjacent - blend)
    weighted = np.column_stack(
        [
            np.bincount(centers, weights=normals[links, k], minlength=len(p))
            for k in range(3)
        ]
    )
    smooth = weighted / np.maximum(count, 1)[:, None]
    normals += smooth * ramp(z, 159, 148)[:, None]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-8)
    n1 = normals.copy()
    n2 = normals.copy()
    mirrored = normals.copy()
    mirrored[:, 0] *= s
    for j, basis in enumerate([ua, fa, ta, sa]):
        for n, bone in ((n1, one), (n2, two)):
            mask = bone // 2 == j + 1
            n[mask] = mirrored[mask] @ basis.T
    # Join the triceps, elbow and forearm along the same surface.
    bindings = np.column_stack([one, two, blend, s])
    masks = np.zeros((len(p), 24))
    chest_face = ramp(y, 5, 10) * ramp(r, 0.1, 1.36) * (1 - hum)
    back = ramp(y, -0.8, -7.0) * (1 - hum)
    masks[:, 1] = chest * chest_face
    masks[:, 2] = masks[:, 1] * ramp(z - 0.27 * r, 122, 126)
    masks[:, 3] = patch(z, 93, 118) * patch(r, 0.4, 7.5) * chest_face
    masks[:, 4] = (
        patch(z - 0.58 * (r - 10), 94, 114) * patch(r, 7, 17) * patch(y, 0, 13)
    )
    masks[:, 5] = (
        back
        * patch(z, 97 + 0.40 * r, 117 + 0.55 * r)
        * patch(r, 4 + 0.37 * (z - 101), 21)
    )
    masks[:, 6] = back * patch(z, 106 + 0.18 * r, 136 - 0.26 * r) * ramp(r, 0, 1)
    masks[:, 7] = (
        back * patch(z, 111, 144) * patch(r, 0.1, 16.0 - abs(130.0 - z) * 0.74)
    )
    masks[:, 8] = back * patch(r, 0.4, 8.0) * patch(z, 91, 117)
    masks[:, 9] = patch(z, 137, 148) * patch(r, 1, 7)
    cap = patch(t, -7.0, 12.5 + 0.56 * u) * ramp(r, 13.0, 18.5) * patch(z, 114, 139)
    masks[:, 10] = patch(t, 7, 27) * ramp(v, 0, -3.0) * hum
    masks[:, 11] = cap * ramp(v, 0.8, 4.7)
    masks[:, 12] = cap * ramp(v, -1.0, -4.6)
    masks[:, 13] = cap * ramp(u, 0.5, 3.32) * patch(v, -4.8, 4.8)
    masks[:, 14] = patch(c, 1.0, 22.0) * arm * (t > 24)
    masks[:, 23] = patch(t, 7.0, 27.0) * ramp(v, 1.0, 4.5) * hum
    q, l, h = thigh.T
    masks[:, 15] = leg * patch(h, 8.0, 39.5 - 0.3 * abs(q)) * ramp(l, -0.8, 4)
    masks[:, 16] = leg * patch(h, 6.0, 40.0) * ramp(l, -0.1, -3.3)
    masks[:, 17] = leg * patch(shin[:, 2], 1.0, 25.0) * ramp(shin[:, 1], -0.45, -3.8)
    masks[:, 19] = leg * patch(h, 6.0, 34) * ramp(q, -3.0, -6.0)
    masks[:, 20] = leg * patch(h, 0, 22.0) * ramp(q, 3.0, 7.0)
    masks[leg, 1:15] = 0
    masks[leg, 23] = 0
    masks[(r > 21.0) & (z < 116), 1:10] = 0
    return {
        "vertices": np.column_stack((p1, p2, n1, n2, bindings, masks)).astype("f"),
        "faces": faces.astype("i"),
    }


if __name__ == "__main__":
    from blender_source import load_source

    np.savez_compressed(HERE / "athlete.npz", **fit(*load_source()))
