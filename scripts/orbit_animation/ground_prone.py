"""Hand supports, forearm work, parallel bars, hanging and posterior-chain work."""

from math import asin, cos, degrees, pi, sin, sqrt

from ground_core import (
    SIDES,
    alternate,
    arc,
    back,
    bench,
    cross_arms,
    hug,
    partner,
    prone_leg,
    rack,
    reach,
    roller,
    side_wave,
    step,
    straight,
    strap,
    upright,
    weight,
)
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

PUSH = {
    5,
    25,
    73,
    130,
    180,
    239,
    241,
    311,
    317,
    354,
    425,
    456,
    457,
    458,
    459,
    460,
    461,
    471,
    627,
    628,
    640,
    641,
    642,
    645,
    646,
    741,
    785,
    854,
}
PLANK = {8, 54, 80, 200, 201, 210, 240, 255, 352, 387, 429, 448, 647, 853, 855}
DIPS = {18, 31, 71, 79, 163, 222, 242, 344, 435, 465, 496, 526, 676, 681, 688, 885}
POSTERIOR = {121, 122, 124, 401, 445, 531, 670, 883, 884}
IDS = PUSH | PLANK | DIPS | POSTERIOR


def push(i, p):
    t, u = wave(p), alternate(p)
    grip = {
        73: 6,
        317: 5,
        457: 9,
        459: 22,
        460: 23,
        461: 46,
        640: 47,
        641: 15,
        642: 41,
        741: 17,
        471: 46,
    }.get(i, 30)
    width = 25 if i in (741, 180, 627, 471) else 12
    height = {25: 43, 458: 30, 642: 48}.get(i, 0)
    z = {180: 27.5, 241: 13, 317: 34, 456: 46, 854: 24}.get(i, 3)
    bar = i in (457, 459, 460, 461)
    if bar:
        z = 68
    if i == 241:
        grip = 28 + 53 * t
    if i == 646:
        grip = mix(13, 43, step(u, -0.35, 0.35))
    airborne = i in (311, 354, 458, 627, 628, 646)
    leap = 0
    depth = t
    if airborne:
        depth = step(abs(u), 0.37, 1)
        leap = max(0.0, 1 - (u / 0.41) ** 2)
    if i in (354, 458):
        box_pos = step(u, -0.28, 0.28)
        grip = 23 + 22 * box_pos
        z += 13 * box_pos
    if i == 627:
        z = 14
    if i in (130, 180, 425):
        depth = 0
    if i == 645:
        depth = sin(4 * pi * p) ** 2 if t < 0.5 else 0
    if i in (471, 785):
        depth = 0.89
    if i == 239:
        grip = 22
    # Straight line from the planted ankle to the shoulders. The arms swing
    # around fixed hand contacts as the body angle changes.
    toe_z = height + 18
    start_reach = {239: 59, 627: 50, 785: 43}.get(i, sqrt(65.5**2 - (grip - 21) ** 2))
    stop = {239: 32, 241: 23, 627: 20, 785: 26}.get(i, 18)
    peak = start_reach + z
    sh_z = mix(peak, z + stop, depth) + leap * (19 if i in (354, 458, 628, 627) else 9)
    y0 = sqrt(max(1, 139**2 - (peak - toe_z) ** 2))
    if i == 239:
        y0 += 26
    if i in (456, 457, 459, 460, 461, 854):
        y0 -= 8
    if i == 241:
        y0 = 130
    if i == 785:
        y0 = 137
    if i == 645:
        sh_z += 16 * step(t, 0.49, 0.99)
    d = degrees(asin((sh_z - toe_z) / 139))
    heading = 15 * (2 * step(u, -0.34, 0.34) - 1) if i == 311 else 0
    forward = arc(heading, Y, X)
    right = arc(heading, X, -Y)
    spine = arc(d, forward, Z)
    under = arc(d, -Z, forward)
    roll = 84 * step(t, 0.49, 0.99) if i == 645 else 0
    if i == 180:
        roll = -7 * u
    slide = (
        21 * u if i == 471 else -22 * (2 * step(u, -0.33, 0.33) - 1) if i == 627 else 0
    )
    if i == 741:
        slide = 10
    center = right * slide + Z * toe_z
    hip = center + spine * 85.8
    if i == 645:
        hip -= right * 23 * step(t, 0.49, 0.99)
    # Keep hand placement readable while opening a line of sight to the chest.
    if i in (130, 785):
        yaw, elevation = 68, 0
    elif i in (5, 25, 354, 458, 471, 627, 628, 640, 642, 646, 741):
        yaw, elevation = 48, 6
    else:
        yaw, elevation = (26, 42) if i == 311 else (58, 42 if i == 73 else 23)
    f = Frame(
        hip,
        spine,
        arc(roll, under, right),
        yaw=yaw,
        elevation=elevation,
        duration=3.8
        if i in (311, 645, 646, 627, 180)
        else 1.65
        if i in (130, 628, 425)
        else 2.8,
    )
    f.head(arc(d + 10, forward, Z), arc(d + 10, -Z, forward))
    if height:
        if i == 642:
            f.ball(v(0, -2, 28), 28)
        else:
            bench(f, v(0, 0, height), 34, 77, across=True)
    if bar:
        rack(f, y0, z)
    if i == 456:
        bench(f, v(0, y0 + 10, 43), 38, 98, across=True)
    if i == 317:
        f.dumbbell(v(0, y0, 15.9), Z)
    if i == 627:
        f.kettlebell(v(0, y0, 27.5), Y)
    if i == 854:
        f.rod(v(-49, y0, 168), v(49, y0, 168), 2)
    for s in SIDES:
        ankle = center + right * s * width
        root = f.socket(s)
        knee_pole = root - 60 * Z + s * right * 4
        foot = -Z - forward * 0.38
        sole = -forward + 0.38 * Z
        if i in (130, 425, 785):
            a = t if i == 425 else side_wave(p, s)
            ankle += forward * a * (122 if i == 425 else 79 if i == 785 else 69)
            ankle += Z * (13 * sin(a * pi) + (0 if i == 425 else 5) * a)
            ankle += right * s * a * (36 if i == 425 else 30 if i == 785 else 4)
            knee_pole = (
                root + right * s * (65 if i != 130 else 10) + forward * 35 - Z * 42
            )
            if i == 785:
                knee_pole = root + right * s * 29 + forward * 61 + Z * 3
                ankle -= Z * (5 * a + 6 * sin(pi * a))
            if i == 425:
                knee_pole = mix(
                    knee_pole,
                    root + s * right * 43 + forward * 37 + Z * 56,
                    step(a, 0, 0.62),
                )
            if i == 425:
                ankle -= Z * a * 10
                foot = arc(95 * a, -Z, forward)
                sole = arc(95 * a, forward, Z)
        if i == 645:
            a = step(t, 0.49, 0.99)
            ankle = mix(ankle, -right * 22 + 4 * Y + Z * (11 + (s + 1) * 8), a)
            foot = arc(90 * a, -Z, X) - 0.38 * Y
            sole = -Y
        if i == 627:
            ankle -= right * slide * 0.05
        f.leg(s, ankle, knee_pole, foot=foot, sole=sole)
        h = (
            forward * y0
            + right * (s * grip)
            + Z * (z + leap * (24 if i in (354, 458, 628, 627) else 12))
        )
        if i in (354, 458):
            f.box(v(s * 47, y0, 6.5), (21, 39, 13), "pad")
        if i == 785:
            h -= forward * (s * u * 17)
            h += Z * 6 * (1 - u * u)
        if i == 627:
            a = step(u, -0.33, 0.33)
            x = -44 * a if s == -1 else 44 * (1 - a)
            h = v(x, y0, 27.5 - abs(x) * 0.555 + 22 * leap)
        if i == 854:
            strap(f, h, v(s * 46, y0, 168), Y)
        if i == 241:
            f.barbell(h, Y, 108, 13, "ez")
        if i == 741 and s == -1:
            h = f.hip - 14 * f.front + 10 * f.up
            f.arm(s, h, f.hip - 20 * Z - 55 * X)
            continue
        if i == 180:
            h += side_wave(p, s) * (Z * 45 - forward * 32)
            f.kettlebell(h, forward)
        if i == 645 and s == 1:
            a = step(t, 0.49, 0.99)
            h = mix(h, f.shoulder(s) + 65 * arc(172 * a, -Z, X), step(a, 0, 0.2))
        if i == 239:
            h = forward * y0 + right * s * grip + Z * 3
        flare = 7 if i in (73, 180, 239, 317, 457, 641) else 49 if grip >= 39 else 26
        pole = f.shoulder(s) - forward * 49 + right * s * flare
        if i == 239:
            pole = f.shoulder(s) - Z * 48 - forward * 12
        if i == 180:
            pole = f.shoulder(s) + Z * 45 - forward * 30 + s * right * 13
        tool = i in (180, 241, 854) or (i == 627 and abs(h[0]) < 22) or bar
        f.arm(
            s,
            h,
            pole,
            palm=Z if i == 460 else -Z if not tool else None,
            axis=X if bar else forward if tool else None,
            open=not tool,
        )
    return f


def plank(i, p):
    t, _u = wave(p), alternate(p)
    if i == 429:
        f = Frame(v(0, 0, 120 - 32 * t), -Z, -Y, yaw=170)
        f.box(v(0, 15, 104), (69, 4, 208), "pad")
        for s in SIDES:
            f.leg(s, v(s * 11, 3, 206 - 32 * t), -Y * 70 + Z * 170, foot=-Y, sole=-Z)
            f.arm(s, v(s * 29, -7, 3), v(s * 47, 28, 30), open=True, palm=-Z)
        return f
    if i in (80, 201, 210):
        h = 33 if i == 210 else 0
        knee = v(0, 0, h + 7)
        hip = knee + 44 * arc((89 if h else 86) - (101 if h else 71) * t, Y, Z)
        ang = (-36 if h else -10) * (1 - t) + (-13 if h else 1) * t
        d = arc(ang)
        f = Frame(
            hip,
            d,
            arc(ang - 90),
            yaw=125 if h else 74,
            elevation=4 if h else -4,
            duration=3.7,
        )
        if h:
            bench(f, v(0, -30, h), 41, 89)
        z = 11 if i == 80 else 13
        w = 12 if i == 80 else 23
        shoulder = f.shoulder(1)
        dy = sqrt(max(1, 66.1**2 - (shoulder[2] - z) ** 2 - (w - 21.35) ** 2))
        hand = v(0, shoulder[1] + dy, z)
        if i == 80:
            roller(f, hand, X, 9, 11)
            f.rod(hand - 19 * X, hand + 19 * X, 1.8, "rubber")
            f.disc(hand, X, 3.8, 11, "metal")
        else:
            f.barbell(hand, X, 135, 13)
        for s in SIDES:
            f.leg(
                s, knee + 10 * s * X - 42 * Y, knee=knee + 10 * s * X, foot=-Y, sole=Z
            )
            f.arm(s, hand + w * s * X, f.shoulder(s) - 50 * Y, axis=X)
        return f
    if i in (240, 853):
        ang = (64 - 19 * t) if i == 240 else (49 - 33 * t)
        spine = arc(ang)
        f = Frame(Z * 18 + 86 * spine, spine, arc(ang - 90), yaw=68, elevation=11)
        if i == 240:
            rack(f, 120, 128)
        else:
            f.rod(v(-39, 180, 190), v(39, 180, 190), 2, "metal")
        for s in SIDES:
            f.leg(s, v(s * 12, 0, 18), foot=-Z - 0.4 * Y, sole=-Y)
            if i == 240:
                h = v(s * 21, 120, 128)
                f.arm(s, h, h - 45 * Z - 10 * Y, axis=X)
            else:
                h = f.shoulder(s) + 66 * arc(-55 + 66 * t)
                strap(f, h, v(s * 24, 180, 190))
                f.arm(s, h, axis=X)
        return f
    # Planks and pikes use the fixed point at the toe and/or a rolling ball.
    toe = 18
    if i in (8, 255):
        a = 7.2 + (0.18 if i == 8 else 32) * t
        b = degrees(asin((35.6 - 18 - 85.8 * sin(rad(a))) / 53.2))
    elif i == 54:
        a, b = 62 - 20 * t, -28 - 16 * t
    elif i == 200:
        a = 25 + 35 * t
        b = degrees(asin((58.9 - 85.8 * sin(rad(a))) / 53.2))
    elif i == 448:
        a, b = 78 - 57 * t, -67 + 88 * t
    elif i in (387, 855):
        toe = 68 if i == 387 else 38
        a, b = (0 if i == 387 else 13), (0 if i == 387 else 13)
    elif i == 352:
        a, b = 40 - 37 * t, -5 + 4 * t
    else:
        a, b = 43 + 9 * t, -36 - 12 * t
    hip = Z * toe + 85.8 * arc(a)
    if i in (387, 855):
        hip += Z * 12 * t
        b -= 13 * t
    if i in (352, 647):
        hip = v(0, 0, 69 - 0.5 * t) if i == 352 else v(0, 0, 73 + 5 * t)
    f = Frame(
        hip,
        arc(b),
        arc(b - 90),
        yaw=73 if i in (8, 200, 387, 855) else 69,
        elevation=-4 if i in (8, 200, 387, 855) else 14,
        duration=4.2 if i in (448, 8) else 3.2,
    )
    if i == 8:
        f.curve = -0.6 + 0.95 * t
        f.head(arc(b + 5 + 3 * t), arc(b - 85 + 3 * t))
    if i in (352, 647):
        f.ball(v(0, 11, 30), 30)
    for s in SIDES:
        ankle = v(s * 11, 0, toe)
        if i in (387, 855):
            ankle += (43 if i == 387 else 63) * Y * t
            if i == 387:
                if s == 1:
                    f.ball(v(0, 5 + 29 * t, 30), 30)
            else:
                strap(f, ankle, v(18 * s, -11, 159))
        if i in (352, 647):
            drop = min(hip[2] - 19, 85.8 * sin(rad(a)))
            ankle = f.socket(s) - sqrt(85.8**2 - drop**2) * Y - drop * Z
        f.leg(
            s,
            ankle,
            hip - 58 * Z + 36 * Y + s * 12 * X,
            foot=-Y - 0.19 * Z if i == 387 else -Y * 0.52 - Z,
            sole=Z if i == 387 else -Y,
        )
        sh = f.shoulder(s)
        if i in (8, 255):
            el = v(s * 22, sh[1], 4)
            f.arm(s, el + 34.7 * Y, elbow=el, palm=-Z, open=True)
        elif i == 54:
            f.arm(s, v(s * 29, 92, 3), sh - 46 * Y + 17 * s * X, palm=-Z, open=True)
        elif i == 200:
            hand = v(s * 22, sh[1], 13)
            f.arm(s, hand, axis=X)
            if s == 1:
                f.barbell(hand - 22 * X, X, 143, 13)
        else:
            dy = sqrt(max(0.0, 65**2 - (sh[2] - 3) ** 2))
            if i == 448:
                dy *= 0.3 + 0.24 * s * sin(8 * pi * p)
            if i in (387, 855):
                dy = 0
            h = v(s * 23, sh[1] + dy, 3)
            if i == 448:
                h += 5 * Z * max(0, s * sin(8 * pi * p))
            f.arm(s, h, sh - 45 * Y + 20 * s * X, palm=-Z, open=True)
    return f


def dip(i, p):
    t = wave(p)
    if i in (31, 465, 526):
        climbing = i == 526
        heel_z = 37 if climbing else 8
        ang = 82 - 74 * t if climbing else 13 + 20 * t
        up = arc(ang, -Y, Z)
        f = Frame(heel_z * Z + 85.8 * up, up, arc(ang, Z, Y), yaw=69, elevation=11)
        if i == 31:
            rack(f, -126, 104)
        if climbing:
            bench(f, v(0, 0, 29), 36, 55, across=True)
            top = v(0, 21, 227)
            c = f.hip + up * 60 + 61 * f.front
            c[0] = 0
            rope = unit(top - c)
            f.rod(c - 32 * rope, top, 2.1, "wood")
        for s in SIDES:
            f.leg(
                s,
                v(s * 11, 0, heel_z),
                foot=Y if climbing else Y * 0.25 + Z,
                sole=Z if climbing else -Y,
            )
            h = v(s * 27, -126, 104)
            if climbing:
                h = c + 14 * s * cos(6 * pi * t) * rope
                h = reach(f.shoulder(s), h)
            elif i == 465:
                strap(f, h, v(s * 26, -124, 171), Y)
            f.arm(
                s,
                h,
                f.shoulder(s) + 48 * Y - 42 * Z + 25 * s * X,
                axis=rope if climbing else Y if i == 465 else X,
            )
        return f
    if i in (222, 885):
        high = i == 885
        z = 55 - 29 * t
        ankle_z = 49 if high else 8
        y = 85 if high else 72
        hip = v(0, y - sqrt(85.7**2 - (z - ankle_z) ** 2), z)
        f = Frame(hip, upright(5), arc(-5), yaw=55, elevation=17)
        bench(f, v(0, -29, 41), 34, 88, across=True)
        if high:
            bench(f, v(0, 87, 41), 35, 86, across=True)
            weight(f, hip + v(0, 21, 15 + 8 * t), unit(Z - 0.28 * t * Y), 14)
        for s in SIDES:
            f.leg(s, v(s * 11, y, ankle_z), hip + 50 * Z, foot=Z + 0.25 * Y, sole=-Y)
            f.arm(s, v(24 * s, -14, 44), f.shoulder(s) - 55 * Y, open=True, palm=-Z)
        return f
    if i in (79, 435, 688, 242, 681, 496):
        # Hanging legs and the tucked horizontal row share the bar anchor.
        d = 49 * t * t if i == 435 else 74 if i == 242 else 5 * t if i == 79 else 0
        up = upright(-d)
        z = 230 if i != 242 else 168
        offset = (
            64 - 35 * t
            if i == 242
            else 64 - 33 * t
            if i == 681
            else 30
            if i == 496
            else 65
        )
        hip = v(0, -10 if i != 496 else 0, z - offset) - up * 53
        if i == 688:
            hip += Z * (t * 7)
        f = Frame(
            hip, up, arc(d), yaw=57 if i != 688 else 146, elevation=7, duration=3.1
        )
        if i == 681:
            f.rod(v(0, 9, 0), v(0, 9, 253), 2.3, "wood")
        elif i == 496:
            f.box(hip + 27 * Z - 17 * Y, (37, 7, 58), "pad")
        else:
            rack(f, 0, z, 52, z - 45)
        for s in SIDES:
            h = v(28 * s, 0, z)
            if i == 681:
                h = v(0, 9, z - 15 + 12 * s)
                f.arm(s, h, axis=Z)
                f.leg(
                    s,
                    v(6 * s, 9, 73 + 45 * t),
                    hip + 60 * Y + 15 * s * X,
                    foot=Y,
                    sole=Z,
                )
            elif i == 496:
                el = v(s * 31.5, 0, z + 0.1)
                h = el + 34 * Y + 4 * Z
                f.arm(s, h, elbow=el, axis=Z)
                f.box(el + Y * 12 - Z * 8, (14, 37, 8), "pad")
                f.rod(el + 34 * Y - 11 * Z, h + 11 * Z, 1.8)
                f.rod(el + 35 * Y - 11 * Z, el - 19 * Y - 11 * Z, 3)
                f.rod(el - 19 * Y - 11 * Z, v(s * 28, -19, 7), 3, "night")
                f.box(v(s * 28, 0, 4), (9, 69, 8))
                back(f, s, -72 + 105 * t, 18 + 72 * t)
            else:
                sh = f.shoulder(s)
                if i == 688:
                    sh -= Z * (7 * t)
                f.arm(s, h, hip + 49 * Z + s * 55 * X, axis=X, shoulder=sh)
                if i == 242:
                    back(f, s, 104, 116)
                else:
                    back(f, s, -89 + (156 if i == 435 else 100 if i == 79 else 0) * t)
        return f
    bars = 113
    d = 18 + 10 * t if i == 18 else 3 + 7 * t
    shoulder = v(0, 6 + 10 * t, bars + 65 - 36 * t)
    hip = shoulder - 53.2 * upright(d)
    f = Frame(
        hip,
        upright(d),
        arc(-d),
        yaw=151 if i == 71 else 55 if i == 18 else 39,
        elevation=9,
    )
    for s in SIDES:
        h = v(s * 30, 0, bars)
        f.arm(s, h, h - 56 * Y + s * 24 * X + Z * 34, axis=Y)
        if i == 676:
            for n in range(16):
                c = h + 10 * Z
                f.rod(
                    c - 10 * arc(n * 22.5, Z, Y),
                    c - 10 * arc((n + 1) * 22.5, Z, Y),
                    1.6,
                    "wood",
                )
            f.rod(h + 20 * Z, h + 119 * Z, 1.6, "band")
        else:
            f.rod(h + 27 * Y, h - 29 * Y, 2, "metal")
            f.rod(h + 24 * Y, v(s * 30, 24, 3), 3, "night")
            f.box(v(s * 30, 0, 3), (8, 76, 6))
            f.rod(h + 10 * Y, h - 13 * Y, 2.4, "rubber")
        if i == 71:
            k = f.socket(s) + v(0, 1, -44)
            f.leg(s, k - 42 * Y, knee=k, foot=-Y, sole=Z)
        else:
            back(f, s, -85 if i == 163 else -80, 18 if i == 163 else 66)
    if i == 71:
        pad = hip - 55 * Z - 8 * Y
        f.box(pad, (40, 35, 10), "pad")
        f.rod(pad, v(0, pad[1], 3), 4)
        f.box(v(0, 54, 71), (41, 18, 142), "pad")
        for k in range(9):
            f.box(v(0, 44, 8 + 6 * k + 36 * (1 - t)), (31, 8, 5), "night")
    if i == 163:
        c = hip + 20 * Y - 42 * Z
        weight(f, c, X, 17, 5)
        for s in SIDES:
            f.rod(hip + X * 14 * s, c + 5 * s * X, 1.3, "metal")
    return f


def posterior(i, p):
    t, u = wave(p), alternate(p)
    if i in (124, 531):
        a = 6 + 5 * t if i == 124 else 1 + 22 * t
        f = Frame(v(0, 0, 13), arc(a), arc(a - 90), yaw=69, elevation=12, duration=3.6)
        for s in SIDES:
            prone_leg(f, s, a if i == 124 else 0)
            straight(
                f,
                s,
                arc(a + 3) + s * 0.1 * X if i == 124 else s * X - 0.2 * Y,
                open=True,
            )
        return f
    if i in (401, 670):
        high = i == 670
        h = 95 if high else 43
        f = Frame(v(0, 0, h + 13), Y, -Z, yaw=116, elevation=22)
        bench(f, v(0, 48, h), 44, 92)
        for s in SIDES:
            a = -62 + 64 * t if high else -5 + 19 * u * s
            _, _, ankle = prone_leg(f, s, a)
            hand = v(s * 20, 94, h)
            f.arm(s, hand, v(s * 47, 60, h + 20), axis=X)
            if high:
                f.rod(v(0, 0, h - 10), ankle, 2.9)
                f.disc(ankle, s * X, 8, 17, "pad")
                weight(f, ankle + s * 22 * X, X, 13, 5)
        return f
    if i in (883, 884):
        side = i == 884
        a = 42
        d = -16 + (49 if side else 30) * t
        hip = Z * 17 + 85.5 * arc(a)
        f = Frame(hip, arc(d), X if side else arc(d - 90), yaw=60, elevation=17)
        f.ball(v(0, hip[1] + 13, 32), 32)
        for s in SIDES:
            if side:
                leg = f.socket(s) - 85 * arc(a + s * 6)
                f.leg(s, leg, f.hip + 50 * X, foot=X, sole=-Y)
            else:
                f.leg(s, v(s * 12, 0, 17), foot=-Z - 0.6 * Y, sole=-Y)
        hug(f)
        return f
    flat = i == 445
    slope = 0 if flat else 45
    ang = (-32 if flat else -27) + (33 if flat else 72) * t
    hip = v(0, 0, 61 if flat else 85)
    f = Frame(hip, arc(ang), arc(ang - 90), yaw=68, elevation=15, duration=3.4)
    if flat:
        bench(f, v(0, -53, 48), 42, 98)
        partner(
            f, v(0, -131, 72), [v(s * 12, -80, 66) for s in SIDES], tilt=41, kneel=False
        )
    else:
        f.rod(v(0, -64, 6), v(0, 2, 68), 4.6)
        f.rod(v(0, 33, 6), v(0, -14, 54), 4.6, "night")
        f.box(v(0, -17, 4), (12, 113, 8))
        for y in (-72, 35):
            f.box(v(0, y, 3), (68, 9, 6))
        f.box(
            hip - 15 * arc(slope) + 14 * arc(slope - 90),
            (42, 34, 11),
            "pad",
            up=arc(slope + 90),
            front=arc(slope),
        )
        f.box(
            hip - 92 * arc(slope) + 6 * arc(slope - 90),
            (47, 34, 5),
            "night",
            up=arc(slope),
            front=arc(slope - 90),
        )
        f.disc(hip - 76 * arc(slope) + 9 * arc(slope + 90), X, 8, 45, "pad")
    for s in SIDES:
        f.leg(s, f.socket(s) - 86 * arc(slope), foot=arc(slope - 90), sole=arc(slope))
    if i == 122:
        hug(f)
    else:
        cross_arms(f)
    return f


def make(i, p):
    if i in PUSH:
        return push(i, p)
    if i in PLANK:
        return plank(i, p)
    if i in DIPS:
        return dip(i, p)
    return posterior(i, p)
