"""Plate-loaded hip machines. All distances in centimetres."""

from math import cos, sin, sqrt

from lower_base import SIDES, at, lean
from rig import Frame, X, Y, Z, cross, rad, solve, unit, v

IDS = {913, 914, 915}


def _beam(f, start, end, size=6, color="night"):
    delta = end - start
    f.box((start + end) / 2, (size, size, sqrt(delta @ delta)), color, delta)


def _base(f, rear, front, span):
    """Twin skids with lateral outriggers and floor shoes."""
    for y in (rear, front):
        f.box(v(0, y, 4), (span * 2 + 5, 8, 6), "night")
        for s in SIDES:
            shoe = v(s * span, y, 2)
            f.box(shoe, (11, 17, 4), "rubber")
            for d in SIDES:
                f.disc(shoe + 2 * Z + d * 6 * Y, Z, 0.9, 0.7, "metal")
    for s in SIDES:
        f.box(v(s * (span - 6), (front + rear) / 2, 4), (6, front - rear, 5), "cable")


def _hub(f, center, axis, r=5):
    f.disc(center, axis, r, 8, "night")
    f.disc(center, axis, r * 0.76, 8.6, "metal")
    f.disc(center, axis, r * 0.53, 9.2, "blue")
    f.disc(center, axis, r * 0.23, 9.8, "rubber")


def _load(f, root, axis, r):
    """A pair of discs on a chromed loading horn, clear of the lever."""
    f.rod(root, root + 26 * axis, 2.45)
    f.disc(root + 6 * axis, axis, 4.4, 3.4, "rubber")
    f.plate(root + 10 * axis, axis, r, 5, "night")
    f.plate(root + 15 * axis, axis, r, 5, "pad")
    f.disc(root + 18 * axis, axis, 4.5, 1.8, "blue")
    f.disc(root + 26 * axis, axis, 1.9, 0.5, "rubber")


def _step(f, surface, width, length, normal=Z, toe=Y):
    """Rigid footplate with the crests of the tread at the sole plane."""
    f.box(surface - 2.9 * normal, (width, length, 3), "night", normal, toe)
    f.box(surface - normal, (width - 1, length - 1, 1.1), "rubber", normal, toe)
    for k in range(-4, 5):
        f.box(
            surface + k * (length - 5) / 8 * toe - 0.25 * normal,
            (width - 3, 1.4, 0.5),
            "cable",
            normal,
            toe,
        )


def _handles(f, anchor, hand):
    f.rod(anchor - 23 * X, anchor + 23 * X, 2.5, "night")
    for s in SIDES:
        center = hand + 23 * s * X
        bottom = center - 13 * Z
        f.rod(anchor + 23 * s * X, bottom, 2)
        f.rod(bottom, center + 14 * Z, 1.6, "rubber")
        f.disc(center + 14 * Z, Z, 1.8, 1.3, "blue")
        f.arm(s, center, f.shoulder(s) + 10 * s * X - 35 * Y - 40 * Z, axis=Z)


def _thrust(t):
    # The upper back rolls with the pad about its own transverse shaft.
    rocker = v(0, -44, 46)
    up = lean(-90 + 34 * (1 - t))
    front = cross(up, X)
    hip = rocker - 44 * up + 17 * front
    f = Frame(hip, up, front, yaw=66, elevation=14, duration=3.5)
    f.head(lean(-59 + 18 * (1 - t)), Z)
    _base(f, -70, 67, 39)
    f.disc(rocker, X, 2.6, 48, "metal")
    f.box(rocker + 1.3 * front, (42, 3, 32), "night", up, front)
    f.box(rocker + 3.1 * front, (44, 5, 30), "pad", up, front)
    for s in SIDES:
        f.disc(rocker + 3.1 * front + 15 * s * up, X, 2.5, 44, "pad")

    floor = v(0, 50, 13)
    normal, toe = lean(-8), lean(82)
    _step(f, floor, 61, 43, normal, toe)
    f.box(floor - 15 * toe - 6.4 * normal, (70, 5, 5), "cable", normal, toe)
    # A separate rigid loading arm carries the pelvic roller. Solve its arc
    # from the height of the hip crease, keeping the roller free to turn.
    pivot = v(0, -56, 55)
    dz = hip[2] + 18 + 5.5 * (1 - t) ** 3 - pivot[2]
    roller = pivot + v(0, sqrt(61**2 - dz**2), dz)
    arm = unit(roller - pivot)
    horn = pivot + 28 * arm - 27 * cross(X, arm)
    f.disc(roller, X, 1.65, 85, "metal")
    f.disc(roller, X, 6.4, 41, "pad")
    for s in SIDES:
        outer = s * X
        _beam(f, v(19 * s, -69, 6), rocker + 19 * outer, 7)
        _hub(f, rocker + 20 * outer, X, 4.2)
        _beam(f, v(25 * s, 67, 5), floor + 25 * outer + 14 * toe - 4 * normal, 6)
        ankle = floor + 15 * outer - 6 * toe + 8 * normal
        f.leg(
            s, ankle, ankle + 68 * Z + 5 * outer, foot=toe + 0.12 * outer, sole=normal
        )

        upright = pivot + 32 * outer
        _beam(f, v(32 * s, -65, 6), upright, 7)
        offset = 39 * outer
        f.rod(upright, pivot + offset, 3)
        _beam(f, pivot + offset, horn + offset, 6)
        _beam(f, horn + offset, roller + offset, 6, "cable")
        _hub(f, pivot + offset, X)
        _hub(f, roller + offset, X, 4)
        _load(f, horn + offset, outer, 17)
        grip = roller + 28 * outer
        f.disc(grip, X, 1.8, 12, "rubber")
        f.arm(s, grip, f.shoulder(s) - 25 * front + 34 * outer, palm=-front, axis=X)
    return f


def _abduction(t):
    f = Frame((0, 0, 110), lean(26), yaw=164, elevation=11, duration=3.0)
    f.head(lean(18), Y)
    _base(f, -7, 76, 40)
    anchor = v(0, 65, 118)
    _beam(f, v(0, 76, 6), anchor, 9)
    f.box(v(0, 58, 110), (33, 18, 11), "night")
    _handles(f, anchor, v(0, 62, 130))

    # Two pendulums rotate in the frontal plane around the hip axes. The
    # knee bend is constant, so neither the outer thigh nor the foot slides.
    angle = rad(4 + 25 * t)
    for s in SIDES:
        down = sin(angle) * s * X - cos(angle) * Z
        outside = cos(angle) * s * X + sin(angle) * Z
        socket = f.socket(s)
        knee = socket + 44 * (sin(rad(22)) * Y + cos(rad(22)) * down)
        ankle = knee + 42.1 * (cos(rad(12)) * down - sin(rad(12)) * Y)
        f.leg(s, ankle, knee=knee, foot=Y, sole=-down)
        surface = ankle + 8 * down + 6 * Y
        _step(f, surface, 19, 38, -down)

        pivot = socket + 45 * Y
        heel = surface + 6 * down
        tip = heel + (45 - heel[1]) * Y
        _beam(f, pivot, tip, 6, "cable")
        _beam(f, heel - 12 * Y, tip, 5)
        _hub(f, pivot, Y, 6)
        # Cushion at the distal thigh, carried by the same link as the step.
        pad = knee - 6 * down - 2 * Y + 13.5 * outside
        mount = pad + 5 * outside
        f.box(pad, (8, 22, 17), "pad", -down, Y)
        for end in SIDES:
            f.disc(pad + end * 8.5 * down, Y, 4, 22, "pad")
        f.box(mount, (3, 19, 20), "night", -down, Y)
        joint = pivot + ((pad - socket) @ down) * down
        _beam(f, mount, mount + (pivot[1] - mount[1]) * Y, 4)
        _beam(f, joint, joint + 18.5 * outside, 5)
        horn = joint + 24 * outside + 18 * down
        _beam(f, joint, horn, 5)
        _load(f, horn, Y, 16)
    return f


def _kick(t):
    f = Frame((0, 0, 109), lean(47), yaw=133, elevation=12, duration=3.25)
    f.head(lean(35), Y)
    _base(f, -34, 70, 44)
    # Fixed stance, braced trunk and two independent grips ahead of the chest.
    step = v(-12, 14, 17)
    f.box(step - 10 * Z, (16, 29, 11), "cable")
    f.box(v(0, 15, 4), (78, 8, 5), "night")
    _step(f, step, 22, 39)
    f.leg(-1, step - 6 * Y + 8 * Z, v(-14, 57, 57))
    pad = f.hip + 33 * f.up + 17 * f.front
    support = pad + 5 * f.front
    f.box(pad, (31, 7, 37), "pad", f.up, f.front)
    f.box(support, (27, 4, 33), "night", f.up, f.front)
    for s in SIDES:
        f.disc(pad + s * 18.5 * f.up, X, 3.5, 31, "pad")
    _beam(f, v(0, 69, 5), support, 9)
    anchor = v(0, 74, 112)
    _beam(f, support, anchor, 6, "cable")
    _handles(f, anchor, v(0, 84, 125))

    # The working pedal swings about a rear pivot. A second bearing beside
    # the ankle lets the sole follow the shin as the knee opens.
    angle = rad(55 * t)
    down = -cos(angle) * Z - sin(angle) * Y
    rear = -cos(angle) * Y + sin(angle) * Z
    # Keep the fixed upright outboard so the pedal axle sweeps past it.
    pivot = v(-38, -30, 109)
    joint = pivot + 8 * X
    lug = joint + 61 * down - 21 * rear
    ankle = lug + 40 * X
    knee = solve(f.socket(1), ankle, f.socket(1) + 58 * Y, 44, 42.1)
    normal = unit(knee - ankle)
    toe = cross(normal, X)
    f.leg(1, ankle, knee=knee, foot=toe, sole=normal)
    surface = ankle - 8 * normal + 6 * toe
    _step(f, surface, 20, 39, normal, toe)
    _beam(f, v(-38, -6, 5), pivot, 7)
    _beam(f, v(-38, 42, 5), v(-38, -22, 74), 6, "cable")
    horn = joint + 56 * down + 20 * rear
    _beam(f, joint, horn, 7)
    _beam(f, horn, lug, 6, "cable")
    f.rod(pivot, joint, 3)
    _hub(f, joint, X, 6)
    _load(f, horn, -X, 18)
    f.rod(lug, ankle - 9 * X, 2.5)
    _hub(f, ankle - 11 * X, X, 4)
    _beam(f, ankle - 10 * X, surface - 10 * X - 3 * normal, 4)
    return f


def make(i, p):
    # Slight pause under load before the slower return.
    t = at(p, (0, 0), (0.42, 1), (0.50, 1), (1, 0))
    f = {913: _thrust, 914: _abduction, 915: _kick}[i](t)
    f.poster = 0.46
    return f
