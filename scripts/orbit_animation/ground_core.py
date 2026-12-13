"""Shared kinematics and compact equipment for the floor, core and mobility clips."""

from math import cos, pi, sin, sqrt

import numpy as np
from rig import Frame, X, Y, Z, rad, unit, v

SIDES = (-1, 1)


def arc(d, start=Y, toward=Z):
    return cos(rad(d)) * start + sin(rad(d)) * toward


def upright(d):
    return arc(d, Z, Y)


def step(t, a=0, b=1):
    x = min(1.0, max(0.0, (t - a) / (b - a)))
    return x * x * (3 - 2 * x)


def alternate(p):
    return sin(2 * pi * p)


def side_wave(p, s):
    return max(0.0, alternate(p) * s) ** 2


def norm(a):
    return float(np.linalg.norm(a))


def reach(base, target, length=66.2):
    return base + unit(target - base) * min(norm(target - base), length)


def straight(f, s, direction, **kwargs):
    f.arm(s, f.shoulder(s) + 66.1 * unit(direction), **kwargs)


def back(f, s, a, bend=0, spread=0, root=None):
    """Leg in the sagittal plane, positive a lifts the thigh towards the sky."""
    hip = f.socket(s) if root is None else root
    forward = arc(spread, Y, X * s)
    knee = hip + 44 * arc(a, forward, Z)
    ankle = knee + 42 * arc(a - bend, forward, Z)
    toe = arc(a - bend + 68, forward, Z)
    return f.leg(
        s, ankle, knee=knee, hip=hip, foot=toe, sole=arc(a - bend - 22, forward, Z)
    )


def prone_leg(f, s, a=0, bend=0, root=None):
    hip = f.socket(s) if root is None else root
    knee = hip + 44 * arc(a, -Y, Z)
    ankle = knee + 42 * arc(a + bend, -Y, Z)
    return f.leg(
        s,
        ankle,
        knee=knee,
        hip=hip,
        foot=arc(a + bend - 22, -Y, Z),
        sole=arc(a + bend + 68, -Y, Z),
    )


def rest(f, s, level=0):
    h = f.hip + s * X * 25 + 9 * Y
    h[2] = level + 3
    f.arm(s, reach(f.shoulder(s), h), f.hip + s * X * 55 - 8 * Y, palm=-Z, open=True)


def behind(f, s, amount=0):
    c = f.hip + 65 * f.up
    f.arm(
        s,
        c + 10.5 * s * f.x - 3 * f.front,
        f.shoulder(s) + 65 * s * f.x + amount * f.front + 10 * f.up,
        palm=-s * f.x,
        open=True,
    )


def cross_arms(f):
    for s in SIDES:
        f.arm(
            s,
            f.hip + 45 * f.up - s * f.x * 11 + 14 * f.front,
            f.hip + 23 * f.front + 27 * s * f.x + 8 * f.up,
            open=True,
            palm=-f.front,
        )


def weight(f, c, normal=Z, radius=16, depth=4):
    f.disc(c, normal, radius, depth, "night")
    f.disc(c, normal, radius * 0.77, depth + 0.5, "pad")
    f.disc(c, normal, 3.8, depth + 1.1, "metal")
    f.disc(c, normal, 2.4, depth + 1.3, "night")


def hug(f, c=None, normal=None, wide=14):
    c = f.hip + 36 * f.up + 16 * f.front if c is None else c
    normal = f.front if normal is None else normal
    weight(f, c, normal, wide + 2)
    for s in SIDES:
        f.arm(s, c + wide * s * f.x, f.hip + s * f.x * 48 + 11 * f.front, axis=f.up)


def bench(f, c, w=37, length=99, angle=0, across=False):
    """c is the center of the upper contact surface."""
    d, _x = (X, Y) if across else (Y, X)
    u = arc(angle, Z, -d)
    t = arc(angle, d, Z)
    f.box(c - 4 * u, (w, length, 8), "pad", up=u, front=t)
    f.box(c - 9 * u, (w - 2, length - 3, 3), "night", up=u, front=t)
    for s in SIDES:
        pt = c + s * t * length * 0.34 - 10 * u
        base = pt.copy()
        base[2] = 2.5
        f.rod(base, pt, 3.3, "metal")
        f.box(base, (w + 8, 7, 5), "night", up=Z, front=d)


def chair(f):
    bench(f, v(0, 0, 42), 43, 42)
    f.box(v(0, -19, 63), (43, 6, 40), "pad")


def seated(f, s, y=46):
    return f.leg(s, v(s * 15, y, 8), f.hip + 70 * Y + 48 * Z)


def rack(f, y, z, width=64, bottom=0):
    bar = v(0, y, z)
    f.rod(bar - X * (width + 4), bar + X * (width + 4), 1.8)
    for s in SIDES:
        c = v(width * s, y, 0)
        f.rod(c + Z * bottom, c + Z * (z + 6), 2.5, "night")
        f.rod(c + Z * (z - 7), c + Z * (z + 3), 3.1, "blue")
        if not bottom:
            f.box(c + 2 * Z, (7, 46, 4))


def strap(f, h, top, axis=X):
    f.rod(top, h + 13 * Z, 1.45, "band")
    for s in SIDES:
        f.rod(h + 13 * Z, h + s * axis * 8, 0.85, "night")
    f.rod(h - axis * 9, h + axis * 9, 1.8, "rubber")


def pulley(f, point, right=X):
    base = point - point[2] * Z
    f.rod(base, point + Z * 12, 3.4, "night")
    f.box(base + Z * 2, (13, 24, 4), "metal")
    f.disc(point, right, 7.5, 5, "blue")
    f.disc(point, right, 5.7, 5.6, "night")
    f.disc(point, right, 2, 6, "metal")
    return point


def line(f, a, b, color="cable", r=0.7):
    f.rod(a, b, r, color)


def roller(f, c, axis=X, length=44, r=8):
    f.disc(c, axis, r, length, "blue")
    f.disc(c, axis, r * 0.82, length + 0.4, "pad")
    f.disc(c, axis, r * 0.51, length + 0.9, "night")
    for s in SIDES:
        f.disc(c + s * axis * length * 0.41, axis, r + 0.15, 2, "ice")


def partner(f, center, targets, facing=Y, tilt=20, kneel=True):
    """Assistant in a kneeling or staggered stance, bracing the contact points."""
    u = arc(tilt, Z, facing)
    g = Frame(hip=center, up=u, front=arc(tilt, facing, -Z))
    for s in SIDES:
        h = g.socket(s)
        if kneel:
            knee = h + facing * sqrt(max(0.0, 44**2 - (h[2] - 7) ** 2)) + (7 - h[2]) * Z
            g.leg(s, knee - 42 * facing, knee=knee, foot=-facing, sole=Z)
        else:
            ankle = h - (h[2] - 8) * Z - 12 * facing + g.x * s * 10
            g.leg(s, ankle, h + 60 * facing, foot=facing)
        t = targets[0 if s == -1 else 1]
        g.arm(
            s, reach(g.shoulder(s), t), center + 30 * s * g.x + 10 * facing, open=True
        )
    f.others.append(g)
    return g
