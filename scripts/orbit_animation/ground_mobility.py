"""Active mobility drills and standing, kneeling and chair stretches."""

from math import cos, pi, sin, sqrt

import numpy as np
from ground_core import (
    SIDES,
    alternate,
    arc,
    behind,
    bench,
    chair,
    line,
    partner,
    reach,
    roller,
    seated,
    side_wave,
    step,
    straight,
    upright,
)
from rig import Frame, X, Y, Z, mix, unit, v, wave

QUAD = {136, 138, 139, 140, 170, 287, 300, 301, 438, 501, 527, 684}
SHOULDER = {
    137,
    185,
    295,
    379,
    380,
    381,
    383,
    469,
    470,
    569,
    613,
    683,
    724,
    727,
    734,
    737,
    803,
    836,
    844,
    863,
    866,
    875,
    879,
}
LEGS = {281, 282, 562, 596, 813, 815, 816, 817, 818, 832, 834, 835}
CHAIR = {291, 292, 294, 402, 787}
IDS = QUAD | SHOULDER | LEGS | CHAIR


def quad(i, p):
    t, u = wave(p), alternate(p)
    if i == 136:
        # Keep the trailing knee and leading foot fixed as the hips move forward.
        hip = v(0, 10 + 17 * t, 7 + sqrt(44**2 - (10 + 17 * t) ** 2))
        f = Frame(hip, upright(-6 * t), arc(6 * t), yaw=57, elevation=17, duration=4)
        f.leg(-1, v(-10, -42, 7), knee=v(-10, 0, 7), foot=-Y, sole=Z)
        _, k, _ = f.leg(1, v(11, 63, 8), hip + Y * 38 + Z * 32)
        for s in SIDES:
            f.arm(
                s,
                hip + 17 * s * X + Z * 9 + Y * 5,
                hip + 48 * s * X - 18 * Y,
                open=True,
            )
        return f
    if i in (138, 684):
        stride = i == 684
        amt = t if stride else step(abs(u), 0, 0.57)
        rotation = (
            0
            if stride
            else (1 if u >= 0 else -1) * step(min(p % 0.5, 0.5 - p % 0.5), 0.071, 0.244)
        )
        hip = v(0, 5 * amt, 44 - 10 * amt)
        d = 13 - 9 * amt
        spine = arc(d)
        f = Frame(
            hip,
            spine,
            arc(80 * rotation, arc(d - 90), X),
            yaw=53,
            elevation=24,
            duration=4.8 if not stride else 3.8,
        )
        f.head(arc(12, f.up, -f.front), arc(12, f.front, f.up))
        for s in SIDES:
            root = hip + 9.5 * s * X
            phase = (1 if s == 1 else 0) if stride else step(u * s, 0, 0.57)
            ankle = mix(v(s * 11, -77, 18), v(s * 39, 54, 8), phase)
            if not stride:
                ankle += 11 * Z * sin(phase * pi)
            toe = arc(90 * phase, -Z, Y)
            f.leg(
                s,
                ankle,
                root + s * X * 37 + Y * 50 + Z * 14,
                foot=toe,
                sole=arc(90 * phase, Y, Z),
                hip=root,
            )
            h = v(s * 21, 67, 3)
            r = max(0, rotation * s)
            if r > 0:
                sh = f.shoulder(s)
                h = (
                    sh
                    + mix(h - sh, -Z * 65, step(r, 0, 0.48)) * cos(pi * r)
                    + s * X * 58 * sin(pi * r)
                )
                h = reach(sh, h)
            f.arm(
                s,
                h,
                f.shoulder(s) - 47 * Y + s * 22 * X,
                palm=-Z if r == 0 else f.front,
                open=True,
            )
        return f
    if i == 140:
        d = 48 - 38 * t
        hip = v(0, 0, 21)
        f = Frame(hip, arc(d), arc(d - 90), yaw=46, elevation=28, duration=4.2)
        f.leg(-1, v(-12, -84, 8), hip - 44 * Z, foot=-Y, sole=Z)
        f.leg(1, v(-15, 25, 8), hip + 60 * X + 51 * Y - Z * 16, foot=-X, sole=Z)
        for s in SIDES:
            f.arm(
                s,
                v(s * 34, 42 + 38 * t, 3),
                hip + s * 56 * X + 12 * Y,
                palm=-Z,
                open=True,
            )
        return f
    if i == 527:
        hip = v(0, -18 + 17 * t, 7 + sqrt(44**2 - (18 - 17 * t) ** 2))
        f = Frame(hip, upright(-50 - 10 * t), arc(50 + 10 * t), yaw=69, elevation=13)
        f.head(upright(-64 - 22 * t), arc(64 + 22 * t))
        f.curve = 4 * t
        for s in SIDES:
            k = v(s * 10, 0, 7)
            h = k - 41 * Y + 10 * Z
            f.leg(s, h, knee=k, foot=-Z - 0.6 * Y, sole=-Y)
            f.arm(
                s, h + 6 * Z + 5 * s * X, hip + X * 38 * s - 45 * Y, palm=-Z, open=True
            )
        return f
    a = 84
    d = 18
    if i in (139, 287):
        d = 18 - 3 * t
        a = 84 - 5 * t
    elif i == 301:
        a = 85 - 54 * t
        d = 18 - 32 * t
    elif i == 501:
        a = 82 - 23 * t
        d = 17 - 11 * t
    elif i == 300:
        d = 4 - 24 * t
    elif i == 170:
        a = 80 - 19 * t
        d = 13 - 4 * t
    hip = v(0, 0, 7) + 44 * arc(a, -Y, Z)
    f = Frame(
        hip,
        arc(d),
        arc(d - 90),
        yaw=73 if i in (139, 287, 301) else 47,
        elevation=17,
        duration=4,
    )
    if i in (139, 287):
        f.curve = (6 if i == 139 else 0) * (1 - t) - 9 * t
        f.head(arc(44 - 64 * t), arc(-46 - 64 * t))
    if i == 301:
        f.curve = -3 * t
        f.head(arc(d + 2), arc(d - 88))
    if i == 300:
        f.ball(v(47, 44, 24), 24)
    for s in SIDES:
        root = f.socket(s)
        k = v(s * 11, 0, 7)
        ankle = k - 42 * Y
        if s == 1 and i == 438:
            k = root + 44 * unit(
                v(0.79 + 0.47 * u, -0.31 + 0.52 * cos(2 * pi * p), -0.57 + 0.27 * u)
            )
            ankle = k + 42 * unit(-Y + 0.25 * Z - 0.21 * X)
        if s == 1 and i == 170:
            k = root + 44 * arc(-9 + 22 * t, -Y, Z)
            ankle = k + 42 * arc(136 + 13 * t, -Y, Z)
        f.leg(
            s,
            ankle,
            knee=k,
            foot=-Y if i != 170 or s == -1 else Z,
            sole=Z if i != 170 or s == -1 else Y,
        )
        if i == 170 and s == 1:
            f.arm(s, reach(f.shoulder(s), ankle), hip + X * 52 + 30 * Z)
            continue
        if i == 300 and s == 1:
            el = f.shoulder(s) + 31.7 * unit(v(50, 44, 52) - f.shoulder(s))
            f.arm(s, el + 34.7 * Y, elbow=el, palm=-Z, open=True)
            continue
        y = 52
        if i == 301:
            y = 56 + 19 * t - 11 * t * t
        if i == 501:
            y = 50
            f.fingers = {-1: -Y, 1: -Y}
        h = v(s * 23, y, 3)
        f.arm(
            s,
            reach(f.shoulder(s), h),
            hip + s * 40 * X - 19 * Y,
            palm=-Z,
            open=True,
            axis=-X * s if i == 501 else None,
        )
    return f


def shoulder(i, p):
    t, u = wave(p), alternate(p)
    d = 2 + 3 * t if i == 844 else 0
    f = Frame(
        v(0, 0, 94),
        upright(d),
        arc(-d),
        yaw=56
        if i in (137, 295, 379, 613, 683, 836, 875)
        else 143
        if i in (383, 569, 803)
        else 22,
        elevation=9,
        duration=4.1 if i in (137, 295, 683, 836) else 3.4,
    )
    origin = f.hip + f.up * 53.2
    if i in (137, 295, 683):
        w = 55 if i == 137 else 51
        angle = (
            -75 + 322 * t if i == 137 else -70 + 218 * t if i == 295 else 248 - 320 * t
        )
        center = origin + sqrt(66**2 - (w - 21.35) ** 2) * arc(angle)
        f.rod(
            center - (w + 8) * X,
            center + (w + 8) * X,
            1.3,
            "band" if i == 137 else "wood",
        )
        for s in SIDES:
            f.arm(s, center + s * X * w, origin + s * 60 * X - 33 * Z, axis=X)
        return f
    if i == 569:
        c = origin - 12 * Y + Z * (7 + t * 9)
        roller(f, c, X, 32, 5)
        f.rod(c - 32 * X, c + 32 * X, 1.6)
    if i == 734:
        f.head(arc(2 + t * 26, Z, -X), Y)
    if i in (727, 863):
        h = (
            v(-33 - 10 * t, 22 - 9 * t, 151 + 8 * t)
            if i == 727
            else v(-19 - 10 * t, 16 - 11 * t, 156 + 5 * t)
        )
        _, el, _ = f.arm(
            1, h, origin + 32 * Y + X * 4 - Z * (7 if i == 727 else 25), open=True
        )
        f.arm(
            -1,
            el + Y * 5 if i == 863 else mix(el, h, 0.24) + 4 * Y,
            origin - Z * 51 + 27 * Y,
            open=True,
        )
        return f
    if i == 737:
        h = f.hip + v(-8 - 16 * t, 18, 14 - 5 * t)
        f.arm(1, h, f.hip + 30 * X + 33 * Y, open=True)
        f.arm(-1, h + 6 * X + 3 * Z, f.hip - 45 * X + 11 * Y)
        return f
    if i == 866:
        h = origin + v(7, -13, 0)
        _, e, _ = f.arm(1, h, origin + (21 - 16 * t) * X + 51 * Z)
        f.arm(-1, e + 4 * Z, origin - 27 * X + 54 * Z, open=True)
        return f
    if i == 836:
        ends = []
        for s in SIDES:
            el = f.shoulder(s) + 31.7 * unit(Z - 0.24 * s * X)
            h = el + 34.7 * unit(arc(127 * t, Z, -Y) - 0.24 * s * X)
            f.arm(s, h, elbow=el, axis=X)
            ends.append(h)
        c = sum(ends) / 2
        pt = v(0, -52 - 19 * t, 167 - 37 * t)
        f.rod(ends[0], ends[1], 1.7, "ice")
        f.rod(c, pt, 2.1, "ice")
        partner(f, v(0, -94, 89), [pt - 4 * X, pt + 4 * X], Y, 6, False)
        return f
    if i == 844:
        f.waist = 1 - 0.16 * t
        f.curve = -2.3 * t
    for s in SIDES:
        sh = f.shoulder(s)
        if i == 185:
            straight(f, s, s * X + 0.27 * arc(360 * p), open=True)
        elif i == 379:
            straight(f, s, arc(-87 + 186 * t), open=True)
        elif i == 380:
            straight(f, s, arc(-14 + 116 * t, Y, s * X), open=True)
        elif i == 381:
            elbow = sh + 31.7 * unit(0.58 * s * X + arc(360 * p))
            h = elbow + 34.7 * unit(sh + 5 * Y - elbow)
            f.arm(s, h, elbow=elbow, open=True)
        elif i == 383:
            h = f.hip + 10 * Z + 7 * s * X - 12 * Y
            f.arm(s, h, sh + X * s * (42 - 37 * t) - Y * (12 + 36 * t), open=True)
        elif i == 469:
            # Hands move around the temples from the forehead to the occiput.
            c = origin + 18 * Z
            h = c + arc(180 * t, Y, s * X) * 12 + 3 * s * X
            f.arm(
                s,
                h,
                origin + s * 41 * X + Y * (30 - 60 * t) - 18 * Z,
                palm=c - h,
                open=True,
            )
        elif i == 470:
            h = origin + 17 * Z + X * s * (14 + 12 * max(0, -s * u))
            f.arm(s, h, origin + X * s * 49 - 14 * Z, palm=-s * X, open=True)
        elif i == 569:
            f.arm(s, c + s * X * 24, origin + 48 * s * X + Y * 25, axis=X)
        elif i in (613, 879):
            h = (
                origin
                + s * X * 4
                + arc(72 + 20 * t if i == 613 else 80 + 21 * t) * (51 + 12 * t)
            )
            f.arm(
                s,
                h,
                origin + 51 * Z + s * 31 * X,
                palm=Z if i == 613 else -X * s,
                open=True,
            )
        elif i == 724:
            sh += arc(360 * p) * 5
            f.arm(s, sh + s * X * 8 - 65 * Z + 4 * Y, shoulder=sh, open=True)
        elif i == 734 and s == -1:
            h = origin + 31 * arc(2 + 26 * t, Z, -X)
            f.arm(s, h, origin - 53 * X + Z * 9, palm=-Z, open=True)
        elif i == 803:
            h = origin + 4 * s * X + 63 * arc(-105 - 39 * t)
            f.arm(s, h, origin + s * 26 * X - 30 * Y, open=True, palm=-Z)
        elif i == 844:
            f.arm(s, f.hip + 17 * X * s + 9 * Z + 5 * Y, origin + 42 * s * X - 21 * Y)
        elif i == 875:
            f.curve = -4 * t
            h = origin + 4 * s * X + Y * (51 + 12 * t) + Z * (1 + 3 * t)
            f.arm(s, h, origin + 38 * s * X - 21 * Z, palm=Y, open=True)
    return f


def legs(i, p):
    t, u = wave(p), alternate(p)
    if i == 562:
        # Successive swing, high knee, heel contact, push-off and heel recovery.
        hip = v(0, 0, 94 + 3 * wave(2 * p))
        f = Frame(hip, upright(9), arc(-9), yaw=69, elevation=9, duration=1.65)
        for s in SIDES:
            q = (p + 0.25 * s) % 1
            r = q * 6
            idx = int(r)
            cycle = [
                (68, 91),
                (40, 32),
                (4, 9),
                (-26, 22),
                (-39, 83),
                (8, 121),
                (68, 91),
            ]
            thigh, bend = mix(
                np.array(cycle[idx]), np.array(cycle[idx + 1]), step(r - idx)
            )
            knee = f.socket(s) + 44 * arc(thigh, -Z, Y)
            ankle = knee + 42 * arc(thigh - bend, -Z, Y)
            f.leg(
                s,
                ankle,
                knee=knee,
                foot=arc(6 - 9 * sin(2 * pi * q)),
                sole=arc(96 - 9 * sin(2 * pi * q)),
            )
            elbow = f.shoulder(s) + 31.7 * arc(-49 * cos(2 * pi * q), -Z, Y)
            f.arm(s, elbow + 34.7 * arc(-47 * cos(2 * pi * q)), elbow=elbow)
        return f
    if i == 817:
        f = Frame(yaw=38, elevation=13)
        f.rod(v(-61, 15, 0), v(-61, 15, 180), 3, "night")
        f.arm(-1, v(-61, 15, 129), v(-36, 0, 80), axis=Z)
        f.arm(1, v(18, 6, 104), v(36, -14, 101))
        knee = f.socket(1) + 44 * unit(
            v(0.5 + 0.48 * u, 0.65 - 0.41 * u, -0.24 + 0.57 * cos(2 * pi * p))
        )
        f.leg(1, knee - 42 * Z, knee=knee, foot=Y + 0.25 * X, sole=Z)
        return f
    if i in (281, 282, 596):
        elbows = i == 281
        wall = 93 if i == 282 else 75 if i == 281 else 45
        d = 14 + 6 * t if i == 282 else 16 + 4 * t if elbows else 4 + 8 * t
        hip = 8 * Z + 85.8 * upright(d)
        f = Frame(hip, upright(d), arc(-d), yaw=119, elevation=9)
        f.box(v(0, wall + 2, 4), (58, 4, 8), "ice")
        f.box(v(0, wall + 2, 181), (58, 4, 5), "ice")
        for side in SIDES:
            f.box(v(side * 22, wall + 2, 91), (14, 4, 182), "ice")
        for s in SIDES:
            f.leg(s, v(s * 13, 44 if i == 282 and s == 1 else 0, 8), hip + 56 * Y)
            if elbows or (i == 596 and s == 1):
                sh = f.shoulder(s)
                dy = min(31.5, wall - 5 - sh[1])
                e = sh + dy * Y - Z * sqrt(31.7**2 - dy**2)
                f.arm(s, e + 34.7 * Z, elbow=e, open=True, palm=Y)
            elif i == 282:
                f.arm(s, v(s * 23, wall - 3, 148), v(s * 38, 50, 73), open=True, palm=Y)
        return f
    if i in (815, 816):
        step_h = 29 if i == 815 else 0
        y = 65 if i == 815 else 41
        ankle = v(11, y, 8 + step_h)
        hip = v(0, 0, ankle[2] + sqrt(85.7**2 - y**2))
        d = 52 + 31 * t if i == 815 else 36 + 27 * t
        f = Frame(hip, upright(d), arc(-d), yaw=55, elevation=14)
        f.leg(
            1,
            ankle,
            hip + 42 * Y + Z * 31,
            foot=arc(56 + 21 * t),
            sole=arc(146 + 21 * t),
        )
        f.leg(-1, v(-13, -12, 8), hip + 49 * Y)
        toe = ankle + 18 * arc(56 + 21 * t)
        if i == 815:
            bench(f, v(0, 65, 29), 38, 60, across=True)
            f.arm(1, reach(f.shoulder(1), toe), hip + 51 * X + Z * 27)
            f.arm(-1, hip - 14 * X + Y * 12 - Z * 26, hip - 45 * X)
        else:
            for s in SIDES:
                h = toe + (s * 13 - 6) * X + 31 * Z - Y * 25
                f.arm(s, reach(f.shoulder(s), h), hip + 42 * s * X)
                line(f, toe + s * 6 * X, f.arms[s][2], "band", 1.25)
            f.rod(toe - 6 * X, toe + 6 * X, 1.25, "band")
        return f
    if i == 835:
        d = 68 + 60 * t
        hip = v(0, 0, 93)
        f = Frame(hip, upright(d), arc(-d), yaw=64, elevation=13)
        f.curve = -4 * t
        for s in SIDES:
            f.leg(s, v(11 * s, 0, 8), hip + Y * 59)
            h = f.shoulder(s) - 65 * Z
            h[2] = max(4.0, h[2])
            f.arm(s, h, f.shoulder(s) - 32 * Y + s * 22 * X, open=True)
        return f
    if i == 813:
        hip = v(0, 0, 92 - 11 * t)
        f = Frame(hip, upright(3), arc(-3), yaw=58, elevation=11)
        bench(f, v(0, -65, 39), 38, 77, across=True)
        f.leg(1, v(12, -57, 46), hip - 63 * Z + Y * 9, foot=-Y, sole=Z)
        f.leg(-1, v(-12, 10, 8), hip + 65 * Y)
    elif i in (818, 834):
        hip = v(0, 10 * t, 84 - 12 * t)
        f = Frame(hip, upright(4), arc(-4), yaw=64, elevation=11)
        for s in SIDES:
            back_foot = i == 818 and s == 1
            f.leg(
                s,
                v(13 * s, -s * (29 if i == 818 else 18), 17 if back_foot else 8),
                hip + Y * 54,
                foot=arc(-34 if back_foot else 0),
                sole=arc(56 if back_foot else 90),
            )
    else:
        hip = v(0, -5 + 10 * t, 88)
        f = Frame(hip, upright(7 - 13 * t), arc(-7 + 13 * t), yaw=69, elevation=8)
        f.curve = 4 - 8 * t
        for s in SIDES:
            f.leg(s, v(s * 14, 0, 8), hip + 46 * Y)
    for s in SIDES:
        f.arm(s, hip + 17 * s * X + 7 * Y + Z * 9, hip + 41 * s * X - 18 * Y, open=True)
    return f


def sitting(i, p):
    t, u = wave(p), alternate(p)
    hip = v(0, 11 if i == 294 else 0, 55)
    up = arc(32 * u, Z, X) if i == 292 else upright(12 + 20 * t) if i == 294 else Z
    front = arc(53 * u, Y, X) if i == 787 else Y
    f = Frame(hip, up, front, yaw=34 if i != 294 else 66, elevation=16, duration=4)
    chair(f)
    if i == 787:
        f.head(arc(20, f.up, f.front), arc(20, f.front, -f.up))
    for s in SIDES:
        if i == 291:
            r = side_wave(p, s)
            d = arc(38 * step(r, 0.5, 1), Y, s * X)
            k = hip + s * 9.5 * X + 44 * d
            ankle = k + 42 * arc(88 * step(r, 0, 0.59), -Z, d)
            f.leg(s, ankle, knee=k, foot=arc(77 * r, d, Z), sole=arc(77 * r, Z, -d))
        elif i == 402 and s == 1:
            ankle = v(12, 31 + 29 * t, 18)
            f.leg(s, ankle, hip + 48 * Y + Z * 57)
            roller(f, v(12, 49 + 14 * t, 5), X, 25, 5)
        else:
            seated(f, s)
        if i == 292 and s * u < 0:
            direction = s * X - 0.2 * Y
            sh = f.shoulder(s)
            h = mix(v(s * 22, 9, 44), sh + 60 * up, abs(u)) + direction * 46 * abs(
                sin(pi * u)
            )
            f.arm(s, reach(sh, h), sh + 41 * s * X, open=True)
        elif i == 294:
            f.arm(s, v(s * 19, -16, 69), hip + 34 * s * X - 31 * Y)
        elif i == 787:
            behind(f, s, 23)
        else:
            f.arm(s, reach(f.shoulder(s), v(s * 22, 9, 44)), hip + s * X * 42 - 18 * Y)
    return f


def make(i, p):
    if i in QUAD:
        return quad(i, p)
    if i in SHOULDER:
        return shoulder(i, p)
    if i in LEGS:
        return legs(i, p)
    return sitting(i, p)
