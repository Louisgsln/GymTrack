"""Upper-body exercises. Coordinates in cm, right/left indexed by +/-1.

Each motion owns its grip, bench angle, anchors and contact points. The dispatch
table uses catalog indices so artwork can be produced without a data download.
"""

from math import cos, pi, sin, sqrt

import numpy as np
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

SIDES = (-1, 1)
MOVES = {}


def moves(*ids):
    def register(fn):
        for i in ids:
            if i in MOVES:
                raise ValueError(f"duplicate upper body choreography {i}")
            MOVES[i] = fn
        return fn

    return register


def make(i, p):
    return MOVES[i](i, p % 1, wave(p))


def arc(a, b, degrees):
    t = rad(degrees)
    return a * cos(t) + b * sin(t)


def alternating(p, s):
    return wave(min(1.0, max(0.0, 2 * p - (s < 0))))


def post(f, point, width=5, base=28):
    x, y, z = point
    f.box(v(x, y, z / 2), (width, width, z), "metal")
    f.box(v(x, y, 2), (base, 10, 4), "rubber")


def stand(angle=0, height=94, yaw=36, elev=9, stance=15, split=0, lean=0):
    up = arc(Z, Y, angle) + X * lean
    f = Frame(v(0, -min(angle * 0.28, 16), height), up, Y, yaw, elev)
    for s in SIDES:
        f.leg(
            s, v(stance * s, -s * split, 8), v(23 * s, 112, 42), foot=Y + 0.13 * s * X
        )
    return f


def seat(angle=0, yaw=36, elev=11, stance=18, back=False, lean=0):
    f = Frame(hip=v(0, 0, 55), up=arc(Z, Y, angle) + lean * X, yaw=yaw, elevation=elev)
    for s in SIDES:
        f.leg(s, v(s * stance, 45, 8), v(s * stance, 96, 55), foot=Y + 0.2 * s * X)
    f.box(v(0, 1, 41), (32, 36, 7), "pad")
    post(f, v(0, 1, 40), 9, 47)
    if back:
        c = f.hip - f.front * 16 + f.up * 24
        f.box(c, (30, 8, 66), "pad", up=f.up, front=f.front)
        post(f, c - 5 * Y, 6, 40)
    return f


def kneel(angle, yaw):
    f = Frame(v(0, 0, 50), arc(Z, Y, angle), Y, yaw, 12)
    for s in SIDES:
        f.leg(s, v(s * 15, -40, 9), foot=-Z, sole=-Y, knee=v(s * 15, 1, 6))
    return f


def bench(
    angle=0,
    yaw=59,
    elev=18,
    floor=False,
    prone=False,
    high=False,
    flatlegs=False,
    cross=0,
    neck=False,
    slot=False,
    clearance=0,
):
    """Body, headrest, pad, frame and feet track the same support plane."""
    d = 1 if prone else -1
    up = arc(d * Y, Z, angle)
    front = arc(-d * Z, Y, angle)
    h = 12 if floor else (91 if high else (70 if angle < 0 else 54 + clearance))
    f = Frame(v(0, 0, h), up, front, yaw, elev)
    if not floor:
        top = 52 if neck else (62 if prone else 84)
        low = -98 if flatlegs else (-39 if angle <= 0 else -8)
        center = f.hip + front * (15 if prone else -15)
        f.box(center + up * ((top + low) / 2), (28, 8, top - low), "pad", up, front)
        f.box(
            center + up * ((top + low) / 2) - Z * 6,
            (7, 5, top - low - 6),
            "metal",
            up,
            front,
        )
        if slot:
            # Use two side supports behind the bar path for the rail and plates.
            mount = center + up * 10 - Z * 5
            f.rod(mount - X * 22, mount + X * 22, 3)
            for s in SIDES:
                post(f, mount + 22 * s * X, 6, 16)
        else:
            for t in (low + 9, top - 12):
                post(f, center + t * up - Z * 5, 6, 44)
        if angle > 0 and not prone:
            f.box(v(0, 10, h - 15), (30, 26, 8), "pad")
            post(f, v(0, 17, h - 17), 6, 39)
    for s in SIDES:
        if cross:
            ankle = v(s * 14, 85, 8)
            if s == 1:
                ankle = v(-28, 53, 8) if cross == 388 else v(-21, 79, 10)
            f.leg(
                s,
                ankle,
                v(-32 if s == 1 else -14, 45, 48),
                foot=Z if cross != 388 or s == -1 else Y,
                sole=-Y if cross != 388 or s == -1 else Z,
            )
        elif flatlegs:
            f.leg(s, f.socket(s) - 85.9 * up, Z * d, foot=front, sole=up)
        elif floor:
            f.leg(s, v(s * 17, 54, 8), v(s * 19, 31, 76))
        elif prone:
            f.leg(
                s,
                v(s * 19, -70 + 0.7 * clearance, 8),
                v(s * 26, -19, -25),
                foot=Y,
                sole=Z,
            )
        elif angle < 0:
            f.leg(s, v(s * 15, 54, 40), v(s * 15, 35, 135))
        else:
            f.leg(s, v(s * 24, 43, 8), v(s * 20, 77, 59), foot=Y + 0.24 * s * X)
    if angle < 0:
        f.rod(v(-24, 52, 51), v(24, 52, 51), 6, "pad")
        post(f, v(0, 52, 51))
    return f


def loose(f, s):
    h = f.shoulder(s) + 10 * s * X + 6 * Y - 64 * Z
    f.arm(s, h, h - 30 * Y, axis=Y)


def handle(f, h, anchor, axis=Y, band=False):
    a = unit(axis)
    tip = h + unit(anchor - h) * 11
    f.rod(h - 7 * a, h + 7 * a, 1.7, "rubber")
    for s in SIDES:
        f.rod(h + s * 7 * a, tip, 1, "metal")
    f.rod(tip, anchor, 1.2 if band else 0.8, "band" if band else "cable")


def pulley(f, anchor, axis=X):
    post(f, anchor)
    f.disc(anchor, axis, 6, 6, "night")
    f.disc(anchor, axis, 2.7, 7, "blue")


def cablebar(f, center, anchor, width, rope=False, vee=False):
    pulley(f, anchor)
    if rope or vee:
        joint = center + unit(anchor - center) * (21 if rope else 9)
        for s in SIDES:
            tip = center + s * width * X
            f.rod(tip, joint, 1.7, "rubber" if rope else "metal")
            f.ball(tip, 3.8, "blue")
    else:
        f.rod(center - (width + 7) * X, center + (width + 7) * X, 1.65)
        joint = center
    f.rod(joint, anchor, 0.82, "cable")


def smith(f, center, height=173):
    for s in SIDES:
        pt = v(s * 66, center[1], 0)
        f.rod(pt, pt + Z * height, 1.8)
        f.box(pt + 2 * Z, (12, 44, 4), "night")
        f.disc(pt + center[2] * Z, Z, 4.2, 15, "blue")


def chain(f, pt):
    length = max(0.0, pt[2] - 3)
    for j in range(22):
        d = min(length, j * 6)
        c = pt - Z * d + Y * max(0.0, j * 6 - length) * 0.52
        f.disc(c, Y if j % 2 else X, 3.8, 2.4, "metal")
        f.disc(c, Y if j % 2 else X, 2, 2.7, "night")


def machine(f, pivot, tip, sign, axis=Y):
    mount = pivot + sign * X * 12
    post(f, mount)
    f.rod(pivot, mount, 3.5)
    f.disc(pivot, X, 6, 6, "blue")
    f.rod(pivot, tip, 3, "night")
    f.rod(tip, tip - sign * X * 12, 2.5)
    grip = tip - sign * X * 12
    f.rod(grip - 8 * axis, grip + 8 * axis, 2, "rubber")


def sled(f, dist):
    c = v(0, dist, 5)
    f.box(c, (47, 37, 8), "night")
    f.rod(c, c + 39 * Z, 3)
    for j in range(3):
        f.disc(c + Z * (9 + 6 * j), Z, 17, 5, "blue" if j == 2 else "rubber")
    for s in SIDES:
        f.box(c + s * 22 * X - 3 * Z, (4, 47, 4), "metal")
    return c + 30 * Z


@moves(
    0,
    11,
    12,
    17,
    20,
    21,
    23,
    70,
    149,
    177,
    205,
    207,
    224,
    225,
    226,
    238,
    290,
    312,
    314,
    333,
    335,
    356,
    360,
    388,
    399,
    400,
    426,
    451,
    512,
    580,
    598,
    600,
    623,
    657,
    672,
    761,
    764,
    765,
    890,
    891,
)
def bench_press(i, p, t):
    slope = (
        32
        if i in (20, 21, 23, 207, 360, 426, 451, 761)
        else -16
        if i in (12, 333, 335, 765, 891)
        else 0
    )
    floor = i in (149, 177, 388, 399, 400, 512, 580, 600)
    dumb = i in (11, 21, 149, 312, 335, 356, 360, 426, 598, 600)
    kb = i in (177, 388, 512, 580)
    guided = i in (17, 23, 761, 764, 765)
    shrug = i in (207, 360, 761)
    single = i in (388, 512, 580, 598, 600)
    close = i in (70, 314, 333, 672, 764)
    wide = i in (890, 891)
    f = bench(
        slope,
        48 if single or wide else 61,
        31 if floor else 19,
        floor,
        cross=i if i in (388, 512) else 0,
    )
    if i == 238:
        f.box(f.hip + 34 * f.up + 17 * Z, (21, 23, 10), "wood")
    if i == 333:
        f.duration = 5
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s == -1:
            if floor:
                f.arm(
                    s,
                    sh + s * 61 * X + 19 * Y - 8 * Z,
                    sh + s * 25 * X + 20 * Y,
                    open=True,
                    palm=-Z,
                )
            else:
                f.arm(s, sh + s * 9 * X + 54 * Y + 13 * Z, sh + s * 44 * X + 20 * Y)
            continue
        a = 1 - (alternating(p, s) if i == 177 else (wave(2 * p) if i == 333 else t))
        w = 17 if close else 49 if wide else 36
        if dumb or kb or i in (451, 290):
            w = 10 if i == 312 else mix(39 if i not in (356, 426) else 32, 22, a)
        dy = -1 if i == 205 else 14 if i == 224 or close else 10
        if slope > 0:
            dy = 17
        if guided:
            dy = 7 if slope > 0 else 5
        low = (
            29
            if i == 238
            else 39
            if floor
            else 34
            if i == 623
            else (16 if not dumb else 22)
        )
        reach = sqrt(65.7**2 - (w - 21.35) ** 2 - ((dy if guided else 2) ** 2))
        if shrug:
            a = 1.0
            sh = sh + Z * (6 * t)
        hand = (
            sh
            + X * s * (w - 21.35)
            + Y * mix(dy, dy if guided else 2, a)
            + Z * mix(low, reach, a)
        )
        pole = sh + v(
            s * (21 if close or i == 312 else 58), 60 if close or i == 312 else 27, -42
        )
        if i == 333 and p >= 0.5:
            elbow = sh + 31.7 * Z
            hand = elbow + 34.5 * arc(Z, -Y, 103 * (1 - a)) - s * X * 4
            pole = elbow
        axis = Y if i in (312, 356, 426, 451) else X
        f.arm(s, hand, pole, axis=axis, shoulder=sh, palm=-Y if i == 672 else Y)
        if dumb:
            f.dumbbell(hand, axis)
        elif kb:
            f.kettlebell(hand, X, unit(-Z - s * 0.9 * Y))
        elif i == 451:
            anchor = v(92 * s, -45, 10)
            pulley(f, anchor, Y)
            handle(f, hand, anchor)
        elif i == 290:
            f.rod(hand - 8 * X, hand + 8 * X, 2, "rubber")
            chain(f, hand + s * 8 * X)
    if dumb or kb or i in (451, 290):
        return f
    c = hand - w * X
    f.barbell(c, length=151 if i == 314 else 193, kind="ez" if i == 314 else "straight")
    if guided:
        smith(f, c)
    for s in SIDES:
        point = c + X * s * 62
        if i in (226, 400):
            chain(f, point)
        elif i in (225, 657, 623):
            rack = v(s * 62, -48, 147 if i == 657 else 4)
            post(f, rack)
            if i != 623:
                f.rod(point, rack, 1.5, "band")
            if i == 623:
                post(f, v(s * 62, -45, 87), 5, 27)
                f.rod(v(s * 62, -72, 85), v(s * 62, -22, 85), 2.6)
    return f


@moves(13, 22, 186, 336, 395, 452, 453, 575)
def chest_fly(i, p, t):
    slope = 32 if i in (22, 452, 453) else -15 if i == 336 else 0
    f = bench(slope, 32, 28)
    for s in SIDES:
        sh = f.shoulder(s)
        if i == 575 and s < 0:
            f.arm(s, sh + s * 12 * X + 57 * Y + 12 * Z, sh + s * 31 * X + 21 * Y)
            continue
        radius = arc(s * X, Z, (94 if i == 453 else 103) * t)
        axis = Y
        if i == 186:
            angle = 6 + 168 * t
            radius = arc(Y, s * X, angle)
            axis = arc(s * X, -Y, angle)
        if i == 453:
            axis = arc(Y, s * X, 84 * t)
        h = sh + 61 * radius + (6 * Z if i == 186 else 5 * Y)
        pole = sh + (Z * 45 if i == 186 else 38 * Y + s * 22 * X - 21 * Z)
        f.arm(s, h, pole, axis=axis)
        if i in (395, 452):
            anchor = v(s * 108, -41, 12)
            pulley(f, anchor, Y)
            handle(f, h, anchor)
        else:
            f.dumbbell(h, axis)
    return f


@moves(15, 16, 46, 52, 57, 343, 515, 517, 520, 521, 29)
def seated_machines(i, p, t):
    reverse = i in (29, 46)
    overhead = i in (52, 520)
    f = seat(-7 if overhead else 0, yaw=141 if reverse else 37, back=not reverse)
    if reverse:
        f.box(v(0, 16, 81), (25, 9, 47), "pad")
        post(f, v(0, 24, 80))
    for s in SIDES:
        sh = f.shoulder(s)
        axis = X if overhead else Y
        pole = sh + v(s * 47, -33, -61)
        if i in (16, 46):
            a = 1 - t if i == 46 else t
            h = sh + arc(s * X, Y, 16 + 89 * a) * 60
            pivot = v(s * 21, 0, 146)
            joint = h + s * X * 12
            axis = Z
            pole = sh + v(s * 49, 5, -36)
        elif i == 57:
            elbow = sh + arc(-Z, s * X, 16 + 73 * t) * 31.7
            h = elbow + 34 * Y + 5 * Z
            joint = elbow + s * X * 11
            pivot = sh + v(s * 14, -22, 0)
            f.disc(elbow + s * X * 7 + 6 * Y, Y, 8, 19, "pad")
            f.rod(joint, h + s * X * 12, 2.6)
            f.rod(h + s * X * 12, h, 2, "rubber")
            f.arm(s, h, elbow=elbow, axis=Y)
            machine(f, pivot, joint, s)
            continue
        elif i == 343:
            h = sh + v(s * 9, 22 - 12 * t, -23 - 41 * t)
            pivot = v(42 * s, -26, 72)
            joint = h + s * X * 12
            pole = sh - 45 * Y - 20 * Z
        elif i == 521:
            sh = sh + Z * 6 * t
            h = sh + v(s * 10, 5, -64)
            joint = h + s * X * 12
            pivot = v(42 * s, -36, 37)
        elif overhead:
            h = sh + v(s * (19 - 14 * t), 12 - 5 * t, 6 + 59 * t)
            joint = h + s * X * 12
            pivot = v(s * 42, -46, 97)
        elif reverse:
            h = sh + v(s * 9, 62 - 46 * t, -13)
            pivot = v(s * 41, 77, 50)
            joint = h + s * X * 12
            axis = Z
            pole = sh + v(13 * s, -55, -46)
        else:
            lift = -23 if i == 517 else 0
            h = sh + v(s * (16 - 14 * t), 14 + (45 if lift else 51) * t, -6 + lift * t)
            pivot = v(45 * s, -26, 143 if i == 517 else 55)
            joint = h + s * X * 12
            axis = Z
        f.arm(s, h, pole, axis=axis, shoulder=sh)
        machine(f, pivot, joint, s, axis)
        if 515 <= i <= 521:
            f.disc(mix(pivot, joint, 0.52) + 8 * s * X, X, 14, 9, "rubber")
    return f


@moves(6, 33, 34, 77, 145, 164, 195, 419, 561, 597, 604, 679, 736, 880, 894)
def pullup(i, p, t):
    assisted = i in (6, 145)
    neutral = i in (145, 880)
    wide = i in (679, 736, 894)
    w = 43 if wide else 9 if i == 880 else 22 if i in (34, 145, 419, 561, 597) else 32
    if i == 604:
        w = 11
    if i in (679, 736):
        t = wave(2 * p)
    behind = i == 894 or (i == 679 and p >= 0.5)
    hold = i in (77, 604)
    base = 94 if i == 604 else 111
    tilt = (12 if behind else -31 if i == 419 else -17 if i in (597, 880) else -10) * t
    up = arc(Z, Y, tilt)
    bar = v(0, 0, base + 53.2 + sqrt(65.6**2 - (w - 21.35) ** 2 - 7**2))
    side = (1 if p < 0.5 else -1) * 22 * t if i == 736 else 0
    lift = 1.5 if hold else 59 if i == 419 else 51 if wide else 55
    h = v(side, mix(-7, 15 if behind else -19, t) - up[1] * 53.2, base + lift * t)
    f = Frame(
        h,
        up,
        Y,
        145 if i == 894 else 22 if i == 736 else 36,
        7,
        4.8 if i in (679, 736) else 3.2,
    )
    if behind:
        f.head(arc(Z, Y, tilt + 14 * t), Y)
    beam = bar + (12 if i == 880 else 0) * Z
    f.rod(beam - X * 61, beam + X * 61, 1.9)
    for s in SIDES:
        f.box(beam + s * 60 * X, (5, 16, 6), "night")
        goal = bar + s * w * X
        if assisted:
            post(f, beam + s * 60 * X, 4, 22)
        if i == 604 and s < 0:
            loose(f, s)
        else:
            if neutral:
                f.rod(goal - 12 * Y, goal + 12 * Y, 1.85, "rubber")
                if i == 880:
                    f.rod(goal, beam, 1.5)
            if i == 597 and s < 0:
                f.rod(goal, goal - 43 * Z, 3, "ice")
                goal = goal - 24 * Z
            palm = -Y if i in (34, 419, 597) or (i == 561 and s > 0) else Y
            axis = Y if neutral else (Z if i == 597 and s < 0 else X)
            pole = f.shoulder(s) + v(s * (61 if wide else 26), 5 if behind else -4, -64)
            f.arm(s, goal, pole, axis=axis, palm=palm)
        if assisted or i == 195:
            knee = f.socket(s) + v(s * 2, 9, -43)
            ankle = knee + v(-s * 5, -41, -8)
            f.leg(s, ankle, knee=knee, foot=-Z, sole=-Y)
        elif i == 604:
            f.leg(s, v(s * 11, -7, 8))
        else:
            f.leg(
                s,
                h + v(s * 8, -23 + 7 * t, -80),
                h + v(11 * s, 51, -28),
                foot=unit(Y - 0.72 * Z),
                sole=unit(Z + 0.72 * Y),
            )
    if assisted:
        pad = h + v(0, 8, -54)
        f.box(pad, (47, 35, 10), "pad")
        f.rod(pad - X * 60, pad + X * 60, 3.8)
        f.box(v(-60, 0, 38), (19, 31, 76), "night")
        for n in range(8):
            f.box(v(-60, 16, n * 8 + 9), (16, 2, 6), "blue" if n == 4 else "metal")
    if i == 195:
        for s in SIDES:
            f.rod(bar - 11 * X + s * 4 * Y, h + v(-11, 9 + 6 * s, -49), 1.9, "band")
    if i == 164:
        f.disc(h + 5 * Z, Z, 16, 8, "night")
        weight = h + v(0, 17, -37)
        for s in SIDES:
            f.rod(h + s * X * 13 + Z * 5, weight, 1.3, "metal")
        f.plate(weight, X, 18, 6, "blue")
    return f


@moves(35, 36, 39, 316, 418, 873, 893)
def lat_pull(i, p, t):
    behind = i == 893
    w = 42 if i in (35, 893) else 9 if i == 36 else 14 if i == 316 else 21
    f = seat(10 if behind else -11, 137 if behind else 44)
    f.rod(v(-27, 29, 69), v(27, 29, 69), 7, "pad")
    post(f, v(0, 29, 69), 5, 16)
    reach = sqrt(65**2 - (w - 21.35) ** 2 - 17**2)
    pt = f.shoulder(0) + v(0, -16 if behind else 17, mix(reach, -5, t))
    anchor = v(0, 67, 192)
    if i == 418:
        w = mix(-6, 37, t)
    for s in SIDES:
        h = pt + s * w * X
        if i == 39 and s < 0:
            f.arm(s, v(-19, 29, 76), v(-39, 0, 82))
            continue
        pole = f.shoulder(s) + v(s * 31, -3, -65)
        axis = Y if i in (36, 39) else X
        if i == 418:
            h = f.shoulder(0) + v(w * s, 23, mix(54, -12, t))
        f.arm(s, h, pole, axis=axis, palm=-Y if i == 873 else Y)
        if i in (39, 418):
            top = v(s * 21 if i == 39 else -s * 72, 31, 191)
            if i == 39:
                post(f, top + Y * 38)
                f.rod(top, top + Y * 38, 3, "night")
                f.disc(top, X, 6, 6)
            else:
                pulley(f, top)
            handle(f, h, top, axis)
    if i not in (39, 418):
        pulley(f, anchor)
        top = v(0, pt[1], 192)
        f.rod(top, anchor, 3, "night")
        f.disc(top, X, 6, 6)
        if i == 36:
            for s in SIDES:
                end = pt + w * s * X
                f.rod(end - 8 * Y, end + 8 * Y, 2, "rubber")
                f.rod(end, pt + 7 * Z, 1.7)
            pt = pt + 7 * Z
        else:
            f.rod(pt - X * 52, pt + X * 52, 1.7)
        f.rod(pt, top, 0.9, "cable")
    return f


@moves(
    2,
    26,
    27,
    30,
    155,
    179,
    209,
    233,
    234,
    235,
    236,
    359,
    450,
    536,
    552,
    559,
    585,
    590,
    668,
    763,
    845,
    872,
)
def row(i, p, t):
    supported = i in (155, 359, 450, 536, 552, 559)
    single = i in (2, 155, 233, 585, 590)
    kb = i in (179, 585, 872)
    longbar = i in (30, 233, 234, 552, 590)
    rear = i in (209, 450)
    if i == 2:
        f = Frame(v(0, 0, 91), arc(Y, Z, 15), arc(-Z, Y, 15), 64, 17)
        f.box(v(-19, 16, 42), (29, 116, 8), "pad")
        for y in (-29, 60):
            post(f, v(-19, y, 41))
        f.leg(-1, v(-17, -34, 53), knee=v(-16, 8, 48), foot=-Z, sole=-Y)
        f.leg(1, v(27, -13, 8), v(33, 50, 45))
        f.arm(-1, v(-20, 54, 49), v(-35, 14, 78), palm=-Z, open=True)
    elif supported:
        flat = i == 536
        f = bench(
            0 if flat else 33,
            53 if i == 155 else 128,
            18,
            prone=True,
            high=flat,
            flatlegs=flat,
            slot=i in (450, 552),
        )
    else:
        angle = 87 if i == 27 else 77 if i in (179, 209, 233, 234, 236) else 57
        f = stand(
            angle,
            84 if i not in (27, 179) else 82,
            41 if i == 209 else 62,
            17,
            stance=22 if longbar or kb else 15,
        )
        if i in (26, 27, 668, 763, 845):
            f.yaw, f.elevation = 124, 26
        if i == 845:
            offset = 29 * Z
            f.hip += offset
            f.legs = {s: tuple(k + offset for k in f.legs[s]) for s in SIDES}
            f.box(v(0, 5, 25), (48, 112, 8), "pad")
            for y in (-29, 45):
                post(f, v(0, y, 23), 7, 53)
    if not supported:
        f.head(unit(f.up + Z * 0.29), f.front)
    for s in SIDES:
        if single and s < 0:
            if i == 155:
                f.arm(s, v(-15, 13, 39), v(-40, -4, 52), axis=Y)
            elif i != 2:
                f.arm(s, f.legs[s][1] + 9 * Z, v(-49, -6, 72), palm=-Z, open=True)
            continue
        a = alternating(p, s) if i == 179 else t
        sh = f.shoulder(s)
        if i == 559:
            sh = sh + v(-s * 3, -1, 6) * t
        w = (
            42
            if rear
            else 35
            if i == 536
            else 31
            if single or kb or i in (235, 236, 359, 559)
            else 30
        )
        if longbar:
            w = 38 if single else 8 if i in (30, 234) else 32
        reach = sqrt(65.7**2 - (w - 21.35) ** 2)
        dz = -19 if supported else -18
        dy = -5 if rear or i == 536 else -23
        if supported and i != 536:
            dy = -13
            dz = -26
        if i == 559:
            a = 0
        start = sh + v(s * (w - 21.35), 1, -reach)
        if kb:
            start[2] = max(start[2], 28)
        if i == 27:
            start[2] = 22
        end = sh + v(s * (w - 21.35), dy, dz)
        if i == 763:
            start[1] = end[1] = sh[1] - 10
            end[2] -= 6
        if i in (30, 234, 552):
            end[2] = sh[2] - (33 if i == 30 else 31 if i == 552 else 29)
        hand = mix(start, end, a)
        if i in (30, 234, 552):
            # The loaded end of a T-bar sweeps a circle around the ground pivot.
            hand[1] = (
                sqrt((start[1] + 97) ** 2 + (start[2] - 7) ** 2 - (hand[2] - 7) ** 2)
                - 97
            )
        pole = sh + v(s * (59 if rear else 19), -55, 46)
        axis = Y if longbar or i in (2, 155, 236, 359, 559) else X
        f.arm(s, hand, pole, axis=axis, palm=Y if i == 668 else -Y, shoulder=sh)
        if kb:
            f.kettlebell(hand)
        if i in (2, 155, 235, 236, 359, 559):
            f.dumbbell(hand, axis)
    if longbar:
        c = hand if single else hand - w * X
        anchor = v(c[0], -97, 7)
        path = unit(c - anchor)
        post(f, anchor)
        collar = 20 if single else 60 if i == 234 else 36
        f.rod(anchor, c + path * (collar + 14), 2.4)
        f.plate(c + path * collar, path, 18, 9, "blue")
        if not single:
            f.rod(c - w * X, c + w * X, 2.1)
            for s in SIDES:
                f.rod(c + s * w * X - 9 * Y, c + s * w * X + 9 * Y, 1.7, "rubber")
    elif i in (26, 27, 209, 450, 536, 668, 763, 845):
        center = hand - X * w
        if i == 536:
            f.rod(center - 26 * X - 10 * Z, center + 26 * X - 10 * Z)
            for s in SIDES:
                f.rod(center + s * 26 * X - 10 * Z, center + s * 26 * X)
                f.rod(center + s * 26 * X, center + s * 85 * X)
                f.plate(center + s * 68 * X, X, 18, 8, "blue")
        else:
            f.barbell(center, length=179, r=17 if i == 450 else 22)
        if i == 763:
            smith(f, center)
    return f


@moves(28, 32, 44, 269, 385, 502, 504, 529, 715, 723, 759)
def cable_row(i, p, t):
    high = i in (502, 504)
    one = i in (504, 715, 723)
    face = i in (44, 269, 529)
    if high:
        f = kneel(-7, 52)
    elif i in (44, 723, 759):
        f = stand(
            13 - 20 * t if i == 723 else -4,
            82 if i == 723 else 89,
            37 if i == 44 else 53,
            12,
            18,
            26 if i == 723 else 0,
        )
    else:
        ht = 12 if i == 32 else 57 if i == 385 else 44
        f = Frame((0, 0, ht), arc(Z, Y, 6 - 10 * t), Y, 55, 17)
        if i != 32:
            f.box(v(0, 10, 29), (32, 64, 8), "pad")
            post(f, v(0, 6, 24), 8, 38)
            if i == 385:
                f.box(v(0, 6, 39), (33, 33, 13), "blue")
        for s in SIDES:
            heel = v(13 * s, 81 if i != 32 else 85, 9 if i == 32 else 26)
            f.leg(s, heel, v(15 * s, 47, 85), foot=Z, sole=-Y)
            if i != 32:
                f.box(heel + 8 * Y + 7 * Z, (17, 5, 33), "rubber")
                post(f, heel + 8 * Y)
    anchor = v(0, 115, 162 if i == 44 else 186 if high else 27 if i == 723 else 36)
    if i == 759:
        anchor = sled(f, 153 - 39 * t)
    if i == 723 or i == 504:
        anchor[0] = 23
    w = 9 if not face else mix(17, 34, t)
    if one or i in (32, 759):
        w = 26
    sh = f.shoulder(0)
    start = sh + v(
        0,
        49 if high else 61,
        40 if high else 8 if i == 44 else -19 if i in (723, 759) else -7,
    )
    end = sh + v(0, 17, 12 if i == 44 else 2 if face else -9 if high else -23)
    c = mix(start, end, t)
    for s in SIDES:
        if one and s < 0:
            f.arm(s, f.hip + v(-22, 29, 17), f.hip + v(-41, 1, 16))
            continue
        h = c + s * w * X
        pole = sh + v(s * (71 if face else 33), -41, 9 if face else -42)
        axis = arc(X, Y, 90 * t) if one else Y
        f.arm(s, h, pole, axis=axis)
        if one:
            pulley(f, anchor)
            handle(f, h, anchor, axis)
        elif i == 32:
            handle(f, h, f.legs[s][2] + Z * 9 + Y * 8, band=True)
        elif i == 759:
            handle(f, h, anchor)
    if i == 32:
        f.rod(v(-15, 93, 18), v(15, 93, 18), 1.25, "band")
    elif not one and i != 759:
        cablebar(f, c, anchor, w, rope=face or high, vee=i in (28, 385))
    return f


@moves(37, 38, 228, 229, 260, 414, 682, 892)
def pullover(i, p, t):
    standing = i in (37, 682)
    bent = i in (228, 229)
    if standing:
        f = stand(23, 89, 61)
    else:
        f = bench(34 if i == 260 else -16 if i == 892 else 0, 66, 21)
    w = 6 if i in (38, 229) else 42 if i == 892 else 16 if i == 682 else 23
    for s in SIDES:
        sh = f.shoulder(s)
        if standing:
            h = sh + arc(Y, -Z, -13 + 85 * t) * 64 + s * (w - 21.35) * X
            pole = sh + v(s * 26, -20, 12)
        else:
            angle = mix(
                -105 if i == 260 else -74 if i == 414 else 0, 50 if i == 260 else 88, t
            )
            reach = sqrt((54 if bent else 64) ** 2 - (w - 21.35) ** 2)
            h = sh + v(s * (w - 21.35), 0, 0) + arc(Z, -Y, angle) * reach
            pole = sh + v(s * 48, -32, -36)
        f.arm(s, h, pole, axis=Z if i in (38, 229) else X)
    c = h - w * X
    if i in (38, 229):
        f.dumbbell(c - 9 * Z, Z)
    elif i in (37, 682, 260):
        cablebar(
            f, c, v(0, 114, 205) if standing else v(0, -115, 176), w, rope=i == 682
        )
    else:
        f.barbell(c, length=157, r=15)
    return f


@moves(
    3,
    49,
    50,
    51,
    175,
    178,
    184,
    212,
    254,
    273,
    329,
    366,
    480,
    488,
    489,
    582,
    583,
    643,
    644,
    692,
    698,
    722,
    725,
    798,
    800,
    804,
    829,
    871,
)
def overhead(i, p, t):
    bar = i in (49, 51, 184, 212, 254, 643, 644, 692, 800, 804)
    cable = i in (175, 273, 698)
    kb = i in (178, 480, 488, 489, 582, 583, 871)
    single = i in (366, 480, 488, 582, 583, 829)
    arnold = i in (50, 480, 722)
    alternate = i in (175, 178, 489, 722, 798)
    rear = i in (644, 800)
    bradford = i in (254, 804)
    if i == 184:
        f = bench(31, 60, 21, prone=True)
    elif i == 488:
        f = Frame(v(0, 0, 12), yaw=40, elevation=11)
        for s in SIDES:
            f.leg(s, v(s * 54, 73, 8), v(39 * s, 39, 49), foot=Z, sole=-Y)
    elif i in (3, 50, 51, 212, 254, 692, 698):
        f = seat(-6, 37, 8, back=i != 254)
        if i == 212:
            for side in SIDES:
                rail = v(side * 54, -32, 0)
                post(f, rail + 155 * Z, 5, 47)
                f.rod(rail + 137 * Z, rail + 137 * Z + 14 * Y, 2.5, "pad")
    elif i in (643, 644):
        # Knee dip precedes the drive. The eccentric return ends standing.
        dip = wave(min(p / 0.31, 1))
        f = stand(6 * dip, 94 - 13 * dip, 52 if i == 643 else 135)
        t = wave(max(0, (p - 0.21) / 0.79))
    else:
        lean = (
            (alternating(p, -1) - alternating(p, 1)) * 0.18
            if i in (722, 489)
            else -0.22 * t
            if i == 582
            else 0
        )
        f = stand(yaw=139 if rear else 37, lean=lean)
    if alternate:
        f.duration = 4.4
    if i == 582:
        f.head(f.up, Y + 0.65 * X + 0.5 * Z)
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            if i == 488:
                f.arm(s, v(-27, 24, 17), v(-43, -9, 45))
            else:
                loose(f, s)
            continue
        a = alternating(p, s) if alternate else t
        w = 39 if i == 692 else 34 if bar else mix(40, 25, a)
        dy = mix(19 if bar else 12, 4, a)
        dz = mix(4, 64, a)
        if i == 51:
            dy = 17
            dz = mix(4, 61, a)
        if rear:
            dy = -dy
        if arnold:
            w = 20 + 22 * sin(a * pi) + 6 * a
            if i == 480:
                w += 7 * (1 - a)
            dy = mix(26, 3, a)
        if i == 829:
            dy = mix(23, 5, a)
            w = 28
        if i in (582, 583):
            w = mix(31, 46 if i == 582 else 36, a)
            dz = mix(4, 60 if i == 582 else 63, a)
        if bradford:
            dy = 19 * cos(pi * t)
            dz = 4 + 36 * sin(pi * t)
        if i == 184:
            dz = -21 * (1 - a)
            dy = 19 + 46 * a
        h = sh + v(s * (w - 21.35), dy, dz)
        pole = sh + v(s * (32 if bar else 55), -4, -59)
        if i == 184:
            pole = sh + v(31 * s, -62, -41)
        if arnold:
            pole = sh + v(s * (8 + 49 * a), 36 * (1 - a), -50)
        axis = arc(-X, s * Y, 180 * a) if arnold else Y if i == 829 else X
        if i == 329:
            r = min(t / 0.58, 1)
            press = max(0, (t - 0.58) / 0.42)
            elbow = sh + 31.7 * arc(s * X, Z, 78 * press)
            h = elbow + 34.7 * arc(-Z, Y, 180 * r)
            f.arm(s, h, elbow=elbow, axis=X)
        else:
            f.arm(s, h, pole, axis=axis, palm=Y)
        if cable:
            anchor = v(76 * s, -19, 8)
            pulley(f, anchor, Y)
            handle(f, h, anchor, X)
        elif i == 725:
            handle(f, h, f.legs[s][2] + 10 * Y - 6 * Z, X, True)
        elif kb:
            f.kettlebell(h, axis, unit(-Z - Y - 0.48 * s * X))
        elif not bar:
            f.dumbbell(h, axis)
    if bar:
        c = h - X * w
        f.barbell(c, length=176, r=16 if i in (184, 254, 804) else 20)
        if i == 51:
            smith(f, c, 186)
    return f


@moves(7, 40, 41, 42, 43, 213, 274, 276, 394, 625, 726, 762, 824, 831, 902)
def holds_and_shrugs(i, p, t):
    pinch = i in (625, 824)
    rear = i in (213, 762, 831)
    static = i in (7, 625, 824, 394, 831, 902)
    f = stand(yaw=131 if rear else 32, elev=16 if static else 8)
    trap = i == 42
    side = i in (7, 41, 42, 625, 726, 824)
    for s in SIDES:
        rise = 0.6 * t if static else 7 * t
        sh = f.shoulder(s) + Z * rise
        w = 34 if side else 26
        dy = 0 if side else -17 if rear else 19
        axis = Y if side else X
        h = sh + v((32 if trap else w) * s - 21.35 * s, dy, -64 if side else -62)
        if i == 274:
            h += 8 * Y + 3 * Z
        if i in (394, 831):
            h += v(0, (-1 if rear else 1) * 7 * t, 6 * t)
        if i == 276:
            h = sh + v(s * 2, 22, -9)
            anchor = v(s * 23, 36, 184)
            post(f, anchor)
            f.box(sh + 12 * Z, (16, 27, 11), "pad")
            f.rod(sh + 12 * Z, sh + 12 * Z + 36 * Y, 4)
            f.rod(h - 7 * Z, h + 21 * Z, 2.1, "rubber")
            axis = Z
        palm = Y if i == 394 else -Y if rear else -s * X if side else Y
        if i == 902:
            palm = arc(Y, Z, s * 58 * sin(4 * pi * p))
            if s == -1:
                f.hand_directions = {}
            f.hand_directions[s] = arc(-Z, Y, 13 + s * 40 * sin(4 * pi * p))
        if i in (394, 831):
            palm = arc(palm, Z, 62 * t)
        f.arm(s, h, sh + v(s * 31, -44, -21), axis=axis, palm=palm, open=i == 726)
        if pinch:
            z = 13 + 3 * (1 - t)
            f.plate(h - z * Z, X, 16, 4, "night")
            if i == 625:
                f.plate(h - z * Z + 4 * s * X, X, 16, 4, "blue")
        if i in (7, 41):
            f.dumbbell(h, Y)
    c = h - h[0] * X
    if i == 274:
        cablebar(f, c, v(0, 84, 8), w)
    elif i in (40, 42, 43, 213, 394, 762, 831, 902):
        f.barbell(
            c, length=173, kind="trap" if trap else "straight", r=14 if static else 21
        )
        if i in (43, 762):
            smith(f, c, 147)
        if i == 902:
            # A bright marker makes the shaft's alternating rotation readable.
            for s in SIDES:
                rim = c + s * 63.9 * X
                f.rod(rim, rim + arc(Z, Y, 280 * t) * 12, 1.1, "ice")
    return f


@moves(14, 24, 47, 48, 190, 256, 263, 323, 466, 739, 758, 805)
def standing_fly(i, p, t):
    reverse = i in (47, 48, 190, 758)
    press = i in (256, 805)
    band = i in (47, 190, 323)
    split = 22 if i in (14, 24, 323, 739, 805) else 0
    if i == 256:
        f = seat(yaw=39, back=True)
    elif i == 466:
        f = stand(24 * (1 - t), 62 + 32 * t, 33, 13, 22)
    else:
        f = stand(
            0 if reverse else 9,
            88 if split or i == 758 else 94,
            143 if reverse else 34,
            13,
            16,
            split,
        )
    if i == 758:
        anchor = sled(f, 162 - 44 * t)
    if i == 190:
        anchor = v(0, 112, 151)
        post(f, anchor)
    for s in SIDES:
        sh = f.shoulder(s)
        if i == 739 and s < 0:
            loose(f, s)
            continue
        a = t if reverse or i == 466 else 1 - t
        angle = -14 + 100 * a
        if i in (14, 323, 739):
            angle = -28 + 114 * a
        direction = arc(Y, s * X, angle)
        h = sh + direction * 61
        if i in (14, 323, 739):
            h = sh + arc(direction, -Z, 27 * t) * 61 + s * 4 * Y * t
        if i == 24:
            h = sh + arc(arc(s * X, Y, 103 * t), Z, -59 + 69 * t) * 62
        if i == 263:
            h = sh + arc(s * X, -Z, 87 * t) * 62 + 6 * Y
        if i == 758:
            h = sh + arc(direction, -Z, 31 * (1 - t)) * 62
        if press:
            h = sh + v(s * (15 - 25 * t), 17 + 46 * t, -7 + 6 * t)
        if i == 47:
            h = sh + arc(Y, s * X, -6 + 92 * t) * 65
        if i == 466:
            h = sh + arc(Y, s * X, -10 + 96 * t) * 64
        pole = sh + v(s * 42, -32, -53)
        axis = Z if press else Y if i == 466 else unit(np.cross(h - sh, Z))
        f.arm(s, h, pole, axis=axis)
        if i == 47:
            if s == 1:
                f.rod(h, f.arms[-1][-1], 1.3, "band")
        elif i == 466:
            f.dumbbell(h, axis)
        else:
            if i not in (190, 758):
                anchor = v(
                    s * (-89 if i == 48 else 103),
                    78 if i == 48 else -43 if i != 263 else 0,
                    12
                    if i == 24
                    else 188
                    if i in (14, 263, 739)
                    else 108
                    if i == 256
                    else 146,
                )
                if band:
                    post(f, anchor)
                else:
                    pulley(f, anchor, Y)
            handle(f, h, anchor, axis, band)
    return f


@moves(19, 53, 150, 285, 468, 748)
def plate(i, p, t):
    f = stand(yaw=37 if i != 285 else 13, elev=17, stance=23 if i == 748 else 15)
    center = f.shoulder(0)
    axis = Y
    grip = X
    span = 15
    if i == 150:
        # A continuous loop in each direction keeps the near edge clear of the head.
        alpha = 2 * pi * wave(p)
        axis = cos(alpha) * Y + sin(alpha) * X
        grip = cos(alpha) * X - sin(alpha) * Y
        center = center + axis * 29 + Z * (18 - 12 * cos(alpha))
        span = 12
        f.duration = 5
    elif i in (19, 468):
        center = center + Y * ((26 + 36 * t) if i == 19 else 23 + 6 * t) - 8 * Z
        axis = X
        span = 4 if i == 19 else 2
    elif i == 285:
        center = center + Y * 63
        grip = arc(X, Z, 78 * sin(2 * pi * p))
    else:
        axis = arc(-Z, Y, 19 + (78 if i == 53 else 93) * t)
        center = center + axis * (61 if i == 748 else 64)
        if i == 748:
            span = 7
    for s in SIDES:
        hand = center + s * grip * span
        pole = f.shoulder(s) + v(s * 41, -27, -46)
        if i == 150:
            pole = f.shoulder(s) + v(s * 55, 30, 17)
        if i in (53, 748):
            pole = f.shoulder(s) + v(s * 33, -48, -16)
        f.arm(
            s,
            hand,
            pole,
            axis=Z if i == 19 else axis,
            palm=-s * grip,
            open=i in (19, 468),
        )
    if i == 748:
        f.dumbbell(center - 11 * Z, Z)
    elif i != 468:
        f.plate(center, axis, span + 1 if i != 19 else 13, 4, "blue")
    return f


@moves(45, 231, 232, 362, 364, 548, 550, 666, 667, 695)
def rear_fly(i, p, t):
    single = i in (362, 548)
    supported = i in (362, 364, 548, 550, 666, 667)
    if supported:
        flat = i in (548, 550)
        f = bench(
            0 if flat else 15 if i in (362, 364) else 32,
            130,
            27,
            prone=True,
            high=flat,
            flatlegs=flat,
            clearance=9 if i in (362, 364) else 0,
        )
    elif i == 695:
        f = seat(64, 142, 24)
    else:
        f = stand(68, 86, 124, 21)
    if i == 231:
        pt = f.shoulder(0) + f.up * 21 + f.front * 13
        f.box(pt, (34, 24, 7), "pad")
        post(f, pt - Z * 4)
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            f.arm(s, f.hip + v(-17, 15, -18), sh + v(-39, -28, -36), axis=Y)
            continue
        angle = (-15 if i == 232 else 6) * (1 - t) + 88 * t
        h = sh + arc(f.front if i in (666, 667) else -Z, s * X, angle) * 61 + 3 * Y
        axis = arc(X, Y, s * 90 * t) if i == 667 else Y
        f.arm(s, h, sh + v(s * 48, -35, 16), axis=axis)
        if i == 232:
            anchor = v(-88 * s, 32, 9)
            pulley(f, anchor, Y)
            handle(f, h, anchor)
        else:
            f.dumbbell(h, axis)
    return f


@moves(
    56,
    58,
    59,
    176,
    272,
    325,
    368,
    370,
    372,
    409,
    412,
    417,
    595,
    632,
    719,
    731,
    769,
    773,
    811,
    812,
    814,
    846,
    876,
    877,
    878,
)
def shoulder_raise(i, p, t):
    cable = i in (56, 272, 409, 877)
    single = i in (56, 368, 595, 769)
    upright = i in (58, 368, 370, 769, 773, 812, 876, 877, 878)
    front = i in (409, 412, 417, 811, 814, 846) or i == 176 and p < 0.5
    if i in (272, 719):
        f = seat(yaw=31)
    elif i in (412, 846):
        f = bench(37, 54, 23, prone=i == 846)
    else:
        f = stand(yaw=54 if front else 29, lean=0.26 if i == 595 else 0)
    if i == 176:
        t = wave(2 * p)
        f.yaw = 42
        f.duration = 4.5
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            if i == 595:
                anchor = v(-54, 0, 122)
                post(f, anchor)
                f.arm(s, anchor, sh - 47 * Y, axis=Z)
            else:
                loose(f, s)
            continue
        axis = Y
        pole = sh + v(38 * s, -39, -17)
        if upright:
            w = 27 if i in (368, 370, 812) else 21 if i == 769 else 17
            h = sh + v(s * (w - 21.35), 18, -62 + 64 * t)
            pole = sh + v(65 * s, -15, 34)
            axis = X
        elif front:
            angle = 14 + (160 if i in (811, 814) else 78) * t
            if i == 412:
                angle = 71 + 45 * t
            if i == 846:
                angle = 108 * t
            h = sh + 65 * arc(-Z, Y, angle)
            axis = X
            w = 21.35
        else:
            a = t
            sweep = 0
            if i == 731:
                a = min(1.0, t * 3, (1 - t) * 3)
                sweep = max(0.0, min(1.0, (t - 1 / 3) * 3))
            if i == 325:
                a = 0.97 + 0.025 * t
            start = arc(-Z, Y, 8) if i != 56 else arc(-Z, -s * X, 21)
            out = arc(s * X, Y, 90 * sweep + 35 * (i == 372))
            h = sh + arc(start, out, 8 + 80 * a) * 63
            axis = arc(Y, s * X, 90 * sweep + 40 * (i == 372))
            if i == 56:
                h += Y * 19
            elif i == 272:
                h += Y * 11
        if i == 176:
            low = sh + v(s * 10, 12, -62)
            h = (
                low
                + 63 * arc(-Z, Y if front else s * X, 90 * t)
                + 63 * Z
                - (low - sh + 63 * Z) * t
            )
            axis = arc(Y, s * X, 90 * t) if front else Y
        f.arm(s, h, pole, axis=axis)
        if i in (56, 59, 272):
            anchor = v(-s * (59 if i == 56 else 67), 31 if i == 272 else 15, 8)
            if i == 59:
                anchor = f.legs[s][2] + 8 * Y - 6 * Z
            else:
                pulley(f, anchor, Y)
            handle(f, h, anchor, Y, i == 59)
        elif i == 878:
            handle(f, h, f.legs[s][2] + 10 * Y - 6 * Z, X, True)
        elif i not in (58, 409, 769, 773, 814, 846, 876, 877):
            f.dumbbell(h, axis)
    if i in (58, 769, 773, 814, 846, 876):
        center = h - X * w
        f.barbell(
            center,
            length=132 if i == 58 else 164,
            r=13 if i in (58, 846) else 16,
            kind="ez" if i == 58 else "straight",
        )
        if i in (769, 773):
            smith(f, center, 172)
    elif cable and i in (409, 877):
        cablebar(f, h - X * w, v(0, -38 if i == 409 else 49, 8), w)
    return f


@moves(
    4,
    60,
    61,
    63,
    75,
    148,
    173,
    202,
    258,
    313,
    315,
    318,
    322,
    353,
    355,
    369,
    398,
    454,
    455,
    535,
    537,
    546,
    551,
    609,
    662,
    664,
    671,
    701,
    702,
    786,
    819,
    825,
    895,
)
def curl(i, p, t):
    bar = i in (60, 61, 75, 202, 313, 315, 318, 353, 546, 662, 786, 895)
    high = i in (148, 609)
    cable = i in (4, 258, 535, 537, 664, 825)
    alternate = i in (173, 322, 355)
    hammer = i in (258, 322, 454)
    reverse = i in (75, 662, 664, 671)
    inner = i in (455, 702, 819)
    incline = i in (63, 173, 398, 454, 455)
    prone = i in (202, 369, 546, 786)
    if incline:
        f = bench(53, 45, 11)
    elif prone:
        f = bench(
            0 if i == 546 else 46,
            57,
            20,
            prone=True,
            high=i == 546,
            flatlegs=i == 546,
            slot=i == 546,
        )
    elif i in (535, 537, 551):
        f = bench(0, 53, 31, floor=i == 535, flatlegs=i == 535, neck=i == 537)
        if i == 537:
            f.yaw, f.elevation = 240, 24
    elif i in (701, 702):
        f = seat(yaw=39)
    else:
        f = stand(yaw=23 if high or i == 322 else 51)
    if alternate:
        f.duration = 4.5
    for s in SIDES:
        sh = f.shoulder(s)
        a = alternating(p, s) if alternate else t
        if i == 825 and s < 0:
            loose(f, s)
            continue
        w = (
            13
            if i in (258, 313, 315, 318, 537)
            else 35
            if i == 895
            else 11
            if i == 671
            else 21
        )
        if not bar and not cable and i != 671:
            w = 31
        if i == 825:
            w = 26
        dx = s * (w - 21.35)
        # Keep the upper arm planted while the forearm follows its own circle.
        start = arc(-Z, Y, 12)
        plane = Y
        upper = arc(-Z, Y, 8)
        plane = arc(Y, s * X, 42 if inner else 0)
        if prone:
            start = -Z
            upper = -Z
        if incline or i in (701, 702):
            upper = -Z
            start = arc(-Z, plane, 7)
        if i == 551:
            upper = arc(Y, -Z, 27)
            start = upper
        if i == 535:
            upper = arc(Y, Z, 12)
            start = upper
        if i == 537:
            upper = Z
            start = Z
        elbow = sh + s * X * (w - 21.35) + upper * sqrt(31.7**2 - dx**2)
        theta = 9 + 115 * a
        if i in (535, 551):
            direction = arc(Y, Z, (19 if i == 535 else -21) + 110 * a)
        elif i == 537:
            direction = arc(Z, -Y, 8 + 107 * a)
        elif high:
            elbow = sh + s * X * 31.7
            direction = arc(s * X, Z, 6 + 126 * a)
        elif i == 322:
            elbow = sh + unit(v(s * (11 - 15 * a), 13 + 10 * a, -32)) * 31.7
            direction = arc(-Z, unit(Y - s * 1.22 * X), 16 + 109 * a)
        else:
            direction = arc(start, plane, theta - 8 if not prone else theta)
            if i == 4 or i == 664:
                direction = arc(-Z, Y, 35 + 96 * a)
        h = elbow + 34.7 * unit(direction)
        if i == 353:
            h = sh + v(dx, 17, -63 + 58 * t)
            elbow = None
        if high:
            axis = Y
        elif i in (173, 355):
            axis = arc(Y, s * X, 90 * a)
        elif hammer:
            axis = unit(np.cross(s * X, direction))
        elif inner:
            axis = arc(X, -s * Y, 42)
        else:
            axis = X
        palm = unit(np.cross(direction, -X)) if not hammer else -s * X
        if reverse:
            palm = -palm
        f.arm(s, h, sh - 67 * Y - 11 * Z, elbow=elbow, axis=axis, palm=palm)
        if high:
            anchor = v(119 * s, 6, 186 if i == 148 else 172)
            pulley(f, anchor, Y)
            handle(f, h, anchor, Y)
        elif i == 825:
            anchor = v(24, 78, 9)
            pulley(f, anchor)
            handle(f, h, anchor, X)
        elif not (bar or cable or i == 671):
            f.dumbbell(h + (-3 * s * X if i == 398 else 0), axis)
    c = h - w * X
    if bar:
        ez = i in (61, 75, 313, 315, 786)
        f.barbell(c, length=128 if ez else 157, r=15, kind="ez" if ez else "straight")
        if i == 313:
            for s in SIDES:
                f.rod(f.legs[s][2] + 8 * Y - 6 * Z, c + X * s * 32, 1.3, "band")
    elif i == 671:
        f.plate(c - 10 * Z, Y, 16, 5, "blue")
    elif cable and i != 825:
        anchor = v(0, -95, 165) if i == 537 else v(0, 102 if i == 535 else 76, 12)
        cablebar(f, c, anchor, w, rope=i == 258)
    return f


@moves(64, 65, 66, 267, 554, 555, 599, 636, 663, 700, 807, 826, 868, 906)
def preacher(i, p, t):
    standing = i in (807, 826)
    single = i in (65, 599, 807, 826)
    concentration = i in (65, 700, 807)
    machine_grip = i in (66, 554, 555)
    if standing:
        f = stand(61 if i == 807 else 22, 83 if i == 807 else 91, 51, 19, 23)
    else:
        f = seat(
            34 if concentration else 10,
            yaw=52,
            elev=21,
            stance=35 if concentration else 19,
        )
    if i == 555:
        t = 1 - t
    if i == 906:
        t = 1 - t
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            if i == 826:
                f.arm(s, sh + v(7, 22, -24), sh - 43 * Y, axis=X)
            else:
                f.arm(s, f.legs[s][1] + 9 * Z, sh + v(-42, -15, -24), palm=-Z)
            continue
        if concentration:
            dx = (11 if i == 700 else 13) - 21.35
            elbow = sh + unit(v(dx * s, 6, -29)) * 31.7
            direction = arc(-Z, Y, 28 + 111 * t)
            if i == 65 or i == 807:
                direction = arc(-Z, unit(Y - s * X * 0.57), 11 + 118 * t)
        else:
            arm = arc(-Z, Y, 34 if i == 66 else 52)
            elbow = sh + 31.7 * arm
            direction = arc(-Z, Y, (41 if i == 66 else 53) + 96 * t)
        h = elbow + direction * 34.7
        axis = (
            arc(X, Y, s * 180 * (0.5 + 0.5 * np.tanh(6 * sin(2 * pi * p))))
            if i == 906
            else Y
            if i == 636
            else X
        )
        palm = unit(np.cross(direction, -X))
        if i == 663:
            palm = -palm
        f.arm(s, h, elbow=elbow, axis=axis, palm=palm)
        if machine_grip:
            pivot = elbow + s * 12 * X
            machine(f, pivot, h + 12 * s * X, s, X)
        elif i not in (64, 267, 663, 700):
            f.dumbbell(h, axis)
    if not concentration:
        pad = f.shoulder(0) + arm * 32 - unit(Y + Z) * 8
        f.box(pad, (59, 7, 23), "pad", up=-arm, front=Y + Z)
        post(f, pad - 6 * Z)
    c = h - X * h[0]
    if i in (64, 663, 700):
        f.barbell(c, length=132, kind="ez" if i == 64 else "straight", r=14)
    elif i == 267:
        cablebar(f, c, v(0, 102, 12), h[0])
    return f


@moves(67, 266, 669, 864, 865)
def pushdown(i, p, t):
    one = i == 266
    rope = i == 864
    f = stand(9, 92, 55, 14)
    for s in SIDES:
        sh = f.shoulder(s)
        if one and s < 0:
            loose(f, s)
            continue
        elbow = sh + 31.7 * arc(-Z, Y, 7)
        w = 24 if one else 10 + 16 * t if rope else 13 if i == 865 else 18
        dx = w - 21.35
        h = elbow + arc(Y, -Z, -13 + 92 * t) * sqrt(34.7**2 - dx**2) + s * X * dx
        axis = Y if rope else X
        palm = unit(np.cross(X, h - elbow)) * (-1 if i not in (669, 266) else 1)
        f.arm(s, h, elbow=elbow, axis=axis, palm=palm)
    anchor = v(24 if one else 0, 68, 198)
    if one:
        pulley(f, anchor)
        handle(f, h, anchor, X)
    else:
        cablebar(f, h - X * w, anchor, w, rope=rope, vee=i == 865)
    return f


@moves(
    69,
    199,
    261,
    265,
    289,
    337,
    338,
    378,
    449,
    472,
    528,
    538,
    539,
    541,
    553,
    601,
    602,
    857,
)
def skullcrusher(i, p, t):
    slope = -16 if i in (337, 338) else 31 if i in (261, 449) else 0
    f = bench(slope, 47 if i == 857 else 61, 24, neck=i == 539)
    single = i in (601, 602)
    dumb = i in (337, 378, 541, 601, 602, 857)
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            f.arm(s, sh + v(-9, 57, 9), sh + v(-41, 22, -16))
            continue
        width = 25 if dumb or i == 289 else 12 if i in (528, 538, 539) else 17
        tilt = (
            23 if i in (538, 528) else 11 if i in (69, 265) else -16 if i == 539 else 0
        )
        if i == 261:
            tilt = 42
        delta = width - 21.35
        elbow = sh + arc(Z, -Y, tilt) * sqrt(31.7**2 - delta**2) + s * X * delta
        angle = tilt + (113 if dumb else 102) * (1 - t)
        h = elbow + arc(Z, -Y, angle) * 34.7
        pole = sh + v(45 * s, 38, 5)
        if i == 857:
            elbow = sh + arc(Z, s * X, 52 * (1 - t)) * 31.7
            h = elbow + arc(Z, -s * X, 70 * (1 - t)) * 34.7
        if i == 472:
            h = sh + v(s * delta, -7, 22 + 43 * t)
            pole = sh + v(s * 16, 51, 32)
            elbow = None
        axis = Y if i in (337, 541, 528) else X
        if i == 857:
            axis = arc(X, s * Z, 88 * (1 - t))
        f.arm(s, h, pole, elbow=elbow, axis=axis, palm=-Y if i == 602 else Y)
        if dumb:
            f.dumbbell(h, axis)
        elif i == 289:
            f.rod(h - 7 * X, h + 7 * X, 1.7, "rubber")
            chain(f, h + 7 * s * X)
        elif i == 199:
            anchor = v(s * 24, -104, 6)
            post(f, anchor)
            handle(f, h, anchor, X, True)
    c = h - X * width
    if i in (261, 265, 528):
        cablebar(f, c, v(0, -132, 158 if i == 261 else 12), width, rope=i == 528)
    elif not dumb and i not in (199, 289):
        ez = i in (69, 338, 539)
        f.barbell(c, length=132 if ez else 149, r=14, kind="ez" if ez else "straight")
    return f


@moves(68, 72, 367, 500, 720, 757, 781, 823, 827, 828)
def overhead_extension(i, p, t):
    single = i in (367, 823, 827)
    shared = i in (72, 720)
    forward = i in (68, 500)
    if i == 500:
        f = kneel(78, 61)
        f.box(v(0, 80, 53), (87, 42, 9), "pad")
        post(f, v(0, 80, 49))
    elif i in (367, 720):
        f = seat(yaw=55, back=True)
    else:
        f = stand(
            32 if i == 68 else 7,
            83 if i == 68 else 93,
            57,
            11,
            15,
            23 if i == 68 else 0,
        )
    if i == 757:
        anchor = sled(f, -146 + 26 * t)
    if i == 781:
        t = wave(2 * p)
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            loose(f, s)
            continue
        w = 23 if single else 5 if shared else 11 if forward else 15
        tilt = 43 if i == 68 else 84 if i == 500 else -14 * (1 - t) if shared else 1
        elbow = sh + 31.7 * arc(Z, Y, tilt)
        dx = w - 21.35
        direction = arc(Z, Y, tilt - (99 if shared else 119) * (1 - t))
        h = elbow + s * X * dx + direction * sqrt(34.7**2 - dx**2)
        axis = Y if i in (68, 757) else direction if shared else X
        f.arm(s, h, elbow=elbow, axis=axis)
        if i in (367, 827):
            f.dumbbell(h, axis)
        elif i == 823:
            anchor = v(24, -74, 9)
            pulley(f, anchor)
            handle(f, h, anchor, X)
        elif i == 781:
            handle(f, h, v(s * 14, -19, 3), X, True)
        elif i == 757:
            handle(f, h, anchor, Y)
    c = h - X * w
    if shared:
        f.dumbbell(c - 9 * direction, direction)
    elif forward:
        cablebar(f, c, v(0, -95, 180 if i == 68 else 151), w, rope=i == 68)
    elif i == 828:
        f.barbell(c, length=142, r=15)
    return f


@moves(147, 694, 696, 801, 802)
def kickback(i, p, t):
    single = i in (147, 694, 801)
    seated = i in (694, 696)
    f = seat(57, 61, 17, stance=16) if seated else stand(66, 86, 61, 16, stance=17)
    for s in SIDES:
        sh = f.shoulder(s)
        if single and s < 0:
            if i == 147:
                h = sh - 61 * Z
                f.box(h - 7 * Z, (32, 41, 7), "pad")
                post(f, h - 9 * Z)
                f.arm(s, h, sh - 42 * Y, palm=-Z, open=True)
            else:
                f.arm(
                    s, f.legs[s][1] + 9 * Z, sh + v(-47, -21, -16), palm=-Z, open=True
                )
            continue
        elbow = sh + v(s * 10, -30, -2)
        direction = arc(-Z, -Y, -4 + 90 * t)
        h = elbow + 34.7 * direction
        axis = arc(Y, -Z, -4 + 90 * t)
        f.arm(s, h, elbow=elbow, axis=axis)
        f.dumbbell(h, axis)
    return f


@moves(74, 275, 616, 617, 618, 703, 704, 713, 714, 717, 718, 721, 900, 901)
def wrists(i, p, t):
    bar = i in (74, 617, 717, 718)
    down = i in (616, 617, 703, 713, 718)
    one = i in (713, 714)
    cable = i in (275, 721)
    over = i in (74, 616, 617, 618)
    if i in (900, 901):
        f = stand(yaw=36 if i == 900 else 45, elev=17)
    elif over:
        f = kneel(54, 58)
        f.box(v(0, 55, 40), (72, 32, 8), "pad")
        for side in SIDES:
            post(f, v(side * 26, 55, 37), 6, 26)
    else:
        f = seat(34, 54, 23, stance=18)
    f.hand_directions = {}
    for s in SIDES:
        sh = f.shoulder(s)
        if one and s < 0:
            f.arm(s, f.legs[s][1] + 9 * Z, sh + v(-23, -17, -35), palm=-Z)
            continue
        if i == 900:
            elbow = sh + s * X * 31.7
            a = 2 * pi * p
            direction = arc(s * X, Y * cos(a) + Z * sin(a), 44)
            h = elbow + s * X * 28.5 + direction * 6.2
            f.hand_directions[s] = direction
            f.arm(s, h, elbow=elbow, palm=-Z)
            continue
        if i == 901:
            elbow = sh + 31.7 * Y
            direction = arc(Y, Z, s * 32 * sin(4 * pi * p))
            h = elbow + 34 * Y
        else:
            elbow = sh + arc(-Z, Y, 12 if over else -8) * 31.7
            if i == 275:
                elbow = sh + unit(elbow - sh - s * X * 6) * 31.7
            direction = arc(Y, Z, -41 + 85 * t)
            h = elbow + 28.5 * Y + direction * 6.2
        f.hand_directions[s] = direction
        f.arm(s, h, elbow=elbow, axis=X, palm=-Z if down or i == 901 else Z)
        if not bar and not cable and i != 901:
            f.dumbbell(h)
    c = h - X * h[0]
    if i == 901:
        f.rod(c - 29 * X, c + 29 * X, 2.4, "rubber")
        weight = c - Z * (106 - 67 * t)
        f.rod(c, weight, 0.97, "cable")
        f.plate(weight, Z, 15, 7, "blue")
    elif cable:
        cablebar(f, c, v(0, 103, 8), h[0])
    elif bar:
        f.barbell(c, length=119, r=12)
    return f


@moves(262, 363, 365, 389, 390, 391, 464, 577)
def rotator(i, p, t):
    if i == 363:
        f = bench(0, 47, 24, prone=True, flatlegs=True)
        f.arm(-1, v(-7, 69, 48), v(-51, 54, 41), palm=-Z)
        elbow = f.shoulder(1) + X * 31.7
        h = elbow + 34.7 * arc(-Z, Y, 86 * t)
        f.arm(1, h, elbow=elbow, axis=X)
        f.dumbbell(h, X)
    elif i in (365, 389, 577):
        angle = 27 if i == 577 else 0
        up = arc(-Y, Z, angle)
        f = Frame(v(0, 0, 66), up, -X, -53, 24)
        if i == 389:
            f.yaw, f.elevation = 140, 40
            f.poster = 0.22
        mid = f.hip - f.x * 24
        length = 96 if i == 577 else 182
        pt = mid + 26 * up if i == 577 else mid - 8 * up
        f.box(pt, (34, length, 8), "pad", f.x, -up)
        for s in SIDES:
            post(f, pt + s * (length * 0.5 - 15) * up - 4 * Z)
            if i == 577:
                f.leg(s, v(s * 12, 56 + s * 6, 8), v(-48, 39, 48), foot=-X)
            else:
                f.leg(s, f.socket(s) - up * 85.5, -X * 49, foot=-X, sole=up)
        f.arm(-1, f.hip + up * 70 - f.x * 10 - X * 5, f.shoulder(-1) - X * 49, palm=Z)
        sh = f.shoulder(1)
        if i == 577:
            h = sh + arc(-X, Z, 86 * t) * 62
            f.arm(1, h, sh + Y * 38, axis=Y)
        else:
            elbow = sh - up * 31.7
            h = elbow + arc(-X, Z, 80 * t) * 34.7
            f.arm(1, h, elbow=elbow, axis=Y)
        f.dumbbell(h, Y)
    else:
        internal = i in (262, 464)
        band = i in (390, 464)
        f = stand(yaw=23, elev=26)
        loose(f, -1)
        elbow = f.shoulder(1) + v(3, 4, -31.3)
        h = elbow + 34.7 * arc(Y, X, -48 + 104 * (1 - t if internal else t))
        anchor = v(94 if internal else -81, 27, elbow[2])
        f.arm(1, h, elbow=elbow, axis=Z)
        if band:
            post(f, anchor)
        else:
            pulley(f, anchor, Y)
        handle(f, h, anchor, Z, band)
    return f


@moves(542, 543, 712)
def neck(i, p, t):
    seated = i == 712
    prone = i == 542
    f = (
        seat(46, 57, 15, stance=29)
        if seated
        else bench(0, 62, 18, prone=prone, flatlegs=True, neck=True)
    )
    angle = (-12 + 38 * t) if seated or prone else (10 - 32 * t)
    head = arc(f.up, f.front, angle)
    face = arc(f.front, -f.up, angle)
    f.head(head, face)
    skull = f.hip + 61 * f.up + head * 13
    if seated:
        f.disc(skull, head, 11, 5, "rubber")
        weight = skull - 63 * Z
        f.plate(weight, X, 15, 6, "blue")
        for s in SIDES:
            f.rod(skull + s * 9 * X, weight + s * 3 * X, 1.3, "metal")
            f.arm(
                s,
                f.legs[s][1] + 10 * Z,
                f.shoulder(s) + v(39 * s, -37, -20),
                palm=-Z,
                open=True,
            )
    else:
        center = skull + face * (-13 if prone else 13)
        f.plate(center, face, 13, 4, "blue")
        for s in SIDES:
            h = center + s * X * 12
            f.arm(s, h, f.shoulder(s) + s * X * 53, axis=head)
    return f


@moves(740)
def jammer(i, p, t):
    f = stand(11, 80 + 9 * t, 54, 12, 22, 17)
    anchor = v(26, 184, 5)
    direction = arc(-Y, Z, 39 + 14 * t)
    h = anchor + 219 * direction
    post(f, anchor)
    f.rod(anchor, h + 9 * direction, 2.15)
    f.plate(h - direction * 31, direction, 18, 8, "blue")
    f.arm(1, h, f.shoulder(1) + v(32, -40, -23), axis=direction)
    loose(f, -1)
    return f


IDS = frozenset(MOVES)
