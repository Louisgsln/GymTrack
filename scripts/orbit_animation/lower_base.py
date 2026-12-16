"""Shared kinematics and load geometry for lower-body movements, in centimetres."""

import itertools
from math import cos, sin

from rig import X, Y, Z, mix, rad, unit, v

SIDES = (-1, 1)


def lean(degrees):
    return cos(rad(degrees)) * Z + sin(rad(degrees)) * Y


def ease(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def at(p, *points):
    """Eased interpolation of scalars or vectors through (time, value) pairs."""
    for (a, x), (b, y) in itertools.pairwise(points):
        if p <= b:
            return mix(x, y, ease((p - a) / (b - a)))
    return points[-1][1]


def bench(f, y, h, width=88, length=34, x=0):
    f.box(v(x, y, h - 4), (width, length, 8), "pad")
    f.box(v(x, y, h - 10), (width - 4, length - 4, 4), "metal")
    for s in SIDES:
        off = (
            v(x + s * width * 0.36, y, 0)
            if width >= length
            else v(x, y + s * length * 0.36, 0)
        )
        f.rod(off + 2 * Z, off + (h - 10) * Z, 3)
        f.box(off + 2 * Z, (min(32, width + 4), min(32, length + 4), 4), "rubber")


def platform(f, y, h, width=66, length=53, x=0):
    f.box(v(x, y, h * 0.5), (width, length, h), "wood")
    f.box(v(x, y, h - 1), (width + 1, length + 1, 2), "rubber")
    for s in SIDES:
        f.box(v(x + s * width * 0.5, y, h * 0.68), (1, 14, 4), "night")


def pillar(f, x, y, h=142):
    f.box(v(x, y, h / 2), (6, 6, h), "night")
    f.box(v(x, y, 2), (14, 38, 4), "metal")
    f.box(v(x, y, h), (7, 7, 3), "blue")


def smith(f, bar, high=174):
    for s in SIDES:
        a = v(62 * s, bar[1], 0)
        f.box(a + 2 * Z, (12, 62, 4), "night")
        f.rod(a, a + high * Z, 1.9)
        f.box(a + (high - 3) * Z, (8, 9, 6), "night")
        f.disc(a + bar[2] * Z, Z, 4, 12, "blue")
    f.box(v(0, bar[1], high), (132, 6, 5), "night")


def chain(f, a, end):
    """Suspended weight chain with alternating links and slack at the anchor."""
    n = max(1, round(abs(a[2] - end[2]) / 7))
    f.rod(a, end, 1.1, "metal")
    for k in range(n):
        pos = mix(a, end, (k + 0.5) / n)
        f.disc(pos, X if k % 2 else Y, 2.45, 1.65, "night")


def load(f, bar, i, r=19):
    f.barbell(bar, r=r)
    if i in (96, 104, 115, 293, 533, 766, 767, 768, 770, 771, 772, 774):
        smith(f, bar)
    for s in SIDES:
        pin = bar + s * 68 * X
        if i in (331, 794, 848, 251, 652):
            base = v(68 * s, 10 if i in (331, 848, 652) else 0, 2)
            f.box(base, (11, 47, 4), "night")
            for d in SIDES:
                f.rod(base + 15 * d * Y, pin, 1.1, "band")
        if i in (332, 795, 849, 252):
            end = pin - pin[2] * Z + 3 * Z
            chain(f, pin, end)
            for k in range(5):
                f.disc(end + (k - 2) * 4 * Y, Z, 3, 3, "metal")
        if i in (658, 659, 660, 661):
            anchor = v(68 * s, 7, 187)
            pillar(f, 68 * s, -24, 187)
            f.rod(anchor - 31 * Y, anchor + 10 * Y, 2.4)
            for d in SIDES:
                f.rod(anchor + 6 * d * Y, pin, 1.1, "band")


def back_bar(f, i=0):
    bar = f.hip + 55 * f.up - 13.1 * f.front
    for s in SIDES:
        f.arm(
            s,
            bar + 44 * s * X,
            f.shoulder(s) - 40 * f.up - 18 * f.front + 27 * s * X,
            axis=X,
        )
    load(f, bar, i)
    return bar


def hanging(f, kind="db", offset=7):
    for s in SIDES:
        hand = f.shoulder(s) - 65 * Z + offset * s * X
        f.arm(s, hand, hand - 25 * Y, axis=Y)
        if kind == "db":
            f.dumbbell(hand, Y)
        elif kind == "kb":
            f.kettlebell(hand, Y)


def clasp(f):
    for s in SIDES:
        f.arm(
            s,
            f.hip + 50 * f.up + 32 * f.front + 4 * s * X,
            f.hip + 14 * f.up + 12 * f.front + 22 * s * X,
        )


def standing_leg(f, s, width, turn=0.18, h=0, y=0):
    a = v(width * s, y, h + 8)
    f.leg(s, a, a + 66 * Y + turn * s * 66 * X, foot=unit(Y + s * turn * X))


def press_feet(f, width, turn=0.18, h=0, y=0):
    for s in SIDES:
        standing_leg(f, s, width, turn, h, y)


def rickshaw(f, center):
    for s in SIDES:
        a = center + s * 33 * X
        f.arm(s, a, a - 40 * Y, axis=Y)
        f.rod(a - 32 * Y, a + 32 * Y, 1.8)
        f.box(a + s * 10 * X - 18 * Z, (6, 87, 7), "night")
        for d in SIDES:
            b = a + 32 * d * Y
            f.rod(b, b + s * 10 * X - 18 * Z, 2.3)
            f.box(b + 10 * s * X - 25 * Z, (9, 10, 14), "rubber")
        f.rod(a + 10 * s * X - 18 * Z, a + 39 * s * X - 18 * Z, 2.6)
        for k in range(3):
            f.disc(
                a + s * (17 + 6 * k) * X - 18 * Z,
                X,
                18,
                5,
                "blue" if k == 2 else "night",
            )
    f.box(center + 40 * Y - 18 * Z, (90, 7, 7), "night")
