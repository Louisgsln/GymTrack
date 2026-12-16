"""Seated, supported and floor variants with joint-mounted levers and pads."""

from math import cos, sin, sqrt, tau

from lower_base import (
    SIDES,
    at,
    back_bar,
    bench,
    clasp,
    hanging,
    lean,
    load,
    pillar,
    standing_leg,
)
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

BRIDGE = {90, 93, 96, 194, 204, 441, 619, 622, 626, 750, 767, 768}
CALF = {113, 114, 115, 116, 211, 279, 280, 345, 374, 678, 771, 799, 808}
PRESS = {99, 100, 277, 278, 547, 565, 566}
SEAT = {94, 101, 111, 117, 691, 746}
POSTERIOR = {110, 112, 420, 421, 568, 654}
STANDING = {92, 181, 193, 198, 259, 413, 439, 440, 495, 513, 732, 821}
IDS = BRIDGE | CALF | PRESS | SEAT | POSTERIOR | STANDING


def bridge(i, p):
    t = wave(p)
    if i == 619:
        t = at(p, (0, 0), (0.18, 0.17), (0.28, 0.17), (0.56, 1), (0.89, 0.17), (1, 0))
    raised = i in (90, 96, 622)
    ball = i in (194, 622)
    if i in (767, 768, 626):
        base = 41 if i == 767 else 0
        hip = v(0, 0, base + 11 + (14 * t if i == 767 else 0))
        sh = v(0, -53, base + 12)
        f = Frame(hip, sh - hip, Z, yaw=65)
        if i == 767:
            bench(f, -29, 41, 38, 116)
        if i == 626:
            for s in SIDES:
                a = v(12 * s, 85 - (48 * t if s == 1 else 0), 10)
                f.leg(s, a, a + 65 * Z, foot=Z, sole=-Y)
                f.box(a - 9 * Z, (18, 23, 2), "band")
        else:
            ankle = v(0, 12, hip[2] + (84 if i == 767 else 84 - 41 * t))
            load(f, ankle + 10 * Z - 4 * Y, i, r=17)
            for s in SIDES:
                f.leg(s, ankle + 15 * s * X, ankle - 75 * Y, foot=-Y, sole=-Z)
        for s in SIDES:
            hand = v(s * 27, 8, base + 5)
            f.arm(s, hand, hand + s * X * 40, palm=-Z, open=True)
        return f

    support = 39 if raised else 0
    if i == 622:
        support = 49
    h = mix(16, 54, t) if raised else mix(11, 37, t)
    if i == 194:
        h = mix(32, 43, t)
    sh = v(0, -53, support + 12)
    hip = sh + v(0, sqrt(53.2**2 - (h - sh[2]) ** 2), h - sh[2])
    if i == 96:
        # Keep the Smith bar on a fixed vertical track as the torso pivots.
        hip[1] = -9 - 11 * (h - sh[2]) / 53.2
        sh[1] = hip[1] - sqrt(53.2**2 - (h - sh[2]) ** 2)
    # Separate the near plate from the hips throughout the bridge.
    f = Frame(
        hip,
        sh - hip,
        Z,
        yaw=55 if i in (90, 96, 204) else 70,
        elevation=7 if i in (90, 96, 204) else 14,
    )
    f.head(unit(f.up + Z * 0.38), Z)
    if i in (90, 96):
        bench(f, -53, 39, 100, 42)
    if i == 622:
        f.ball(v(0, -53, 24.5), 24.5)
    if i == 194:
        center = v(0, 72 - 23 * t, 26)
        f.ball(center, 26)
    for s in SIDES:
        ankle = v(s * 15, 42, 8)
        if i == 194:
            a = rad(t * 28)
            ankle = center + 34 * (cos(a) * Z - sin(a) * Y) + s * 11 * X
            f.leg(
                s, ankle, ankle + 62 * Z, foot=lean(7 + 58 * t), sole=lean(-83 + 58 * t)
            )
        elif s == 1 and i == 750:
            f.leg(
                s, f.socket(s) + 85 * lean(63 - 10 * t), ankle + 64 * Z, foot=Z, sole=-Y
            )
        else:
            f.leg(s, ankle, ankle + 72 * Z)
    if i in (90, 96, 204):
        bar = f.hip + 11 * f.front - 4 * f.up
        if i == 96:
            bar[1] = -5
        load(f, bar, i, r=21)
        f.disc(bar, X, 5, 39, "pad")
        for s in SIDES:
            f.arm(s, bar + 32 * s * X, bar + 52 * s * X + Z * 15, axis=X)
    elif i == 441:
        b = hip + 12 * Z
        f.rod(b - 14 * X, b + 14 * X, 1.3, "band")
        for s in SIDES:
            anchor = v(44 * s, -3, 10)
            f.dumbbell(anchor, Y)
            f.rod(anchor, b + 14 * s * X, 1.3, "band")
            f.arm(s, v(31 * s, 11, 5), v(47 * s, -30, 10), open=True, palm=-Z)
    elif ball and raised:
        clasp(f)
    else:
        for s in SIDES:
            f.arm(s, v(30 * s, 11, 5), v(45 * s, -29, 16), open=True, palm=-Z)
    return f


def calf(i, p):
    t = wave(p)
    seated = i in (114, 211, 374)
    single = i in (116, 279, 374)
    reverse = i == 771
    floor = i in (280, 678)
    angle = -16 + 53 * t
    if reverse:
        angle = 20 - 40 * t
    if floor:
        angle = 37 * t
    if i == 678:
        angle = at(p, (0, 0), (0.3, 39), (0.55, 0), (0.8, -19), (1, 0))
    h = 0 if floor else 11
    a = 0 if reverse or angle < 0 and floor else 17
    pivot = v(0, 44 if seated else 0, h) + a * Y
    ankle = pivot - a * lean(90 + angle) + 8 * lean(angle)
    if seated:
        hip = v(0, 0, 57)
    else:
        hip = v(0, 2 if reverse else 5, 85.5 + ankle[2])
    f = Frame(hip, lean(72 if i == 345 else 0), yaw=69, elevation=9, duration=2.3)
    for s in SIDES:
        foot = ankle + s * 12 * X
        if single and s == -1:
            if seated:
                standing_leg(f, s, 18, y=43)
            else:
                f.leg(s, v(-10, -21, 34), v(-10, 36, 49), foot=lean(125), sole=lean(35))
        elif seated:
            f.leg(
                s, foot, foot + 54 * Y + 62 * Z, foot=lean(90 + angle), sole=lean(angle)
            )
        else:
            f.leg(s, foot, foot + 68 * Y, foot=lean(90 + angle), sole=lean(angle))
    if i == 279:
        f.dumbbell(v(12, 17, 9.5), X)
    elif not floor:
        f.box(pivot - 5.5 * Z + (-5 if reverse else 5) * Y, (51, 21, h), "night")
        f.box(pivot - 1 * Z + (-5 if reverse else 5) * Y, (52, 22, 2), "pad")
    if seated:
        bench(f, 0, 47, 63, 38)
        k = f.legs[1][1] - 12 * X
        if i == 211:
            bar = k + 10 * Z - 7 * Y
            load(f, bar, i, r=17)
            for s in SIDES:
                f.arm(s, bar + s * 27 * X, f.shoulder(s) - 50 * Z, axis=X)
        if i == 374:
            b = k + 12 * X - 7 * Y + 24 * Z
            f.dumbbell(b, Z)
            f.arm(1, b + 8 * Z, f.shoulder(1) - 55 * Z)
            f.arm(-1, v(-25, 7, 48), v(-43, -31, 68))
        if i == 114:
            pad = k - 5 * Y + 13 * Z
            f.disc(pad, X, 6, 47, "pad")
            f.box(v(0, 31, 3), (10, 102, 6), "night")
            f.rod(v(0, -11, 31), pad, 3)
            for s in SIDES:
                hand = pad + 27 * s * X + 10 * Z
                f.rod(pad + 23 * s * X, hand, 2)
                f.arm(s, hand, f.shoulder(s) - 48 * Z, axis=Z)
                f.plate(pad + 37 * s * X, X, 14, 7)
        return f
    if i in (115, 678, 771, 799):
        back_bar(f, i)
    if i == 808:
        hanging(f)
    if i in (116, 279):
        pillar(f, -44, 27, 145)
        f.arm(-1, v(-44, 27, 132), v(-40, -19, 101))
    if i == 280:
        for s in SIDES:
            hand = f.shoulder(s) + s * 12 * X + 7 * Y + 10 * Z
            f.rod(pivot + s * 12 * X, hand, 1.1, "band")
            f.rod(hand - 6 * X, hand + 6 * X, 1.5, "rubber")
            f.arm(s, hand, f.shoulder(s) + s * 24 * X - 29 * Z, axis=X)
    if i in (345, 113):
        donkey = i == 345
        top = f.hip + (-6 * Y + 14 * Z if donkey else 63 * Z)
        pillar(f, 0, -36, 146 if donkey else 182)
        f.rod(top, top - 42 * Y, 3)
        f.rod(top - 29 * Y, top - 29 * Y - 58 * Z, 4, "night")
        f.disc(top - 25 * Y, X, 14, 26, "blue")
        for s in SIDES:
            a = top + s * 16 * X
            f.box(a, (21, 23, 11), "pad")
            hand = v(s * 23, 78, 78) if donkey else a + 28 * Y - 14 * Z
            if donkey:
                pillar(f, s * 23, 78, 78)
            else:
                f.rod(a, hand, 2)
            f.rod(hand - 7 * Y, hand + 7 * Y, 2, "rubber")
            f.arm(s, hand, hand - 21 * Y - 22 * Z, axis=Y)
    return f


def press(i, p):
    t = wave(p)
    hack = i in (100, 565)
    calf_only = i in (277, 278)
    horizontal = i in (277, 547)
    width = 8 if i in (565, 566) else 17
    distance = 84 if calf_only else 84 - 43 * t
    if hack:
        up = lean(-33)
        front = lean(57)
        a = v(0, 0, 34)
        hip = a + distance * up - 7 * front
        f = Frame(hip, up, front, yaw=59)
        sled = hip + 30 * up - 16 * front
        f.box(sled, (49, 10, 75), "pad", up, front)
        f.box(a - 12 * up + 5 * front, (78, 63, 8), "night", up, front)
        for s in SIDES:
            f.leg(
                s, a + s * width * X, a + front * 76 + s * 18 * X, foot=front, sole=up
            )
            pad = f.hip + 63 * up + s * 17 * X
            f.box(pad, (17, 32, 12), "pad", up, front)
            grip = pad + 22 * front - 8 * up
            f.rod(pad + 8 * front, grip, 2.4)
            f.arm(s, grip, pad - 44 * up + 24 * front)
            rail = a + 38 * s * X - 29 * front
            f.rod(rail, rail + 126 * up, 2.7)
            f.rod(rail, rail - Z * rail[2], 3.7, "night")
            f.rod(
                rail + 117 * up,
                rail + 117 * up - Z * (rail + 117 * up)[2],
                3.2,
                "night",
            )
            f.rod(sled, sled + s * 57 * X, 2.6)
            f.plate(sled + s * 49 * X, X, 19, 10, "blue")
    else:
        d = Y if horizontal else lean(45)
        u = Z if horizontal else lean(-45)
        hip = v(0, 0, 44)
        up = lean(-68) if i == 547 else u
        f = Frame(hip, up, d, yaw=69, elevation=14)
        f.box(hip + 27 * up - 16 * f.front, (47, 10, 79), "pad", up, f.front)
        f.box(hip - 15 * Z + 7 * Y, (47, 40, 9), "pad")
        f.box(v(0, 6, 14), (25, 33, 28), "night")
        angle = rad(-17 + 51 * t) if calf_only else 0
        foot = cos(angle) * u + sin(angle) * d
        sole = -cos(angle) * d + sin(angle) * u
        ankle = hip + d * distance
        sled = ankle + foot * 16 - sole * 8 + (24 if calf_only else -7) * u + 4 * d
        f.box(sled, (68, 8, 51), "night", u, d)
        for k in range(-2, 3):
            f.box(sled + 9 * k * u - 4.1 * d, (63, 1, 1.3), "metal", u, d)
        for s in SIDES:
            f.leg(
                s,
                ankle + s * width * X,
                ankle + u * 52 + s * 16 * X,
                foot=foot,
                sole=sole,
            )
            grip = hip + s * 29 * X + 11 * Y + 3 * Z
            f.rod(grip - 21 * Y, grip + 10 * Y, 2, "rubber")
            f.rod(grip - 19 * Y, hip - 7 * Z, 3)
            f.arm(s, grip, f.shoulder(s) - 19 * f.front - 32 * f.up, axis=Y)
            start = hip + 36 * s * X - 31 * u
            end = start + 121 * d
            f.rod(start, end, 2.7)
            f.rod(end, end - end[2] * Z, 3.8, "night")
            f.rod(start, start - start[2] * Z, 3.8, "night")
            wheel = sled + s * 36 * X
            f.rod(wheel, wheel - u * (31 + (sled - hip) @ u), 3)
            f.rod(wheel, wheel + s * 23 * X, 2.6)
            f.plate(wheel + s * 13 * X, X, 20, 10, "blue")
    return f


def seat(i, p):
    t = wave(p)
    open_legs = i in (94, 117)
    if i == 117:
        t = 1 - t
    if i in (111, 691):
        t = 1 - t
    hip = v(0, 0, 60)
    f = Frame(
        hip, lean(-10), yaw=26 if open_legs else 63, elevation=22 if open_legs else 13
    )
    bench(f, 4, 50, 45, 43 if open_legs else 56)
    f.box(hip + 25 * f.up - 16 * f.front, (43, 10, 68), "pad", f.up, f.front)
    if i == 691:
        pillar(f, 0, 137, 45)
    if i in (101, 111, 746):
        f.rod(v(39, 44, 3), v(39, 44, 60), 3, "night")
        f.disc(v(39, 44, 60), X, 8, 9, "metal")
        f.box(v(39, 19, 3), (8, 73, 6), "night")
    for s in SIDES:
        hand = hip + 28 * s * X + 8 * Y - 5 * Z
        f.rod(hand - 15 * Y, hand + 15 * Y, 2, "rubber")
        f.rod(hand - 12 * Y, hip - 9 * Z, 2)
        f.arm(s, hand, hand - 38 * Y, axis=Y)
        if open_legs:
            d = cos(rad(5 + 51 * t)) * Y + sin(rad(5 + 51 * t)) * s * X
            knee = f.socket(s) + 44 * d
            ankle = knee - 42.1 * Z
            f.leg(s, ankle, knee=knee, foot=d)
            normal = unit(s * X * d[1] - Y * abs(d[0]))
            pad = knee + (13 if i == 94 else -10) * normal - 4 * d
            f.disc(pad, Z, 6 if i == 94 else 4.1, 29, "pad")
            f.box(ankle - 10 * Z + 6 * d, (18, 24, 4), "night", Z, d)
            f.rod(pad, ankle - 10 * Z, 2.7)
            f.rod(ankle - 10 * Z, f.socket(s) - 52 * Z, 3, "night")
        else:
            active = i != 746 or s == 1
            theta = mix(-8, 88, t) if active else -24
            shin = lean(180 - theta)
            knee = f.socket(s) + 44 * Y
            a = knee + 42.1 * shin
            f.leg(s, a, knee=knee, foot=lean(90 - theta), sole=lean(-theta))
            if i == 691:
                f.rod(a, v(0, 137, 12), 1.1, "band")
                f.disc(a + 3 * Z, shin, 6, 5, "band")
            elif active and s == 1:
                roller = knee + 35 * shin + (11 if i != 111 else -11) * lean(90 - theta)
                if i != 746:
                    roller -= s * 9.5 * X
                f.disc(roller, X, 6, 19 if i == 746 else 48, "pad")
                f.rod(roller, v(39, roller[1], roller[2]), 2.2)
                f.rod(v(39, 44, 60), v(39, roller[1], roller[2]), 2.6, "night")
    if i == 111:
        f.disc(v(0, 31, 74), X, 6, 50, "pad")
        f.rod(v(-25, 31, 74), v(-25, 31, 38), 3)
    return f


def posterior(i, p):
    t = wave(p)
    if i in (112, 420, 568):
        h = {112: 7, 420: 86, 568: 53}[i]
        k = v(0, 0, h)
        u = lean((83 if i != 112 else 76) * (1 - t if i == 420 else t))
        f = Frame(k + 44 * u, u, yaw=68)
        if i == 112:
            f.box(v(0, -16, 1), (57, 74, 2), "pad")
        else:
            bench(f, -19, h - 7, 47, 62)
            pillar(f, 0, -58, h + 25)
            if i == 420:
                f.disc(k + 7 * Y - 12 * Z, X, 11, 45, "pad")
        f.disc(k - 42 * Y + 12 * Z, X, 6, 56, "rubber")
        for s in SIDES:
            a = k + 10 * s * X - 42 * Y + Z
            f.leg(s, a, knee=k + 10 * s * X, foot=-Y, sole=-Z)
            f.rod(k + 26 * s * X - 42 * Y + 12 * Z, v(26 * s, -42, 2), 2.6)
            if i == 112:
                hand = f.shoulder(s) + (29 + 9 * t) * f.front - 17 * u
                f.arm(s, hand, f.shoulder(s) - 35 * u, palm=-Z, open=True)
            else:
                f.arm(
                    s,
                    f.shoulder(-s) + 10 * f.front + 4 * s * X,
                    f.shoulder(s) + 22 * f.front - 31 * u,
                )
        return f

    if i == 110:
        f = Frame(v(0, 0, 63), Y, -Z, yaw=68, elevation=17)
        bench(f, 13, 51, 43, 112)
        shin = lean(-90 + 101 * t)
        for s in SIDES:
            k = f.socket(s) - 44 * Y
            a = k + 42.1 * shin
            f.leg(s, a, knee=k, foot=-lean(101 * t), sole=-shin)
            hand = v(s * 27, 65, 41)
            f.rod(hand - 30 * Y, hand + 9 * Y, 2, "rubber")
            f.rod(hand - 30 * Y, v(0, 35, 46), 2)
            f.arm(s, hand, v(s * 43, 18, 40), axis=Y)
        roller = v(0, -44, 63) + 34 * shin + 11 * lean(101 * t)
        f.disc(roller, X, 6, 46, "pad")
        f.rod(roller, roller + 33 * X, 2)
        f.rod(roller + 33 * X, v(33, -44, 63), 2.4, "night")
        f.rod(v(33, -44, 63), v(33, -44, 4), 2.9)
        f.disc(v(33, -44, 63), X, 7, 9, "night")
        return f

    f = Frame(v(0, 0, 51), lean(74), -Z, yaw=69)
    for s in SIDES:
        hand = v(s * 23, 56, 4)
        f.arm(s, hand, hand - 55 * Y, open=True, palm=-Z)
        turn = t if s == 1 else 0
        knee = f.socket(s) + 44 * lean(-180 + 90 * turn)
        angle = (-90 + 90 * turn) if i == 421 else (-90 + 12 * turn)
        f.leg(
            s,
            knee + 42.1 * lean(angle),
            knee=knee,
            foot=lean(angle - 5 - 85 * turn),
            sole=lean(angle + 85 - 85 * turn),
        )
    f.box(v(0, 8, 0.7), (58, 139, 1.4), "pad")
    return f


def standing(i, p):
    t = wave(p)
    if i == 193:
        a = rad(8) * sin(tau * p)
        n = cos(a) * Z + sin(a) * X
        center = 14 * Z
        f = Frame(center + 91 * Z - 5 * sin(tau * p) * X, unit(Z + sin(a) * X), yaw=27)
        f.ball(v(0, 0, 6), (10, 10, 7), "rubber")
        f.disc(center, n, 33, 4, "wood")
        for s in SIDES:
            foot = center + 10 * n + 20 * s * (X * cos(a) - Z * sin(a))
            f.leg(s, foot, foot + 58 * Y, sole=n)
            f.arm(s, f.shoulder(s) + s * 64 * X - s * sin(tau * p) * 11 * Z, open=True)
        return f
    if i == 495:
        a = tau * p
        f = Frame(v(0, -12, 84 + 4 * cos(a)), lean(19), yaw=31)
        for s in SIDES:
            f.leg(s, v(s * 6, 0, 8), v(s * 7 + 27 * sin(a), 44, 44))
            f.arm(
                s,
                f.hip + s * 16 * X + 9 * Z + 7 * Y,
                f.shoulder(s) - 20 * Y + s * 24 * X,
            )
        return f
    side = i in (198, 259, 732)
    tilt = 35 if i == 821 else 22 if i == 92 else 8 if i in (439, 513) else 0
    f = Frame(
        v(0, -4, 93.5), lean(tilt), yaw=32 if side or i == 181 else 70, duration=2.5
    )
    standing_leg(f, -1, 10)
    start = f.socket(1)
    if i in (92, 439):
        a = 183 + 44 * t
        ankle = start + 83 * lean(a)
        f.leg(1, ankle, start + 45 * Y, foot=lean(a - 90), sole=lean(a - 180))
    elif i in (513, 821):
        k = start - 44 * Z
        a = 180 + 104 * t
        ankle = k + 42.1 * lean(a)
        f.leg(1, ankle, knee=k, foot=lean(a - 90), sole=lean(a - 180))
        if i == 821:
            roller = k + 34 * lean(a) - 10 * lean(a - 90)
            f.disc(roller, X, 6, 22, "pad")
            f.disc(k + 10 * Y, X, 6, 21, "pad")
            f.rod(k + 23 * X, roller + 23 * X, 2.4, "night")
            f.rod(roller, roller + 23 * X, 2.6)
            f.rod(k + 23 * X, v(32, 0, 1), 3.1)
    elif side:
        theta = rad(
            40 - 58 * t if i == 259 else -16 + 58 * t if i == 732 else 4 + 44 * t
        )
        ankle = start + unit(sin(theta) * X - cos(theta) * Z + 0.17 * Y) * 85
        f.leg(1, ankle, start + 55 * Y, foot=Y, sole=unit(start - ankle))
    elif i == 181:
        a = tau * p
        ankle = v(14, 17, 19)
        f.leg(
            1,
            ankle,
            ankle + 45 * Y,
            foot=unit(Y + 0.52 * sin(a) * X + 0.53 * cos(a) * Z),
            sole=unit(Z - 0.53 * cos(a) * Y),
        )
    elif i == 440:
        k = start + 44 * lean(177 - 90 * t)
        ankle = k - 42.1 * Z
        f.leg(1, ankle, knee=k)
    elif i == 413:
        ankle = start + 85 * lean(176 - 86 * t)
        f.leg(
            1,
            ankle,
            start + 55 * Y + 55 * Z,
            foot=lean(86 - 86 * t),
            sole=lean(-4 - 86 * t),
        )
    if i in (92, 439, 513, 821):
        y = 73 if i in (92, 821) else 57
        pillar(f, 0, y, 151)
        f.rod(v(-32, y, 127), v(32, y, 127), 2.3)
        for s in SIDES:
            f.arm(s, v(s * 22, y, 127), v(s * 35, 21, 92), axis=X)
    elif side or i == 181:
        d = 1 if i == 259 else -1
        pillar(f, 67 * d, 13, 139)
        f.arm(d, v(67 * d, 13, 126), v(d * 55, -18, 111))
    if i in (92, 439, 440, 198, 259):
        cable = i in (92, 259)
        x, y = {
            92: (0, 73),
            439: (0, 57),
            440: (7, -74),
            198: (-67, 13),
            259: (67, 13),
        }[i]
        anchor = v(x, y, 11)
        if i == 440:
            pillar(f, x, y, 72)
        f.disc(ankle + 4 * Z, Z, 6, 7, "pad")
        f.rod(
            ankle + 4 * Z, anchor, 0.8 if cable else 1.15, "cable" if cable else "band"
        )
        if cable:
            f.disc(anchor, X if i == 92 else Y, 9, 7, "metal")
            f.box(anchor + 29 * Z - 12 * X, (15, 12, 53), "night")
            for k in range(6):
                f.box(anchor - 12 * X + (5 + 7 * k) * Z, (17, 14, 4), "metal")
    return f


def make(i, p):
    if i in BRIDGE:
        return bridge(i, p)
    if i in CALF:
        return calf(i, p)
    if i in PRESS:
        return press(i, p)
    if i in SEAT:
        return seat(i, p)
    if i in POSTERIOR:
        return posterior(i, p)
    if i in STANDING:
        return standing(i, p)
    raise KeyError(i)
