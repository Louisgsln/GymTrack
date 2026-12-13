"""Loaded locomotion, bodyweight transitions and kettlebell drills."""

import itertools
from math import cos, pi, sin, tau

from rig import Frame, X, Y, Z, axes, cross, mix, rad, unit, v, wave

MOVES = {}


def moves(*ids):
    def register(fn):
        for i in ids:
            assert i not in MOVES
            MOVES[i] = fn
        return fn

    return register


def make(i, p):
    return MOVES[i](i, p % 1)


def arc(a, b, degree):
    angle = rad(degree)
    return a * cos(angle) + b * sin(angle)


def along(t, *keys):
    for (a, start), (b, end) in itertools.pairwise(keys):
        if t <= b:
            r = max(0, (t - a) / (b - a))
            return mix(start, end, r * r * (3 - 2 * r))
    return keys[-1][1]


def sled(f, center):
    for s in (-1, 1):
        f.box(center + v(20 * s, 0, 3), (5, 65, 6), "rubber")
    f.box(center + Z * 6, (43, 50, 5), "pad")
    f.disc(center + Z * 24, Z, 2.6, 42, "metal")
    for n in range(3):
        f.plate(center + Z * (12 + n * 6), Z, 19, 6, "blue" if n == 2 else "night")


@moves(76, 89, 134, 392, 903, 320, 403)
def walk(i, p):
    t = tau * p
    rack = i == 134
    f = Frame(
        v(2 * cos(t), 0, 90 + 2.7 * sin(t) ** 2),
        arc(Z, Y, 16 if i == 403 else 2),
        Y,
        50,
        10,
        1.58,
    )
    if i == 403:
        sled(f, v(0, -117, 0))
    if i == 320:
        pivot = v(-138, 22, 0)
        f.disc(pivot + Z * 59, Z, 5, 118, "metal")
        f.disc(pivot + Z * 4, Z, 20, 8)
        f.rod(pivot + Z * 118, v(41, 22, 118), 3.7)
        for k in range(4):
            f.disc(v(-70, 22, 90 + 6 * k), Z, 20, 5.9, "blue" if k == 3 else "night")
        f.rod(v(-70, 22, 87), v(-70, 22, 119), 3)
    if i == 903:
        center = f.hip + v(0, -7, 61)
        f.disc(center, X, 4, 126, "metal")
    for s in (-1, 1):
        swing = max(0, s * sin(t))
        f.leg(
            s,
            v(s * 11, 25 * s * cos(t), 8 + 12 * swing**2),
            foot=arc(Y, -Z, 26 * swing),
            sole=arc(Z, Y, 26 * swing),
        )
        sh = f.shoulder(s)
        if i in (76, 89, 392) and not (i == 89 and s < 0):
            h = sh + v(s * 11, -2 * s * cos(t), -65)
            f.arm(s, h, axis=Y)
            if i == 392:
                f.dumbbell(h, Y)
            else:
                f.kettlebell(h, Y)
        elif i == 320:
            el = sh + unit(v(-s * 4, 17, -28)) * 31.7
            f.arm(s, el + unit(v(-s * 13, 16, 25)) * 34.7, elbow=el)
        elif i == 403:
            thrust = wave(p)
            h = sh + v(s * 9, 13 + 48 * thrust, -9)
            f.arm(s, h, sh + v(30 * s, -50, -31), axis=Z)
            f.disc(h, Z, 1.7, 14, "rubber")
            f.rod(h - 7 * Z, v(22 * s, -98, 7), 0.95, "cable")
        elif rack:
            h = sh + v(-s * 6, 17, 3)
            f.arm(s, h, sh + v(s * 10, 10, -55), axis=X)
            f.kettlebell(h, X, v(0.9 * s, -0.35, -1))
        elif i == 903:
            h = center + v(s * 55, 0, -12)
            f.arm(s, h, sh + v(37 * s, 15, -52), axis=Z)
            f.disc(h + Z * 6, Z, 3.8, 235, "metal")
            f.box(h - Z * 112, (13, 58, 8))
            for k in (-1, 1):
                f.plate(h + v(0, k * 22, -95), Y, 18, 8, "blue")
        else:
            f.arm(s, sh + v(7 * s, -22 * s * cos(t), -58))
    return f


@moves(91, 589, 490, 482, 485, 486, 784, 899, 881)
def swing(i, p):
    t = wave(p)
    a = tau * p
    if i in (482, 485):
        f = Frame(v(0, -17, 77), arc(Z, Y, 48), Y, 21, 21, 3.6)
        for s in (-1, 1):
            f.leg(s, v(38 * s, 0, 8), v(36 * s, 60, 55))
        center = v(
            32 * sin(a), 8 - 18 * sin(2 * a) if i == 482 else 8 - 18 * sin(a), 57
        )
        for s in (-1, 1):
            local = max(0, -s * sin(a))
            h = mix(center + X * s * 4, v(47 * s, 22, 61), min(1, local * 3.1))
            f.arm(s, h, f.shoulder(s) + v(43 * s, -24, -45), axis=X)
        f.kettlebell(center)
        return f
    if i == 899:
        f = Frame((0, 0, 14), -Y, Z, 53, 48, 4.2)
        for s in (-1, 1):
            turn = max(0, s * sin(a)) ** 2
            direction = arc(Z, -s * X, 83 * turn)
            foot = unit(Y * (1 - turn) + direction * turn)
            f.leg(s, f.socket(s) + 85 * foot - Z * 5, v(0, 37, 44), foot=Z, sole=-Y)
            f.arm(s, f.shoulder(s) + s * X * 65 - Z * 9, palm=Z, open=True)
        return f
    if i in (486, 784):
        side = cos(a)
        f = Frame(
            v(-side * 4, 0, 87), arc(Z, X, 9 * side), arc(Y, X, 37 * side), 22, 14, 3.2
        )
        for s in (-1, 1):
            f.leg(s, v(s * 36, 0, 8), v(s * 32, 42, 45))
        h = v(47 * side, 36, 86 + 80 * side**2)
        for s in (-1, 1):
            grip = h + f.x * s * (12 if i == 784 else 4)
            f.arm(s, grip, axis=f.x if i == 486 else f.front)
            if i == 784:
                f.dumbbell(grip, f.front)
        if i == 486:
            f.kettlebell(h, f.x, unit(h - f.hip))
        return f
    high = i == 490
    f = Frame(
        v(0, -27 * (1 - t), 74 + (17 if high else 20) * t),
        arc(Z, Y, 61 * (1 - t)),
        Y,
        59,
        12,
        2.0,
    )
    both = i != 589
    center = along(
        t,
        (0, v(0, -12, 46)),
        (0.42, v(0, 39, 69)),
        (1, v(0, 19, 142) if high else v(0, 65, 148)),
    )
    if not both:
        center += X * 16
    if i == 881:
        center = along(
            t,
            (0, v(0, -12, 46)),
            (0.43, v(0, 43, 84)),
            (0.72, v(0, 55, 147)),
            (1, v(0, 7, 210)),
        )
    for s in (-1, 1):
        f.leg(s, v(s * (32 if high else 20), 0, 8), v(s * 29, 49, 44))
        if both or s == 1:
            f.arm(
                s,
                center + X * (4 * s if both else 0),
                f.shoulder(s) + v(56 * s, -10, 28 if high else -8),
                axis=X,
            )
        else:
            f.arm(s, f.shoulder(s) + unit(v(-18, -31 + 74 * t, -47)) * 64)
    if i == 881:
        f.dumbbell(center, X)
    else:
        f.kettlebell(center, X, -Z if high else arc(-Z, Y, -30 + 112 * t))
    return f


@moves(158, 169, 350, 237)
def windmill(i, p):
    t = wave(p)
    bent = i == 237
    f = Frame(
        v(16 * t, -16 * t, 87 - 9 * t),
        unit(v(-1.3 * t, 0.72 * t, 1 - 0.48 * t)),
        unit(v(0.35 * t, 1, 0)),
        16,
        12,
        4,
    )
    for s in (-1, 1):
        f.leg(s, v(37 * s, 0, 8), v(36 * s, 48, 59), foot=unit(v(-0.45, 1, 0)))
    sh = f.shoulder(1)
    h = sh + Z * 66
    if bent:
        h = (
            mix(sh + v(-4, 14, 2), h, min(1, t * 1.35))
            if p < 0.5
            else h - (Z * 64 - Y * 14) * max(0, (p - 0.87) / 0.13)
        )
    f.arm(1, h, sh + v(30, 2, -44), axis=X)
    f.kettlebell(h, X, v(0, -0.55, -1))
    sh = f.shoulder(-1)
    if i == 169:
        f.arm(-1, f.hip - f.front * 13 + f.up * 22, sh + v(-39, -28, -23))
    else:
        grip = sh + unit(v(-0.08, 0.14, -1)) * 65
        f.arm(-1, grip, axis=Y, open=i != 350)
        if i == 350:
            f.kettlebell(grip, Y)
    f.head(unit(f.up + Z * 0.5), unit(f.front + Z * t))
    return f


@moves(141, 492)
def turkish(i, p):
    squat = i == 492
    t = wave(p)
    # Roll onto forearm, post on hand, bridge, sweep leg, half kneel, stand.
    body = along(
        t,
        (0, [0, 0, 14, 0]),
        (0.19, [-3, 0, 16, 30]),
        (0.33, [-3, 0, 20, 61]),
        (0.47, [-3, 1, 41, 62]),
        (0.63, [0, -6, 49, 71]),
        (0.77, [0, -8, 57, 90]),
        (1, [0, 0, 94, 90]),
    )
    angle = body[3]
    f = Frame(body[:3], arc(-Y, Z, angle), arc(Z, Y, angle), 49, 18, 8.2)
    f.leg(
        1,
        along(t, (0, [24, 49, 8]), (0.76, [24, 49, 8]), (1, [15, 0, 8])),
        v(23, 49, 58),
    )
    other = along(
        t,
        (0, [-17, 85, 8]),
        (0.38, [-17, 85, 8]),
        (0.51, [-38, 35, 12]),
        (0.67, [-25, 12 if squat else -76, 8]),
        (0.83, [-21, 9 if squat else -72, 8]),
        (1, [-15, 0, 8]),
    )
    f.leg(
        -1,
        other,
        v(-38, 49, 52) if t < 0.49 or squat or t > 0.87 else v(-24, -21, -19),
        foot=arc(Z, Y, angle),
        sole=arc(-Y, Z, angle),
    )
    h = f.shoulder(1) + Z * 66.3
    f.arm(1, h, axis=X)
    f.kettlebell(h, X, v(0.0, -0.5, -1))
    a = f.shoulder(-1)
    h = along(
        t,
        (0, [-73, -17, 6]),
        (0.32, [-55, -39, 3]),
        (0.57, [-55, -39, 3]),
        (0.8, a + v(-31, 11, -52)),
        (1, a + v(-12, 6, -65)),
    )
    if (h - a) @ (h - a) > 66**2:
        h = a + unit(h - a) * 66
    f.arm(-1, h, v(-51, -52, 8), palm=-Z if t < 0.68 else X, open=True)
    return f


@moves(129)
def burpee(i, p):
    # World-space toes and hands remain planted through the push-up.
    hip = along(
        p,
        (0, [0, 0, 94, 0]),
        (0.14, [0, -14, 38, 64]),
        (0.26, [0, -22, 58, 84]),
        (0.39, [0, -23, 27, 89]),
        (0.53, [0, -22, 58, 84]),
        (0.65, [0, -14, 38, 64]),
        (0.76, [0, 0, 94, 0]),
        (0.83, [0, 0, 119, 0]),
        (0.9, [0, 0, 94, 0]),
        (1, [0, 0, 94, 0]),
    )
    f = Frame(hip[:3], arc(Z, Y, hip[3]), Y, 63, 12, 3.25)
    for s in (-1, 1):
        an = along(
            p,
            (0, [0, 8]),
            (0.14, [0, 8]),
            (0.2, [-57, 25]),
            (0.26, [-97, 19]),
            (0.53, [-97, 19]),
            (0.59, [-57, 25]),
            (0.65, [0, 8]),
            (0.76, [0, 8]),
            (0.83, [0, 33]),
            (0.90, [0, 8]),
            (1, [0, 8]),
        )
        alpha = along(
            p, (0, 0), (0.14, 0), (0.26, 65), (0.53, 65), (0.65, 0), (0.83, 25), (1, 0)
        )
        f.leg(
            s,
            v(16 * s, *an),
            v(27 * s, 26, 10),
            foot=arc(Y, -Z, alpha),
            sole=arc(Z, Y, alpha),
        )
        sh = f.shoulder(s)
        raised = (
            sh + arc(-Z, Y, along(p, (0.63, 0), (0.81, 175), (0.88, 175), (1, 0))) * 65
        )
        h = along(
            p,
            (0, sh + v(6 * s, 5, -65)),
            (0.14, v(24 * s, 34, 2)),
            (0.65, v(24 * s, 34, 2)),
            (0.71, raised),
            (1, raised),
        )
        if (h - sh) @ (h - sh) > 66**2:
            h = sh + unit(h - sh) * 66
        f.arm(
            s,
            h,
            sh + v(s * 23, -44, -15),
            open=True,
            palm=-Z if 0.14 <= p <= 0.65 else -X * s,
        )
    return f


@moves(132)
def crawl(i, p):
    t = tau * p
    f = Frame((0, 0, 41), Y, arc(-Z, X, 25 * sin(t)), 61, 21, 2.15)
    f.head(Y, arc(-Z, X, 65 * max(0, sin(t))))
    for s in (-1, 1):
        a = t + (pi if s < 0 else 0)
        sh = f.shoulder(s)
        direction = arc(Y, -Z, 360 * a / tau)
        elbow = sh + 31.7 * unit(direction + X * s * 0.32)
        h = elbow + 34.7 * unit(arc(Y, -Z, 360 * a / tau - 39) + X * s * 0.11)
        f.arm(s, h, elbow=elbow, open=True, palm=arc(-Z, -Y, 360 * a / tau))
        foot = arc(-Y, Z, 10 * s * sin(3 * t))
        f.leg(s, f.socket(s) + 85 * foot, v(s * 9, -37, 0), foot=foot, sole=Z)
    for s in (-1, 1):
        for j in range(11):
            a = v(s * 61, j * 23 - 113, 44)
            f.disc(a, Y, 3.7, 22, "blue" if j % 2 else "ice")
    return f


@moves(219, 220)
def battle(i, p):
    t = tau * p
    if i == 220:
        f = Frame((0, -7, 64), Y, -Z, 54, 24, 2.35)
        for s in (-1, 1):
            f.arm(
                s,
                v(24 * s, 47 + 18 * s * cos(t), 3 + 12 * max(0, s * sin(t))),
                v(30 * s, 5, 27),
                open=True,
                palm=-Z,
            )
            f.leg(
                s,
                v(18 * s, -59 - 18 * s * cos(t), 20 + 11 * max(0, -s * sin(t))),
                v(22 * s, -5, 0),
                foot=-Z,
                sole=-Y,
            )
        sled(f, v(0, -157, 0))
        f.rod(f.hip + Z * 13, v(0, -123, 10), 1.25, "cable")
    else:
        f = Frame((0, -18, 79), arc(Z, Y, 28), Y, 49, 14, 1.3)
        for s in (-1, 1):
            f.leg(s, v(s * 27, 0, 8), v(s * 31, 30, 44))
            h = v(s * 27, 48, 100 + s * 24 * cos(t))
            f.arm(s, h, axis=Y)
            for j in range(24):
                u = (j + 1) / 24
                pt = v(
                    s * 27 * (1 - u),
                    48 + 165 * u,
                    4 + (1 - u) * (96 + s * 24 * cos(t - 4 * pi * u)),
                )
                f.rod(h, pt, 2.1, "night")
                f.ball(pt, 2.1, "night")
                h = pt
    return f


@moves(423, 493, 564)
def pull(i, p):
    t = wave(p)
    transition = i != 423
    fore = (
        along(t, (0, 0), (0.4, -26), (0.68, -9), (0.86, 15), (1, 18))
        if transition
        else -8 * t
    )
    height = (
        along(t, (0, 93), (0.44, 134), (0.74, 170), (1, 212))
        if transition
        else 93 + 54 * t
    )
    lean = along(t, (0, 0), (0.54, -18), (0.72, 26), (1, 9)) if transition else -28 * t
    f = Frame((0, fore, height), arc(Z, Y, lean), Y, 51, 9, 3.4)
    if transition:
        for s in (-1, 1):
            point = v(s * 29, 0, 212)
            f.rod(point + Z * 20, point + Z * 65, 1.5, "night")
            for n in range(20):
                f.rod(
                    point + 10 * Z + arc(Z, X, 18 * n) * 10,
                    point + 10 * Z + arc(Z, X, 18 * (n + 1)) * 10,
                    1.5,
                    "wood",
                )
    else:
        f.rod(v(-62, 0, 212), v(62, 0, 212), 1.8)
    for s in (-1, 1):
        f.arm(s, v(s * 29, 0, 212), f.shoulder(s) + v(s * 23, -53, -31), axis=X)
        phi = 145 * t if i == 423 else 45 * sin(tau * t) if i == 493 else 11
        knee = f.socket(s) + arc(-Z, Y, phi) * 44
        f.leg(s, knee + arc(-Z, -Y, 65 * t if i == 423 else 16) * 42, knee=knee)
    return f


@moves(498)
def kneel(i, p):
    f = Frame((0, 0, 52), yaw=51, duration=1.07)
    for s in (-1, 1):
        f.leg(s, v(10 * s, -42, 8), knee=v(10 * s, 0, 8), foot=-Y, sole=Z)
        elbow = f.shoulder(s) + arc(-Z, Y, 54 * s * cos(tau * p)) * 31.7
        f.arm(s, elbow + arc(Y, Z, 54 * s * cos(tau * p)) * 34.7, elbow=elbow)
    return f


def standing(height, angle, split=0, stance=17, yaw=39, duration=3.0):
    hip = v(0, -min(26, max(0, 94 - height) * 0.46), height)
    f = Frame(hip, arc(Z, Y, angle), Y, yaw, 11, duration)
    for s in (-1, 1):
        rear = max(0, -s * split)
        f.leg(
            s,
            v(
                s * stance,
                s * split + 6 * max(0, split) / 44,
                8 + rear * 0.22 + max(0, height - 94),
            ),
            v(s * (stance + 7), 46, 47),
            foot=unit(v(0.13 * s, 1, -rear / 45)),
            sole=unit(v(0, rear / 45, 1)),
        )
    f.head(arc(Z, Y, angle * 0.52), Y)
    return f


@moves(
    143,
    144,
    304,
    306,
    307,
    308,
    309,
    310,
    436,
    476,
    477,
    525,
    563,
    631,
    651,
    775,
    776,
    788,
    789,
    791,
    793,
)
def oly(i, p):
    snatch = i in (436, 563, 775, 776, 791)
    power = i in (143, 306, 307)
    split = i in (476, 788, 789, 791)
    to_press = i in (308, 309, 525)
    log = i == 525
    side = i in (306, 307, 651)
    # Sequence values: pelvis height, lean, bar y/z relative to the shoulders,
    # split stance length and elbow drive toward the front rack.
    reach = 57 if snatch else 65
    start = [57, 54, -8, -65, 0, 0]
    if snatch:
        start = [51, 58, -10, -54.4, 0, 0]
    knee = [68, 48, -10, -54 if snatch else -65, 0, 0]
    hang = [84, 22, 1, -55 if snatch else -65, 0, 0]
    high = [97, -5, 19, -49 if snatch else -58, 0, 0]
    pull = [94, -6, 26, -11, 0, 0]
    front = [94, 0, 14, 2, 0, 1]
    if log:
        start = [54, 53, -5, -65, 0, 0]
        front = [94, 0, 24, 5, 0, 1]
    overhead = [94, 0, 1, reach, 0, 0]
    drop = [
        74 if power or split else 47,
        10 if split else 18,
        3 if snatch else 15,
        reach if snatch else 2,
        42 if split else 0,
        0 if snatch else 1,
    ]
    lift = [
        (0, start),
        (0.18, knee),
        (0.35, hang),
        (0.46, high),
        (0.57, pull),
        (0.64, [80, 6, 24, 28, 0, 0] if snatch else [76, 6, 21, 0, 0, 0.62]),
        (0.73, drop),
        (1, overhead if snatch else front),
    ]
    if i == 310:
        lift[0] = (0, knee)
    if i == 306:
        lift = [(0, start), (0.39, knee), (0.67, hang), (1, high)]
    if i == 307:
        lift = [(0, hang), (1, [96, 0, 15, -58, 0, 0])]
    if i == 651:
        lift = [(0, [94, 0, 25, -25, 0, 0]), (0.5, [94, 0, 24, 0, 0, 0.5]), (1, front)]
    if i == 563:
        lift = [
            (0, hang),
            (0.16, [78, 25, 0, -55, 0, 0]),
            (0.44, high),
            (0.6, pull),
            (0.76, [94, 0, 26, 34, 0, 0]),
            (1, overhead),
        ]
    if i == 144:
        lift = [
            (0, front),
            (0.4, [47, 23, 14, 2, 0, 1]),
            (0.71, [88, 3, 14, 2, 0, 1]),
            (0.82, [95, 0, 20, 30, 0, 0.2]),
            (1, overhead),
        ]
    if i in (436, 776):
        lift = [
            (0, [94, 0, -9, 4, 0, 0]),
            (0.23, [84, 9, -9, 4, 0, 0]),
            (0.37, [96, 3, -8, 14, 0, 0]),
            (0.58, [48, 21, -4, reach, 0, 0]),
            (1, overhead),
        ]
    if i in (476, 477, 631, 789, 793):
        front[4] = 12 if i == 476 else 0
        dip = [79 if i == 477 else 84, 6, 14, 2, front[4], 1]
        catch = [
            48 if i == 793 else 72,
            13 if i == 793 else 6,
            1,
            reach,
            43 if split else 0,
            0,
        ]
        lift = [
            (0, front),
            (0.19, dip),
            (0.36, [96, 0, 20, 24, front[4], 0.15]),
            (0.57, catch),
            (0.75, [85, 3, 1, reach, 25 if split else 0, 0]),
            (1, overhead),
        ]
        if i == 477:
            lift = [(0, front), (1, dip)]
    if to_press:
        lift = [(a * 0.61, b) for a, b in lift]
        if i == 308:
            lift.extend(
                [
                    (0.68, [84, 5, 15, 2, 0, 1]),
                    (0.77, [94, 0, 17, 26, 0, 0]),
                    (0.87, [72, 5, 2, reach, 42, 0]),
                ]
            )
        else:
            lift.append((0.78, [94, 0, 25, 28, 0, 0.15]))
        lift.append((1, overhead))
    if p < 0.58:
        state = along(p / 0.58, *lift)
    elif i in (307, 306, 477, 651):
        state = along((1 - p) / 0.42, *lift)
    else:
        lowering = [(0, lift[-1][1])]
        if snatch or to_press or i in (144, 476, 631, 789, 793):
            lowering.append((0.28, [94, 0, -15 if i in (436, 776) else 25, 33, 0, 0]))
            if not snatch and i != 144:
                lowering.append((0.45, front))
        if lift[0][1] is start or i in (310, 563):
            lowering.extend([(0.51, [91, 9, 24, -14, 0, 0]), (0.69, hang)])
        lowering.append((1, lift[0][1]))
        state = along((p - 0.58) / 0.42, *lowering)
    height, angle, y, z, stride, rack = state
    f = standing(
        height,
        angle,
        stride,
        16 if i != 436 else 20,
        53 if side else 36,
        4.7 if to_press else 3.35,
    )
    center = f.hip + f.up * 53.2 + v(0, y, z)
    center[2] = max(22, center[2])
    width = 54 if snatch else (27 if not log else 23)
    if i == 310:
        for s in (-1, 1):
            f.box(v(s * 73, 12, 8.35), (34, 57, 16.7), "pad")
    for s in (-1, 1):
        sh = f.shoulder(s)
        pole = sh + v(s * 39, -24 + 85 * rack, -14 if rack else -27 if z > 10 else 16)
        f.arm(
            s,
            center + X * (width * s),
            pole,
            axis=Y if log else X,
            shoulder=sh + Z * (4 * wave(p) if i == 307 else 0),
        )
        if log:
            f.disc(center + s * X * 23, Y, 1.8, 29, "metal")
            f.disc(center + s * X * 46, X, 14.4, 32, "night")
            f.plate(center + s * X * 69, X, 22, 9, "blue")
    if log:
        f.disc(center, X, 14.4, 30, "pad")
    else:
        f.barbell(center)
    return f


@moves(
    142,
    246,
    303,
    346,
    347,
    348,
    349,
    358,
    481,
    483,
    491,
    578,
    579,
    581,
    584,
    586,
    587,
    588,
    592,
    607,
    869,
    870,
)
def bells(i, p):
    double = i in (346, 347, 348, 349, 358, 491, 607, 869, 870)
    jerk = i in (347, 579, 581, 587, 870)
    split = i in (587, 588)
    snatch = i in (349, 586, 588)
    racked = i in (347, 348, 491, 581, 584, 587, 870)
    clean_press = i in (142, 303, 579)
    bare = i in (592, 607)
    # Pose targets relative to the shoulder line. Last two channels rotate
    # the bell around the hand, then shorten its lever for a palm catch.
    start = [58, 53, 13 if double else 3, -14, -59, 0, 0, 0]
    if i == 481:
        start = [55, 56, 1, -17, -57, 0, 0, 0]
    if i in (246, 346, 483):
        start = [78, 42, 14 if double else 6, -27, -57, 0, -23, 0]
    if i == 358:
        start = [44, 57, 32, -10, -62, 0, 0, 0]
    if i == 303:
        start = [49, 54, 0, -10, -61, 0, 0, 0]
    rack = [94, 0, 16, 15, 2, 0, 134, 0]
    if i == 303:
        rack = [94, 0, 30, 13, 5, 0, 134, 0]
    if bare:
        rack = [94, 0, 26, 23, -7, 0, 180, 1]
    if i == 246:
        rack = [94, 0, 22, 26, 1, 0, 180, 0]
    top = [94, 0, 24, 1, 66, 0, 154, 0]
    travel = [
        (0, start),
        (0.31, [82, 21, 14, 1, -63, 0, 12, 0]),
        (0.54, [95, 0, 18, 31, -43, 0, 56, 0]),
        (0.78, [89, 1, 22, 29, -5, 0, 95, 0]),
        (1, rack),
    ]
    if snatch:
        travel = travel[:3] + [
            (0.69, [95, -4, 22, 35, 19, 0, 111, 0]),
            (0.83, [73 if split else 87, 5, 25, 5, 65, 41 if split else 0, 151, 0]),
            (1, top),
        ]
    if racked or clean_press:
        offset = 0.52 if clean_press else 0
        travel = [(a * offset, b) for a, b in travel] if clean_press else [(0, rack)]
        if i in (142, 303):
            press = [(0.5, [94, 0, 28, 15, 36, 0, 142, 0]), (1, top)]
        else:
            press = [
                (
                    0.32,
                    [
                        48 if i == 491 else 83,
                        20 if i == 491 else 5,
                        16,
                        15,
                        2,
                        0,
                        134,
                        0,
                    ],
                ),
                (0.53, [95, 0, 22, 14, 25, 0, 142, 0]),
            ]
            if jerk:
                press.append(
                    (
                        0.72,
                        [
                            72 if split else 68 if i == 870 else 79,
                            5,
                            24,
                            3,
                            65,
                            44 if split else 0,
                            151,
                            0,
                        ],
                    )
                )
            press.append((1, top))
        travel.extend((offset + a * (1 - offset), b) for a, b in press)
    t = wave(p)
    if i == 481:
        # Set the bell down and let it settle fully between dead cleans.
        t = wave(min(1, max(0, (p - 0.08) / 0.84)))
    height, angle, x, y, z, stride, spin, flip = along(t, *travel)
    if i == 346:
        height, angle = 86 - 4 * sin(tau * p) ** 2, 18
    f = standing(
        height,
        angle,
        stride,
        23 if double else 18,
        44,
        4 if clean_press or i == 346 else 2.85,
    )
    for s in (-1, 1):
        sh = f.shoulder(s)
        if i == 346:
            x, y, z, spin = along(
                wave(p + (0 if s == 1 else 0.5)),
                (0, [13, -6, -64, -16]),
                (0.56, [16, 28, -33, 61]),
                (1, [18, 18, 4, 134]),
            )
        c = f.hip + f.up * 53.2 + v(s * x, y, z)
        if s < 0 and not double:
            h = sh + unit(v(-18, -35 + 41 * t, -46)) * 65
            if i == 303:
                h = mix(c - X * 4, h, min(1, t * 3.1))
            f.arm(s, h, sh - X * 43 - Z * 24)
            continue
        pole = sh + v(32 * s, -12, -50)
        axis = Y if i == 358 else X
        f.arm(s, c, pole, axis=axis, open=flip > 0.72, palm=Z if flip > 0.72 else -Y)
        if i == 358:
            f.dumbbell(c, Y)
        elif i == 303:
            for k in (-1, 1):
                f.ball(c + k * X * 22, 13, "night")
                f.disc(c + k * X * 33, X, 4, 5, "blue")
            f.disc(c, X, 2.4, 44, "metal")
        else:
            a = rad(spin)
            down = unit(v(0.53 * s * sin(a), sin(a), -cos(a)))
            if not bare and i != 246:
                down = unit(
                    mix(down, v(0.7 * s, -0.62, -1), min(1, max(0, (spin - 74) / 60)))
                )
            f.kettlebell(c - down * flip * 5, X, down)
    return f


@moves(187, 188, 479, 687)
def load(i, p):
    t = wave(p)
    # First pull, lap, regrip, hip drive to chest height.
    h, a, y, z = along(
        t,
        (0, [51, 63, 11, 23]),
        (0.3, [70, 49, 21, 53]),
        (0.48, [49, 27, 17, 75]),
        (0.67, [61, 16, 24, 94]),
        (1, [94, -9, 24, 135]),
    )
    f = standing(h, a, 0, 29, 53, 4.35)
    center = v(0, y, z)
    if i == 187:
        for j in range(5):
            f.plate(
                center + Z * (7.5 * j - 15), Z, 21, 7.5, "blue" if j == 4 else "night"
            )
        f.disc(center, Z, 3, 46, "metal")
    elif i == 188:
        f.ball(center, 23, "pad")
    elif i == 687:
        f.ball(center, (32, 18, 21), "wood")
        for s in (-1, 1):
            f.disc(center + X * s * 16, X, 19.5, 4, "rubber")
    else:
        normal = arc(X, Z, 21 * (1 - t))
        f.disc(center, normal, 17, 50, "metal")
        for offset in (-23, -8, 8, 23):
            f.disc(center + normal * offset, normal, 18.3, 1.8, "pad")
    for s in (-1, 1):
        reach = along(
            t,
            (0, [15, 2, -14]),
            (0.32, [16, 3, -13]),
            (0.53, [20, 10, 1]),
            (1, [19, 10, 7]),
        )
        grip = center + v(s * reach[0], reach[1], reach[2])
        if i == 479:
            grip = center + s * normal * 24 + Y * 12
        if i == 687:
            grip = center + v(27 * s, 7, -9)
        f.arm(s, grip, f.shoulder(s) + v(44 * s, -10, -14), open=True, palm=-X * s)
    return f


def tire(f, center, normal, r=41, depth=21):
    axis = unit(normal)
    a = X
    b = cross(axis, a)
    for k in range(32):
        radial = arc(a, b, 360 * k / 32)
        f.box(
            center + radial * r,
            (r * 0.201, depth, r * 0.4),
            "rubber",
            up=radial,
            front=axis,
        )
        f.box(
            center + radial * r * 1.21,
            (r * 0.136, depth * 0.94, 2),
            "night",
            up=radial,
            front=axis,
        )


@moves(859, 760)
def flip(i, p):
    if i == 760:
        t = wave(p)
        f = standing(89 - t * 26, 12 + 36 * t, 22, 20, 61, 2.4)
        tire(f, v(0, 89, 13), Z, 38, 26)
        a = along(t, (0, -36), (0.44, 16), (0.72, 88), (1, 131))
        shaft = unit(arc(Z, Y, a) + X * (1 - t) * 0.24)
        grip = along(
            t,
            (0, [19, 19, 141]),
            (0.41, [10, 32, 144]),
            (0.74, [0, 48, 116]),
            (1, [0, 41, 71]),
        )
        head = grip + shaft * 67
        f.rod(grip - shaft * 13, head, 2, "wood")
        f.box(head, (11, 21, 12), "night", up=shaft, front=arc(Y, -Z, a))
        for s in (-1, 1):
            f.arm(
                s,
                grip + shaft * (29 - 22 * t if s == 1 else -4),
                f.shoulder(s) + v(40 * s, -20, -35),
                axis=shaft,
            )
        return f
    # Roll about the outer edge, then pivot on the other rim.
    t = along(p, (0, 0), (0.42, 0.34), (0.68, 0.57), (0.89, 1), (1, 1))
    pivot = v(0, 108 + max(0, 20 * min(1, (t - 0.44) / 0.12)), 0)
    axis = arc(Z, Y, t * 180)
    radius = arc(-Y, Z, t * 180)
    c = pivot + radius * 43 + axis * (10 - 20 * max(0, min(1, (t - 0.44) / 0.12)))
    hip = along(
        t,
        (0, [0, 0, 54]),
        (0.24, [0, 9, 71]),
        (0.42, [0, 33, 87]),
        (0.63, [0, 61, 82]),
        (1, [0, 61, 90]),
    )
    f = Frame(
        hip,
        arc(Z, Y, along(t, (0, 67), (0.34, 28), (0.5, 11), (0.63, 29), (1, 5))),
        Y,
        69,
        12,
        3.8,
    )
    tire(f, c, axis, 35, 20)
    for s in (-1, 1):
        f.leg(s, v(s * 20, hip[1] + s * 16, 8), v(s * 24, hip[1] + 40, 44))
        sh = f.shoulder(s)
        grasp = c + radius * 31 + X * s * 19 - axis * 9
        if t > 0.6:
            grasp = sh + arc(Y, -Z, (t - 0.6) * 180) * 64
        f.arm(
            s,
            sh + unit(grasp - sh) * min(66, ((grasp - sh) @ (grasp - sh)) ** 0.5),
            sh + v(s * 35, -20, -31),
            open=True,
            palm=axis,
        )
    return f


@moves(264, 437, 506, 507)
def rotation(i, p):
    t = wave(p)
    if i == 264:
        f = Frame(
            v(11 - 23 * t, -5, 83),
            arc(Z, Y, 12 + 37 * t),
            arc(Y, X, 63 - 119 * t),
            31,
            17,
            3.1,
        )
        for s in (-1, 1):
            f.leg(s, v(s * 34, 0, 8), v(s * 48, 42, 46))
        c = along(t, (0, [55, 23, 101]), (0.47, [20, 22, 148]), (1, [-31, 54, 93]))
        f.box(v(118, 0, 73), (17, 28, 146))
        f.disc(v(105, 0, 10), Y, 9, 5, "metal")
        f.rod(v(105, 0, 8), c, 1, "cable")
        for s in (-1, 1):
            h = c + f.x * s * 7
            f.rod(h, c, 1.65, "night")
            f.arm(s, h, f.shoulder(s) + v(40 * s, -22, -28), axis=f.x)
        return f
    if i == 437:
        f = standing(86, 5 + t * 13, 29, 19, 57, 2.3)
        f.front = arc(Y, X, -30 * t)
        f.x, f.front, f.up = axes(f.up, f.front)
        pivot = v(17, 70, 226)
        axis = arc(-Z, Y, 17 * t)
        c = pivot + axis * 93
        f.disc(c, axis, 19, 114, "night")
        f.disc(c, axis, 19.2, 12, "blue")
        f.rod(pivot, c, 2)
        f.arm(1, c - Y * 19, palm=Y, open=True)
        f.arm(-1, f.shoulder(-1) + v(6, 23, 4))
        return f
    if i == 506:
        side = cos(tau * p)
        f = Frame((0, 0, 87), arc(Z, X, 9 * side), arc(Y, X, 42 * side), 23, 15, 3.35)
        for s in (-1, 1):
            f.leg(s, v(26 * s, 0, 8), v(s * 32, 42, 48))
        base = v(0, 171, 4)
        c = base + unit(v(46 * side, -128, 154 - 50 * side**2)) * 196
    else:
        h = along(t, (0, 94), (0.4, 57), (0.85, 96), (1, 94))
        f = standing(h, along(t, (0, 14), (0.4, 34), (1, 18)), 0, 20, 56, 2.65)
        base = v(0, 162, 4)
        c = base + arc(-Y, Z, along(t, (0, 44), (0.4, 31), (1, 63))) * 197
        f.disc(c, X, 2, 49, "rubber")
    u = unit(c - base)
    f.rod(base, c + u * 13, 2.45)
    f.plate(c - u * 25, u, 19, 7, "blue")
    f.box(base, (25, 26, 8))
    for s in (-1, 1):
        grip = c + (X * s * 21 if i == 507 else u * s * 4)
        f.arm(s, grip, f.shoulder(s) + v(s * 28, -31, -45), axis=X if i == 507 else u)
    return f


@moves(557)
def twist(i, p):
    t = tau * p
    ball = v(44 * sin(t), 78 * cos(t), 121)
    for k in (1, -1):
        a = k * rad(95) * sin(t)
        facing = arc(Y, X, a * 180 / pi) * k
        person = Frame((0, 33 * k, 92), Z, facing, 59, 25, 4.6)
        for s in (-1, 1):
            person.leg(
                s,
                v(24 * s * k, 33 * k, 8),
                v(32 * s * k, 72 * k, 45),
                foot=Y * k,
                hip=v(9 * s * k, 33 * k, 92),
            )
            point = person.hip + facing * 42 + Z * 29
            hand = (
                mix(point, ball, min(1, max(0, 1.05 + cos(t) * k * 2.7)))
                + person.x * s * 10
            )
            person.arm(
                s,
                hand,
                person.shoulder(s) + person.x * s * 29 - Z * 31,
                palm=-person.x * s,
                open=True,
            )
        if k == 1:
            f = person
        else:
            f.others.append(person)
    f.ball(ball, 11, "blue")
    return f


@moves(192, 288, 296, 297, 298, 299, 556, 558, 591, 611, 837, 850, 851, 852)
def throws(i, p):
    # Flight is integrated separately from the arm follow-through. A wall
    # provides the rebound for passes, the floor for slams.
    supine = i in (850, 851, 852)
    back = i in (192, 558)
    kneel = i in (297, 298)
    low = i in (296, 299)
    slam = i in (591, 611)
    one = i in (591, 851)
    overhead = i in (288, 837, 851, 852)
    t = along(p, (0, 0), (0.22, 0.22), (0.44, 1), (0.64, 1), (1, 0))
    flight = max(0, min(1, (p - 0.44) / 0.2))
    hop = 4 * flight * (1 - flight)
    if supine:
        a = 0 if i == 850 else 65 * t
        f = Frame((0, 0, 13), arc(-Y, Z, a), arc(Z, Y, a), 60, 17, 2.6)
        for s in (-1, 1):
            f.leg(s, v(s * 15, 56, 8), v(s * 21, 28, 46))
        sh = f.hip + f.up * 53.2
        if i == 850:
            h = sh + Z * (25 + 40 * t)
            ball = h + Z * (73 * hop)
        else:
            h = sh + arc(-Y, Z, 9 + 149 * t) * 64 + X * (19 if one else 0)
            ball = h + v(0, 87 * hop, 19 * hop)
            f.box(v(0, 151, 66), (85, 6, 132), "ice")
    elif back:
        f = standing(
            55 + 39 * t + (11 if i == 558 else 2) * hop, 60 - 74 * t, 0, 21, 59, 2.65
        )
        sh = f.hip + f.up * 53.2
        h = sh + arc(-Z, Y, 189 * t) * 64
        ball = h + v(0, -133 * hop, 39 * hop - 33 * hop**2)
    elif slam:
        ht = along(t, (0, 93), (0.27, 97), (1, 67))
        f = standing(
            ht, along(t, (0, 4), (0.28, -4), (1, 48)), 12 if one else 0, 19, 51, 2.6
        )
        sh = f.hip + f.up * 53.2
        h = (
            sh
            + arc(Z, Y, along(t, (0, 55), (0.24, -4), (1, 152))) * 64
            + X * (20 if one else 0)
        )
        ball = h + v(0, 4 * hop, -(h[2] - 11) * hop)
    elif overhead:
        f = standing(86 + 8 * t, -12 + 29 * t, 0, 20, 58, 2.72)
        sh = f.hip + f.up * 53.2
        h = sh + arc(Z, Y, -32 + 113 * t) * 64
        ball = h + v(0, 78 * hop, 8 * hop)
        if i == 288:
            f.box(v(0, 170, 103), (89, 5, 205), "ice")
    else:
        if kneel:
            f = Frame(
                v(0, 0, 49), arc(Z, Y, 14 * t), Y, 57, 15, 1.85 if i == 297 else 2.67
            )
            for s in (-1, 1):
                f.leg(s, v(12 * s, -43, 7), knee=v(12 * s, 0, 6), foot=-Y)
        else:
            f = standing(
                (44 if i == 296 else 68) + ((41 if i == 296 else 17) * t)
                if low
                else 90,
                (66 if i == 296 else 32) - (36 if i == 296 else 24) * t
                if low
                else 12 * t,
                26 if low else 0,
                19,
                56,
                2.17,
            )
        sh = f.hip + f.up * 53.2
        if low:
            offset = along(t, (0, [0, 8, -54]), (0.38, [0, 26, -9]), (1, [0, 64, -5]))
        else:
            offset = v(0, 26 + 38 * t, -5)
        h = sh + offset
        ball = h + v(0, 77 * hop, 7 * hop)
        if i in (297, 556):
            f.box(v(0, 165, 83), (78, 6, 166), "ice")
    f.ball(ball, 10.7, "blue")
    f.disc(ball, X, 10.8, 2, "rubber")
    for s in (-1, 1):
        shoulder = f.shoulder(s)
        grip = h + X * (10 * s if not one else 0)
        if one and s == -1:
            grip = (
                shoulder + v(-23, 19, -54) if not supine else shoulder + v(-30, 44, -5)
            )
        if i == 296 and s == -1:
            grip = mix(v(-22, 30, 3), grip, min(1, t * 3))
        f.arm(
            s,
            grip,
            shoulder + f.x * s * 35 - f.up * 26 - f.front * 23,
            palm=-X * s,
            open=True,
        )
    return f


IDS = set(MOVES)
