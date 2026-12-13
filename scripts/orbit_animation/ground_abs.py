"""Abdominal flexion, lateral support, anti-rotation and loaded rotation."""

from math import asin, degrees, pi, sin, sqrt

from ground_core import (
    SIDES,
    alternate,
    arc,
    back,
    behind,
    bench,
    cross_arms,
    hug,
    line,
    partner,
    pulley,
    reach,
    rest,
    seated,
    side_wave,
    step,
    straight,
    upright,
    weight,
)
from rig import Frame, X, Y, Z, mix, unit, v, wave

CRUNCH = {
    84,
    156,
    157,
    165,
    172,
    245,
    321,
    326,
    327,
    328,
    334,
    339,
    382,
    386,
    407,
    474,
    570,
    608,
    637,
    752,
    867,
    888,
}
SUPINE = {81, 82, 230, 247, 268, 319, 340, 396, 397, 473, 514, 665, 689, 705, 860}
SIDE = {85, 95, 118, 135, 571, 730}
ROTATION = {86, 87, 88, 214, 270, 375, 560, 576, 615, 686, 693, 806, 820, 861}
PULLEY = {78, 83, 271, 499, 833}
IDS = CRUNCH | SUPINE | SIDE | ROTATION | PULLEY


def recline(hip, a, r=0, bend=0, yaw=57, elevation=19, duration=3.1):
    up = arc(bend, arc(a, -Y, Z), X)
    f = Frame(
        hip,
        up,
        arc(r, arc(a, Z, Y), X),
        yaw=yaw,
        elevation=elevation,
        duration=duration,
    )
    f.head(arc(11, f.up, f.front), arc(11, f.front, -f.up))
    return f


def anchor(f, c, w=24):
    f.disc(c, X, 6, 2 * w, "pad")
    for s in SIDES:
        f.rod(c + s * X * w, v(s * w, c[1], 1), 2)


def decline(f, hip, flat=False):
    a = 0 if flat else 18
    bench(f, hip - 32 * arc(a) - 13 * arc(a + 90), 40, 130, a)
    pad = hip + v(0, 39, 20 if flat else 30)
    stop = pad + v(0, 29, -26)
    f.rod(hip + v(0, 20, -13), pad, 3)
    f.rod(pad, stop, 3)
    f.disc(pad, X, 8, 39, "pad")
    f.disc(stop, X, 7, 40, "rubber")
    for s in SIDES:
        f.leg(
            s,
            stop + s * X * 10 - Z * 8 - Y * 10,
            pad + 20 * Z,
            foot=Y + 0.4 * Z,
            sole=Z,
        )


def crunch(i, p):
    t, u = wave(p), alternate(p)
    hip = v(0, 0, 13)
    rack_move = i in (156, 334, 339, 637, 888)
    roll = bend = 0
    a = 1 + 26 * t
    if i in (165, 474, 752, 608):
        a = {165: 18, 608: 9}.get(i, 1) + (71 if i == 165 else 76) * t
    if i in (157, 321):
        roll = 41 * u
        a = 17 + 14 * u * u if i == 157 else 3 + 32 * u * u
    if i == 382:
        roll = -36 * t
        a = 3 + 25 * t
    if i == 570:
        roll = -39 * u
        a = 3 + 39 * u * u
    if i == 407:
        a = 1 + 64 * t
    if i == 172:
        a = 23 + 8 * u * u
        bend = 26 * u
    if rack_move:
        hip = v(0, 0, 64)
        a = -16 + ({334: 33, 339: 53, 637: 84}.get(i, 89)) * t
        if i == 637:
            a = 1 + 79 * t
        if i == 339:
            roll = 39 * t
    if i == 386:
        hip = v(0, 0, 59)
        a = 2 + 37 * t
    if i == 245:
        hip = v(0, 0, 23)
        a = 10 + 28 * step(t, 0, 0.4)
        bend = 21 * sin(2 * pi * p) * step(t, 0.34, 0.57)
    f = recline(
        hip,
        a,
        roll,
        bend,
        yaw=22 if i in (157, 172, 321, 382, 570) else 59,
        elevation=41 if i in (157, 172, 321, 382, 339, 570) else 18,
        duration=3.9 if i in (157, 172, 321, 245) else 3,
    )
    f.curve = -min(5, max(0, a * 0.16))
    if rack_move:
        decline(f, hip, i == 637)
    if i == 386:
        f.ball(v(0, -26, 26), 26)
    if i == 245:
        for level in range(2, 27, 2):
            radius = 31 * sqrt(1 - ((level - 2) / 25) ** 2)
            f.disc(v(0, -25, level), Z, radius, 2.4, "blue")
        f.disc(v(0, -25, 2), Z, 32, 4)
    if i == 327:
        f.ball(v(0, 34, 25), 25)
    if i in (165, 608, 752):
        anchor(f, v(0, 56, 17))
    if i == 570:
        bench(f, v(0, 40, 49), 35, 61, across=True)
    if i == 474:
        partner(f, v(0, 104, 43), [v(13, 50, 14), v(-13, 50, 14)], -Y, 66)
    for s in SIDES:
        root = hip + s * 9.5 * X
        if i == 157:
            m = 0.5 + s * u * 0.5
            back(f, s, 10 + 111 * m, 7 + 99 * m, root=root)
        elif i == 321:
            m = side_wave(p, s)
            f.leg(
                s,
                v(s * 11, 52 - 36 * m, 8 + 38 * m),
                hip + 50 * Z,
                hip=root,
                foot=arc(39 * m),
                sole=arc(90 + 39 * m),
            )
        elif i == 382 and s == -1:
            f.leg(
                s,
                v(11, 26, 52),
                hip - X * 62 + Z * 24,
                hip=root,
                foot=X + 0.3 * Z,
                sole=-Y,
            )
        elif i == 407:
            f.leg(
                s,
                v(s * 5, 42, 9),
                hip + s * X * 62 + 7 * Z,
                foot=Y,
                sole=s * X * 0.85 + Z * 0.15,
            )
        elif i == 327:
            back(f, s, 87, 87, root=root)
        elif i == 867:
            f.leg(
                s,
                v(-s * 4, 42, 57 + s * 4),
                root + Z * 45,
                hip=root,
                foot=Y + 0.5 * Z,
                sole=Z,
            )
        elif i == 570:
            back(f, s, 90, 90, root=root)
        elif i == 386:
            f.leg(s, v(s * 22, 49, 8), hip + Y * 40 + 31 * Z, hip=root)
        elif not rack_move:
            w = 31 if i in (172, 245) else 12
            y = 33 if i == 172 else 54
            f.leg(s, v(s * w, y, 8), hip + Z * 71 + X * s * 11, hip=root)
        if i in (84, 608, 637, 867, 474):
            continue
        if i == 326:
            straight(f, s, f.up + 0.14 * f.front - 0.28 * s * X, open=True)
        elif i == 172:
            target = v(s * 37, 28, 8)
            straight(f, s, target - f.shoulder(s) + s * X * 17 * (1 - s * u), open=True)
        elif i == 245:
            start = pulley(f, v(s * 49, -93, 13))
            h = f.shoulder(s) + 65 * unit(
                Y + 0.12 * Z - s * 0.14 * X + X * bend * 0.009
            )
            line(f, start, h)
            f.arm(s, h, axis=X)
        elif i == 888:
            h = f.hip + 47 * f.up + 15 * f.front + s * f.x * 17
            f.arm(s, h, hip + 42 * s * X, axis=f.x)
            line(f, v(s * 22, -67, 6), h, "band", 1)
        elif i == 570:
            h = hip + 65 * f.up + 10 * s * f.x
            amount = step(s * u, 0.01, 0.69)
            h = mix(v(s * 47, -14, 4), h, amount) + Z * 21 * sin(pi * amount)
            f.arm(
                s,
                reach(f.shoulder(s), h),
                f.shoulder(s) + X * s * 58 - Y * 7 + Z * 8,
                open=True,
            )
        elif i == 339 and s == 1:
            rest(f, s, 45)
        else:
            behind(f, s, 40 if i in (157, 321, 339, 382, 570) else 4)
    if i == 84:
        hug(f)
    if i in (867, 474):
        cross_arms(f)
    if i in (608, 637):
        c = mix(f.hip + 39 * f.up + 20 * f.front, f.hip + 53 * f.up + 65 * Z, t)
        if i == 608:
            hug(f, c, Z)
        else:
            f.barbell(c, X, 146, 14)
            for s in SIDES:
                f.arm(s, c + s * 31 * X, hip + s * 56 * X, axis=X)
    return f


def supine(i, p):
    t, u = wave(p), alternate(p)
    h = 43 if i in (396, 397, 705) else 0
    hip = v(0, 0, 13 + h)
    a = 1
    if i == 82:
        a = 14 + 2 * t
    if i in (230, 247, 268, 319, 340, 665):
        lift = 20 * step(t, 0.52, 1)
        hip += lift * Z - 7 * t * Y
        a = -degrees(asin(lift / 53.2))
        if i == 319:
            a += 49 * t
        if i == 340:
            hip += Z * 43
            a += 16
    if i in (473, 705, 860):
        a = {473: 2 + 61 * t, 705: 40 + 25 * t, 860: 1 + 34 * t}[i]
    f = recline(
        hip,
        a,
        yaw=45 if i in (81, 689) else 65,
        elevation=28 if i in (81, 689) else 14,
        duration=4.4 if i == 81 else 3,
    )
    if i in (82, 319, 473, 705, 860):
        f.curve = -3
    if h:
        bench(f, v(0, -41, h), 38, 103)
    if i == 340:
        bench(f, v(0, -30, 51), 40, 130, -16)
        f.rod(v(-27, -82, 76), v(27, -82, 76), 2)
    if i == 268:
        a0 = pulley(f, v(0, 115, 40))
    for s in SIDES:
        if i == 81:
            l, r = side_wave(p, s), side_wave(p, -s)
            back(f, s, 90 - 82 * l, 90 - 89 * l)
            straight(f, s, arc(90 + 86 * r), open=True)
            continue
        if i == 82:
            back(f, s, 12 + 2 * t)
            straight(f, s, f.up + 0.04 * f.front, open=True)
            continue
        if i in (230, 268, 340, 665):
            a0_leg = 53 if i == 230 else 3 if i == 340 else 89
            b0 = 0 if i == 340 else 103 if i == 230 else 90
            _, _, ankle = back(f, s, a0_leg + (130 - a0_leg) * t, b0 + (92 - b0) * t)
            if i == 268:
                f.disc(ankle, Y, 6, 7, "band")
                line(f, a0, ankle)
                behind(f, s)
                continue
            if i == 340:
                f.arm(s, v(s * 21, -82, 76), hip + 50 * s * X + 30 * Z, axis=X)
                continue
        elif i == 247:
            back(
                f,
                s,
                1 + 114 * step(t, 0, 0.65) - 25 * step(t, 0.65, 1),
                90 * sin(pi * t) ** 2,
            )
        elif i in (319, 473, 860):
            if i == 319:
                back(f, s, 3 + 112 * t, 99 * t)
            elif i == 473:
                back(f, s, 3 + 62 * t)
            else:
                back(f, s, 88)
            direction = 90 - 35 * t if i == 860 else 176 - 156 * t
            straight(f, s, arc(direction), open=True)
            continue
        elif i in (396, 514, 705):
            start = -14 if i == 705 else 4
            back(f, s, start + (109 - start) * t, 102 * t)
        elif i == 397:
            back(f, s, -6 + 92 * t)
        elif i == 689:
            back(f, s, 22 + 20 * s * u, 5)
        if i == 705:
            f.arm(s, v(s * 19, -24, 44), f.hip - 45 * Y + 32 * s * X, open=True)
        elif h:
            f.arm(s, v(s * 20, 3, h), f.hip - 24 * Y + 53 * s * X, open=True)
        else:
            rest(f, s)
    return f


def side(i, p):
    t = wave(p)
    if i in (85, 118):
        high = i == 118
        ankle_z = 47 if high else 12
        a = degrees(asin((58 - ankle_z) / 139))
        hip = v(0, 0, ankle_z) + 85.9 * arc(a)
        f = Frame(hip, arc(a), X, yaw=62, elevation=16, duration=3.8)
        f.curve = 0.6 * t
        if high:
            bench(f, v(0, 8, 50), 39, 70, across=True)
        for s in SIDES:
            target = f.socket(s) - 85.9 * arc(a)
            if high and s == -1:
                target += v(0, 5, -12 + 5 * t)
            f.leg(s, target, f.hip + 48 * X, foot=X, sole=Y)
            if s == -1:
                elbow = f.shoulder(s) - Z * 31.7
                f.arm(s, elbow + 34.7 * X, elbow=elbow, palm=-Z, open=True)
            elif high:
                f.arm(s, hip + 20 * Z + 7 * X, hip + 54 * Z + 15 * Y)
            else:
                straight(f, s, arc(2 * t, Z, X), open=True)
        return f
    hip = v(0, 0, 19)
    a = 5 + ({571: 28, 730: 32}.get(i, 1)) * t
    r = 86 * t if i == 135 else 0
    f = Frame(
        hip,
        arc(a),
        arc(r, X, arc(a + 90)),
        yaw=52 if i != 135 else 20,
        elevation=23 if i != 135 else 51,
        duration=3.9,
    )
    if i == 135:
        f.head(f.up, arc(113 * t, X, arc(a + 90)))
    for s in SIDES:
        root = hip + s * Z * 9.5
        if i == 95:
            ankle = v(4, -63, 14 + s * 5)
            pole = hip + 64 * X + Z * (47 * t if s == 1 else 0)
            f.leg(s, ankle, pole, hip=root, foot=-Y, sole=X)
        elif i in (135, 571):
            phi = 79 if i == 135 else 28
            k = root + 44 * arc(phi, -Y, X)
            f.leg(s, k + 42 * arc(phi - 86, -Y, X), knee=k, hip=root, foot=-Y, sole=X)
        else:
            f.leg(
                s,
                root + 86 * arc(43 * t if s == 1 else 0, -Y, Z),
                hip=root,
                foot=X,
                sole=Y,
            )
        if i == 135:
            sh = f.shoulder(s)
            h = v(68 + 16 * t, 57, 9)
            if s == 1:
                h = sh + 66 * arc(-33 + 228 * t, X, Z)
            f.arm(s, reach(sh, h), sh - 40 * Y, palm=Z if s < 0 else -Z, open=True)
        elif s == -1:
            straight(f, s, Y + 0.03 * Z, open=True)
        elif i == 95:
            f.arm(s, hip + 21 * Z + 6 * X, hip + Y * 27 + 50 * Z, open=True)
        else:
            behind(f, s, 22)
    if i == 95:
        sides = [mix(f.legs[s][0], f.legs[s][1], 0.82) for s in SIDES]
        for x in (-1, 1):
            f.rod(
                sides[0] + x * X * 8 - 6 * Z, sides[1] + x * X * 8 + 6 * Z, 2.4, "band"
            )
        for s, c in zip(SIDES, sides):
            f.rod(c + 8 * X + 6 * s * Z, c - 8 * X + 6 * s * Z, 2.25, "band")
    return f


def rotation(i, p):
    t, u = wave(p), alternate(p)
    if i in (88, 686, 270):
        ball = i == 270
        hip = v(0, 0, 66 if ball else 14)
        f = recline(
            hip,
            1 if ball else 48,
            66 * t if ball else 58 * u,
            yaw=34,
            elevation=24,
            duration=3.6,
        )
        c = hip + f.up * (48 if ball else 13) + f.front * (59 if ball else 42)
        if ball:
            f.ball(v(0, -39, 26), 26)
            line(f, pulley(f, v(-104, -35, 115), Y), c)
        if i == 88:
            weight(f, c, f.front, 15)
        if i == 686:
            anchor(f, v(0, 53, 17))
        for s in SIDES:
            f.leg(
                s,
                v(s * 19, 53, 8 if i != 88 else 25),
                hip + Y * 38 + Z * 49,
                hip=hip + s * 9.5 * X,
            )
            f.arm(s, c + s * f.x * (14 if i == 88 else 4), hip + s * X * 47, axis=f.up)
        return f
    lean = {214: 27 * u, 375: 27 * t - 12, 576: -28 * t, 820: 32 * t}.get(i, 0)
    twist = {
        86: -59 + 117 * t,
        806: -57 + 111 * t,
        615: 54 * step(t, 0.4, 1),
        560: 50 * u,
        693: 52 * u,
        861: 52 * u,
    }.get(i, 0)
    hip = v(0, 0, 55 if i == 693 else 92)
    up = arc(lean, Z, X)
    f = Frame(
        hip,
        up,
        arc(twist, Y, arc(lean, X, -Z)),
        yaw=27 if i != 576 else 18,
        elevation=20 if i in (693, 861) else 9,
        duration=3.6,
    )
    if i == 693:
        bench(f, v(0, -20, 42), 40, 84)
    if i in (214, 693):
        c = hip + f.up * 53 - f.front * 11
        f.barbell(c, f.x, 158, 0)
    if i in (86, 87, 615, 806):
        pul = pulley(f, v(-116, 12, {86: 197, 806: 14}.get(i, 145)), Y)
        level = 43 - 82 * t if i == 86 else -42 + 82 * t if i == 806 else 0
        reach_d = (
            60 if i in (86, 806) else 22 + 40 * step(t, 0, 0.39 if i == 615 else 1)
        )
        c = hip + f.up * 51 + arc(level, f.front, Z) * reach_d
        line(f, pul, c)
        f.rod(c - 8 * f.x, c + 8 * f.x, 1.7, "rubber")
    if i == 861:
        c = hip + 51 * Z + 61 * f.front
        f.ball(c, 28)
    for s in SIDES:
        if i == 693:
            seated(f, s)
        else:
            f.leg(
                s,
                v(19 * s, 0, 8),
                hip + 49 * Y + s * 22 * X,
                hip=hip + s * 9.5 * X,
                foot=Y + 0.15 * s * X,
            )
        if i in (214, 693):
            f.arm(s, c + f.x * s * 45, hip + s * f.x * 47 - f.front * 12, axis=f.x)
        elif i == 375 and s == 1:
            h = f.shoulder(s) - Z * 64 + X * 11
            f.dumbbell(h, Y)
            f.arm(s, h, axis=Y)
        elif i == 576 and s == -1:
            h = f.shoulder(s) + f.up * 23 + f.x * s * 19
            line(f, pulley(f, v(-98, 0, 207), Y), h)
            f.arm(s, h, f.shoulder(s) - X * 39 - Z * 48, axis=Y)
        elif i == 820 and s == -1:
            behind(f, s, 36)
        elif i in (375, 560, 576, 820):
            f.arm(s, hip + 17 * X * s + 6 * Y + 10 * Z, hip + 53 * s * X - 15 * Y)
        elif i == 861:
            f.arm(s, c + 27 * s * f.x, hip + X * 52 * s, palm=-s * f.x, open=True)
        else:
            f.arm(s, c + 4 * s * f.x, hip + 43 * s * f.x, axis=f.x)
    return f


def cable(i, p):
    t, u = wave(p), alternate(p)
    kneel = i in (78, 499)
    seated_move = i in (83, 271)
    if i == 499:
        t = u * u
    tilt = 27 + 52 * t if kneel else 3 + 50 * t
    hip = v(0, -11 if kneel else 0, 49 if kneel else 55 if seated_move else 90)
    f = Frame(
        hip,
        upright(tilt),
        arc(28 * u if i == 499 else 0, arc(-tilt), X),
        yaw=59 if i != 499 else 32,
        elevation=19,
        duration=4.2 if i == 499 else 3.2,
    )
    f.curve = -6 * t
    f.head(arc(11 + 18 * t, f.up, f.front), arc(11 + 18 * t, f.front, -f.up))
    if seated_move:
        bench(f, v(0, -4, 42), 41, 60)
    if i == 83:
        f.box(v(0, -31, 68), (39, 15, 114), "pad")
        f.box(v(0, -16, 75), (39, 9, 47), "night")
        c = hip + 39 * f.up + 18 * f.front
        f.disc(c, X, 8, 48, "pad")
        f.disc(v(0, 53, 24), X, 8, 46, "pad")
        f.rod(v(0, 53, 24), v(0, 14, 9), 3)
    else:
        pul = pulley(f, v(102 * 0, 104 if kneel else -75, 179 if kneel else 202))
        apex = (
            hip + 84 * f.up + 15 * f.front if kneel else hip + 56 * f.up - 12 * f.front
        )
        line(f, pul, apex)
        f.ball(apex, 3, "metal")
    for s in SIDES:
        if kneel:
            knee = v(s * 11, 0, 7)
            f.leg(s, knee - 42 * Y, knee=knee, foot=-Y, sole=Z, hip=hip + s * X * 9.5)
        elif seated_move:
            seated(f, s)
        else:
            f.leg(s, v(s * 15, 0, 8), hip + 48 * Y)
        if i == 83:
            h = c + f.x * 24 * s + 18 * f.up
            f.rod(c + f.x * 24 * s, h + f.up * 7, 2)
            f.rod(c + f.x * 24 * s, hip + f.x * 24 * s, 3)
            f.disc(hip + 27 * s * X, X, 7, 5, "blue")
            f.arm(s, h, hip + f.front * 38 + s * f.x * 25, axis=f.up)
        else:
            h = (
                hip
                + f.up * (64 if kneel else 48)
                + f.x * s * 15
                + f.front * (10 if kneel else 13)
            )
            f.rod(apex, h, 1.6, "rubber")
            f.ball(h, 3, "night")
            f.arm(s, h, hip + f.front * 52 + s * f.x * 27, axis=apex - h)
    return f


def make(i, p):
    if i in CRUNCH:
        return crunch(i, p)
    if i in SUPINE:
        return supine(i, p)
    if i in SIDE:
        return side(i, p)
    if i in ROTATION:
        return rotation(i, p)
    return cable(i, p)
