"""Loaded squats, pulls, hinges and split stances."""

from math import cos, sin, sqrt

from lower_base import (
    SIDES,
    at,
    back_bar,
    bench,
    chain,
    clasp,
    hanging,
    lean,
    load,
    pillar,
    platform,
    press_feet,
    rickshaw,
    standing_leg,
)
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

SQUAT = {
    1,
    97,
    98,
    104,
    106,
    120,
    203,
    215,
    216,
    243,
    250,
    251,
    252,
    293,
    376,
    377,
    404,
    408,
    415,
    416,
    487,
    567,
    572,
    593,
    612,
    658,
    660,
    743,
    753,
    770,
    782,
    783,
    794,
    795,
    796,
    797,
    887,
    889,
    896,
    904,
}
PULL = {
    105,
    107,
    108,
    109,
    119,
    123,
    152,
    153,
    189,
    196,
    197,
    206,
    257,
    284,
    305,
    331,
    332,
    341,
    422,
    434,
    475,
    484,
    516,
    594,
    652,
    653,
    659,
    661,
    675,
    680,
    709,
    772,
    777,
    778,
    779,
    841,
    842,
    843,
    848,
    849,
    897,
}
SPLIT = {
    102,
    103,
    146,
    154,
    208,
    217,
    218,
    244,
    324,
    361,
    371,
    384,
    532,
    533,
    606,
    774,
    792,
    839,
    856,
}
OLYMPIC = {430, 431, 432, 433, 630, 633, 634, 766, 780}
IDS = SQUAT | PULL | SPLIT | OLYMPIC | {503, 505}


def squat(i, p):
    t = wave(p)
    if i == 887:
        # Pivot around the balls of the feet, pelvis and trunk staying in line.
        a = v(0, 15 * (1 - cos(rad(38 * t))), 8 + 12 * t)
        k = a + 42.1 * lean(48 * t)
        f = Frame(k + 44 * lean(-38 * t), lean(-38 * t), yaw=69)
        for s in SIDES:
            f.leg(
                s,
                a + s * 12 * X,
                knee=k + s * 12 * X,
                foot=lean(90 + 38 * t),
                sole=lean(38 * t),
            )
        pillar(f, -46, 20, 151)
        f.arm(-1, v(-46, 20, 122), f.shoulder(-1) - 50 * Z)
        plate = f.hip + 39 * f.up + 15 * f.front
        f.disc(plate, f.front, 16, 5)
        f.arm(1, plate + 6 * X + 5 * f.front, f.hip + 10 * f.up + 26 * X)
        return f

    box = i in (216, 250, 251, 252, 377, 408, 658, 743, 753, 782)
    front = i in (97, 404, 408, 415)
    single = i in (487, 743, 770)
    overhead = i in (593, 612)
    side = i == 215
    wide = i in (120, 660, 796, 889, 896)
    width = 32 if wide else 17
    if i == 572:
        width = 13
    if i == 567:
        width = 8.5
    if single:
        width = 6
    if side:
        width = 41
    if i == 106:
        t = 0.92 + 0.08 * t
    if i == 782 or i == 783:
        t = at(p, (0, 0), (0.54, 1), (0.62, 1), (0.86, 0), (1, 0))
    if box:
        t = min(1, t * 1.14)
    # Start with the bar centered over the feet. A wider stance needs less
    # fore-aft travel. A front rack requires a more upright chest throughout.
    h = 8 + sqrt(85.7**2 - (width - 9.5) ** 2)
    bottom = 40 if i in (203, 572, 487, 770) else 51
    if box:
        bottom = 53 if i != 743 else 62
    if i in (376, 377):
        bottom = 58
    forward = front or overhead or i in (98, 416, 572, 904)
    tilt = (20 if forward else 35) * t
    rear = (21 if forward else 28) * t
    if wide:
        tilt = 22 * t
        rear = 18 * t
    if i in (120, 376, 377):
        tilt = 15 * t
    if box and not front:
        rear = 34 * t
    if single:
        rear, tilt = 25 * t, 32 * t
    if side:
        rear, tilt = 18 * t, 22 * t
    if i == 572:
        # Olympic high-bar stance, with greater knee travel and an upright torso.
        rear, tilt = 14 * t, 22 * t
    shift = 32 * t if side else 0
    if i in (104, 770):
        tilt = (23 if i == 104 else 28) * t
        rear = 4 + 55 * sin(rad(tilt)) - 13.1 * cos(rad(tilt)) + 13.1
        h -= 0.25
    if i in (293, 106):
        tilt = 3
        rear = 38 if i == 293 else 42
        h = 8 + sqrt(85.8**2 - rear**2 - (width - 9.5) ** 2)
    if i == 796:
        u = 2 * p % 1
        direction = 1 if p % 1 < 0.5 else -1
        t = at(u, (0, 0), (0.28, 1), (0.54, 0), (1, 0))
        shift = direction * at(
            u, (0, -16), (0.54, -16), (0.64, 0), (0.78, 43), (0.91, 24), (1, 16)
        )
        rear, tilt = 18 * t, 22 * t
    base = 41 if i == 889 else 0
    f = Frame(
        v(
            shift,
            -rear,
            base
            + mix(h, bottom, t)
            - (8 * sin(3.14159 * min(1, max(0, (u - 0.54) / 0.45))) if i == 796 else 0),
        ),
        lean(tilt),
        yaw=24 if wide or side else (67 if single or box or i == 106 else 48),
        elevation=13,
        duration=4.8 if i == 796 else 1.65 if i in (782, 783) else 3.2,
    )
    f.head(lean(tilt * 0.47), Y)
    for s in SIDES:
        turn = 0.55 if wide or side else 0.32 if i == 572 else 0.19
        if single and s == 1:
            f.leg(
                s,
                f.socket(s) + 85 * lean(155 - 64 * t),
                f.socket(s) + 60 * Y + 60 * Z,
                foot=lean(74 - 63 * t),
                sole=lean(-16 - 63 * t),
            )
        elif i == 796:
            if s == direction:
                x = at(u, (0, 16), (0.54, 16), (0.7, 54), (0.9, 54), (1, 48))
                lift = at(u, (0, 3), (0.54, 3), (0.63, 15), (0.72, 0), (1, 0))
            else:
                x = at(u, (0, -48), (0.62, -48), (0.78, 36), (0.9, 4), (1, -16))
                lift = at(
                    u,
                    (0, 0),
                    (0.62, 0),
                    (0.705, 17),
                    (0.78, 0),
                    (0.9, 0),
                    (0.95, 12),
                    (1, 3),
                )
            f.leg(
                s,
                v(direction * x, 0, 8 + lift),
                v(direction * x, 65, 41),
                foot=unit(Y + s * 0.4 * X),
            )
        else:
            standing_leg(f, s, width, turn, base)
    if i == 796:
        f.disc(
            v(direction * at(u, (0, 16), (0.78, 16), (0.90, -16), (1, -16)), 5, 1.5),
            Z,
            16,
            3,
        )
    if box:
        if i in (216, 377, 408, 753):
            bench(f, -44, bottom - 10)
        else:
            platform(f, -49, bottom - 10, 52, 43)
    if i == 106:
        f.box(v(0, -56, 90), (102, 5, 180), "ice")
        f.box(v(0, -52, 5), (104, 4, 10), "metal")
        clasp(f)
    elif i in (376, 377):
        hanging(f, offset=15)
    elif i == 120:
        top = f.hip + 13 * Y - 8 * Z
        f.dumbbell(top - 10 * Z, Z)
        for s in SIDES:
            f.arm(s, top + 6 * s * X, f.shoulder(s) + s * 18 * X - 32 * Z, axis=X)
    elif i in (98, 487, 416):
        for s in SIDES:
            hand = f.hip + 49 * f.up + 23 * f.front
            if i == 416:
                hand = hand + 17 * s * X
                f.kettlebell(hand, Y, unit(12 * s * X - 9 * Z))
            else:
                if s == 1:
                    f.kettlebell(hand)
                hand = hand + 8 * s * X
            f.arm(
                s,
                hand,
                f.hip + 13 * f.up + 24 * f.front + 16 * s * X,
                axis=Y if i == 416 else X,
            )
    elif front:
        bar = (
            f.hip + 54 * f.up + 13 * f.front
            if i in (97, 404)
            else f.hip + 56 * f.up + 9 * f.front
        )
        load(f, bar, i, r=17)
        for s in SIDES:
            if i == 404:
                f.arm(
                    s, f.shoulder(s) + 66 * Y + 4 * Z, f.shoulder(s) - Z * 25, open=True
                )
            elif i == 97:
                f.arm(
                    s, bar - 9 * s * X + 4 * Z, f.shoulder(s) + 43 * Y + 6 * Z, axis=X
                )
            else:
                f.arm(s, bar + 38 * s * X, f.shoulder(s) + 42 * Y - 1 * Z, axis=X)
    elif overhead:
        b = f.hip + 53.2 * f.up - 8 * Y
        for s in SIDES:
            if i == 612:
                hand = b + 58 * s * X + 54 * Z
                if s == 1:
                    f.barbell(b + 54 * Z, r=15)
            elif s == 1:
                hand = b + 23 * X + 65 * Z
                f.kettlebell(hand, X, unit(-Y - Z))
            else:
                hand = f.shoulder(s) - 55 * X + 33 * Y
            f.arm(s, hand, f.shoulder(s) + 45 * s * X, axis=X)
    elif i == 904:
        bar = f.hip + 27 * f.up + 20.5 * f.front
        load(f, bar, i, r=18)
        for s in SIDES:
            el = bar + 18 * s * X - 3 * f.front
            f.arm(s, bar + 3 * s * X + 30 * f.up + 6 * f.front, elbow=el)
    elif i in (243, 743, 753):
        for s in SIDES:
            a = 34 + 59 * t if i == 243 else 86
            f.arm(
                s, f.shoulder(s) + 65 * lean(180 - a), f.shoulder(s) - 40 * Z, open=True
            )
    elif i == 797:
        for s in SIDES:
            hand = f.shoulder(s) + 10 * s * X + 13 * f.front + 5 * f.up
            f.arm(s, hand, f.hip + 12 * f.up + 26 * s * X, axis=X)
            f.rod(f.legs[s][2] - 7 * Z, hand, 0.95, "band")
            f.rod(hand - 6 * X, hand + 6 * X, 1.7, "rubber")
    elif i == 889:
        f.box(f.hip, (31, 23, 9), "night", up=f.up, front=f.front)
        for s in SIDES:
            bench(f, 0, base, 27, 83, 32 * s)
            f.arm(s, f.shoulder(s) + 65 * s * X, f.shoulder(s) - 25 * Z, open=True)
            chain(f, f.hip + s * 10 * X, f.hip - 39 * Z)
        f.disc(f.hip - 49 * Z, Z, 15, 12, "night")
    else:
        back_bar(f, i)
    return f


def deadlift(i, p):
    t = wave(p)
    good = i in (123, 196, 197, 422, 434, 709, 843)
    single = i in (153, 484)
    stiff = i in (841, 842, 843, 897)
    hinge = good or stiff or single or i in (107, 108, 152, 680, 772)
    sumo = i in (119, 661, 848, 849, 897, 475)
    trap = i in (105, 257, 284, 516, 594, 675)
    wide = i in (777, 778, 779)
    rack = i in (652, 653)
    step = 9 if i in (341, 680) else 0
    width = 34 if sumo else 13 if not single else 8
    q, tilt, bottom = (31, 59, 61)
    if sumo:
        q, tilt, bottom = 17, 42, 48
    if i == 475:
        q, tilt, bottom = 16, 10, 43
    if trap:
        q, tilt, bottom = 24, 44, 49
    if i == 675:
        q, tilt, bottom = 24, 43, 64
    if i == 206:
        q, tilt, bottom = 29, 24, 39
    if wide or i == 305:
        q, tilt, bottom = 25, 53, 48 if wide else 56
    if hinge:
        q, tilt, bottom = 35, 68, 76
    if good:
        q, tilt, bottom = 33, 72, 78
    if stiff:
        q, tilt, bottom = 39 if not sumo else 28, 79, 84 if not sumo else 85
    if i == 341:
        q, tilt, bottom = 34, 66, 58
    if i == 680:
        q, tilt, bottom = 37, 78, 73
    if single:
        q, tilt, bottom = 21, 79, 85
    if i == 152:
        width, q, tilt, bottom = 23, 30, 62, 76
    if rack:
        q, tilt, bottom = 24, 41, 79
    if i == 779:
        q, tilt, bottom, t = 9, 13, 91, 1
    if i == 709:
        width, q, tilt, bottom = 26, 0, 66, 54
    height = 8 + sqrt(85.9**2 - (width - 9.5) ** 2)
    if i == 709:
        height = 54
    if i == 778:
        t = 1 - at(p, (0, 0), (0.44, 1), (0.58, 1), (1, 0))
    pop = at(p, (0, 0), (0.35, 0), (0.49, 1), (0.62, 0), (1, 0)) if i == 778 else 0
    f = Frame(
        v(0, -q * t, step + mix(height, bottom, t**1.58) + 7 * pop),
        lean(tilt * t - 6 * pop),
        yaw=141
        if i == 284
        else 72
        if i == 475
        else 27
        if sumo or i == 206
        else 71
        if hinge
        else 53,
        duration=2.2 if i in (778, 779) else 3.2,
    )
    f.head(lean(tilt * t * 0.65), Y)
    if step:
        platform(f, 0, step)
    if single:
        standing_leg(f, 1, width)
        f.leg(
            -1,
            f.socket(-1) - 85 * f.up,
            f.socket(-1) + 45 * f.front,
            foot=f.front,
            sole=f.up,
        )
    elif i == 709:
        bench(f, 0, 44)
        press_feet(f, width, 0.3, y=49)
    elif pop:
        for s in SIDES:
            f.leg(
                s,
                v(s * width, 0, 8 + 7 * pop),
                v(s * width, 60, 55),
                foot=lean(90 + 20 * pop),
                sole=lean(20 * pop),
            )
    else:
        press_feet(f, width, 0.6 if sumo else 0.14, step)

    if good:
        if i in (123, 709, 843):
            f.yaw, f.elevation = 128, 22
        if i in (196, 197):
            top = f.hip + 57 * f.up - 6 * f.front
            if i == 197:
                pillar(f, 0, -94, 60)
            for s in SIDES:
                hand = top + s * 22 * X + 10 * f.front
                f.arm(s, hand, f.hip + s * 28 * X + 30 * f.front)
                end = f.legs[s][2] - 7 * Z if i == 196 else v(s * 3, -94, 29)
                f.rod(end, hand, 1.08, "band")
                f.rod(hand, top + s * 8 * X, 1.08, "band")
            f.rod(top - 8 * X, top + 8 * X, 1.08, "band")
            return f
        bar = back_bar(f, i)
        if i in (422, 434):
            h = bottom + 55 * cos(rad(tilt)) + 10 * sin(rad(tilt)) - 3
            for s in SIDES:
                pillar(f, s * 59, -24, 178)
                a = v(59 * s, -24, h if i == 422 else 175)
                f.rod(a, a + 68 * Y, 3)
                if i == 434:
                    end = bar + s * 59 * X
                    mid = mix(a + 43 * Y, end, 0.5) - (1 - t) * 25 * Y
                    chain(f, a + 43 * Y, mid)
                    chain(f, mid, end)
        return f

    sh = f.hip + 53.2 * f.up
    if i == 152:
        pillar(f, 0, -121, 82)
        handle = f.hip + 22 * Y - 6 * Z
        f.disc(v(0, -114, 13), X, 8, 7, "metal")
        f.rod(v(0, -114, 13), handle, 0.75, "cable")
        for s in SIDES:
            hand = handle + s * 8 * X
            f.rod(handle, hand, 1.6, "rubber")
            f.arm(s, hand, hand - 38 * Y)
        return f
    if single:
        if i == 153:
            hanging(f, offset=5)
        else:
            hand = f.shoulder(1) - 65 * Z
            f.arm(1, hand)
            f.kettlebell(hand, Y)
            f.arm(-1, f.shoulder(-1) - 46 * X - 43 * Z, open=True)
        return f
    if i == 475:
        # A lengthwise grip, straddling the shaft with opposite hands.
        center = f.hip + 3 * Y - 2 * Z
        for s in SIDES:
            f.arm(s, center + 22 * s * Y, f.shoulder(s) + s * X * 16 - 15 * Y, axis=Y)
        f.barbell(center, Y)
        return f
    if trap:
        center = sh - 65 * Z
        if i == 105:
            f.barbell(center, kind="trap")
        if i == 675:
            rickshaw(f, center)
            return f
        if i == 284:
            # The rear axle stays fixed as the front of the car rises.
            u, d = lean(19 * (1 - t)), lean(109 - 19 * t)
            axle = v(0, 148, 19)
            c = axle - 44 * d + 15 * u
            f.box(c, (114, 132, 34), "metal", u, d)
            f.box(c + 9 * d + 29 * u, (101, 70, 25), "night", u, d)
            f.box(c + 10 * d + 42 * u, (103, 68, 4), "metal", u, d)
            f.box(c - 67 * d, (57, 4, 19), "rubber", u, d)
            for s in SIDES:
                f.box(c - 67 * d + s * 44 * X + 4 * u, (21, 4, 10), "ice", u, d)
                for offset in (0, -88):
                    hub = axle + offset * d + 52 * s * X
                    f.disc(hub, X, 19, 14, "rubber")
                    f.disc(hub + 7 * s * X, X, 10, 3, "metal")
                hub = axle - 88 * d + 52 * s * X
                f.rod(hub - 15 * u, center + 48 * s * X, 3.8, "night")
                f.rod(hub - 15 * u, hub, 4)
        for s in SIDES:
            hand = center + s * 32 * X
            if i == 594 and s == -1:
                f.arm(s, f.shoulder(s) - 47 * X - 44 * Z, open=True)
                continue
            f.arm(s, hand, hand - 40 * Y, axis=Y)
            if i == 594:
                f.barbell(hand, Y, r=18)
            if i == 257:
                pillar(f, 78 * s, 2, 146)
                anchor = v(73 * s, 2, 12)
                f.disc(anchor, Y, 7, 6, "metal")
                f.rod(anchor, hand, 0.85, "cable")
                f.rod(hand - 8 * Y, hand + 8 * Y, 1.8, "rubber")
            if i in (284, 516):
                pivot = v(48 * s, 101, 12) if i == 516 else axle + 48 * s * X
                end = hand + 16 * s * X
                if i == 516:
                    f.rod(pivot, end, 3.8, "night")
                f.rod(hand - 9 * Y, hand + 14 * Y, 1.8)
                f.rod(hand + 12 * Y, end, 2.2)
                if i == 516:
                    f.box(v(48 * s, 44, 3), (8, 136, 6), "night")
                    f.rod(pivot, pivot - 11 * Z, 4)
                    f.disc(end + 12 * s * X, X, 20, 13, "blue")
                    f.rod(end, end + 26 * s * X, 2.8)
        return f

    # Vertical shaft path just in front of the shins, with a shallower pull
    # for the wider snatch grip. The axle and rack variants use the same path.
    grip = 51 if wide else 18 if sumo else 27
    if i == 206:
        grip = 29
    y = -14 - 9 * t if i == 206 else 13 + 3 * sin(t * 3.14159)
    if i == 772:
        y = 13
    lift = 5 * wave(p) if i == 779 else 3 * pop
    span = sqrt(max(1, 66.1**2 - (grip - 21.35) ** 2 - (sh[1] - y) ** 2))
    bar = v(0, y, max(22, sh[2] - span + lift))
    for s in SIDES:
        hand = bar + grip * s * X
        f.arm(
            s,
            hand,
            f.shoulder(s) - 24 * Y + 34 * s * X,
            axis=X,
            shoulder=f.shoulder(s) + lift * Z,
        )
        if i in (108, 842):
            f.dumbbell(hand, unit(s * Y * 0.72 + X))
        if rack:
            pillar(f, 57 * s, -21, 128)
            f.rod(v(57 * s, -21, 49), v(57 * s, 31, 49), 3)
    if i not in (108, 842):
        load(f, bar, i, r=22)
        if i == 189:
            f.rod(bar - 65 * X, bar + 65 * X, 2.9, "night")
    return f


def split(i, p):
    t = wave(p)
    raised = i in (102, 606, 774, 856)
    walking = i in (103, 218, 244, 532)
    fixed = raised or i in (792, 533)
    reverse = i in (154, 324, 371, 384)
    step = 10 if i == 384 else 0
    side = 1
    if i in (146, 217, 839):
        # The lead foot remains planted on the box while the other clears it.
        h = 40
        f = Frame(v(5 * t, 41 * t, 90 + 42 * t), lean(15 * (1 - t)), yaw=65)
        platform(f, 53, h, 66, 55)
        standing_leg(f, 1, 12, h=h, y=45)
        if i == 839:
            foot = v(-12, 63 * t, 8 + 79 * t)
        else:
            foot = v(
                -12,
                at(t, (0, 0), (0.38, 2), (1, 45)),
                8 + at(t, (0, 0), (0.65, 49), (1, 40)),
            )
        f.leg(-1, foot, foot + 80 * Y)
        if i == 217:
            back_bar(f)
        elif i == 146:
            hanging(f)
        else:
            clasp(f)
        return f

    u = p
    if walking or i == 533:
        u = 2 * p % 1
        side = 1 if p % 1 < 0.5 else -1
    if i == 533:
        t = at(u, (0, 0), (0.32, 1), (0.64, 0), (1, 0))
        jump = at(u, (0, 0), (0.61, 0), (0.81, 1), (1, 0))
        switch = at(u, (0, 0), (0.61, 0), (1, 1))
        z = 84 - 35 * t + 17 * jump
        front = v(12 * side, mix(37, -49, switch), 8 + 12 * switch + 13 * jump)
        rear = v(-12 * side, mix(-49, 37, switch), 20 - 12 * switch + 13 * jump)
        heel = (1 - switch) * 48
        y = 0
    elif fixed:
        z = 85 - 36 * t
        front = v(12, 36, 8)
        rear = v(-12, -63 if raised else -49, 46 if raised else 20)
        y = 0
        heel = 65 if raised else 48
    else:
        t = at(u, (0, 0), (0.16, 0.18), (0.4, 1), (0.6, 1), (0.84, 0.18), (1, 0))
        spread = at(u, (0, 0), (0.26, 1), (0.74, 1), (1, 0))
        lift = at(u, (0, 0), (0.13, 13), (0.26, 0), (0.74, 0), (0.87, 13), (1, 0))
        z = 93 - 44 * t - 4 * spread * (1 - t) + step * (1 - t)
        y = 49 * spread if not reverse else -36 * spread
        front = v(12 * side, y + 36 * spread, 8 + step)
        rear = v(-12 * side, y - 49 * spread, 8 + 12 * spread + step * (1 - spread))
        if i == 324:
            rear[0] += 33 * spread
        if walking:
            y = 0
            front[1] = 36 * spread
            rear[1] = -49 * spread
        if reverse or walking and u > 0.5:
            rear += lift * Z
        else:
            front += lift * Z
        heel = 48 * spread

    angle = 0 if i in (533, 774) else 12 * t
    f = Frame(
        v(0, y, z),
        lean(angle),
        yaw=25 if i in (324, 532) else 61,
        duration=4.8 if walking else 2 if i == 533 else 3.1,
    )
    f.leg(
        side,
        front,
        front + 65 * Y + (6 * side * switch * X if i == 533 else 0),
        foot=lean(90 + 48 * switch) if i == 533 else Y,
        sole=lean(48 * switch) if i == 533 else Z,
    )
    f.leg(
        -side,
        rear,
        rear + 65 * Y - 6 * side * X * min(1, heel / 30),
        foot=lean(90 + heel),
        sole=lean(heel),
    )
    if raised:
        if i == 856:
            pillar(f, -12, -98, 183)
            for s in SIDES:
                f.rod(v(-12, -98, 182), rear + s * 7 * X, 1, "band")
            f.rod(rear - 8 * X - 3 * Z, rear + 8 * X - 3 * Z, 3, "rubber")
        else:
            bench(f, -65, 36, 85, 34)
    if step:
        platform(f, 9, step, 67, 48)
    if i in (102, 103, 361, 371):
        hanging(f)
    elif i in (154, 208, 218, 384, 533, 606, 774):
        back_bar(f, i)
    elif i == 532:
        # Switch hands under the leading thigh, then repeat on the other side.
        x = at(u, (0, -29), (0.34, -25), (0.5, 11), (0.65, 35), (1, 29))
        hand = v(side * x, 23 * t, z - 9)
        f.kettlebell(hand, Y)
        for s in SIDES:
            reach = at(u, (0, 0), (0.36, 0), (0.5, 1), (0.68, 1), (1, 1))
            amount = reach if s == side else 1 - reach
            grip = mix(f.shoulder(s) - 63 * Z + s * 7.65 * X, hand, min(1, 2 * amount))
            f.arm(s, grip, f.shoulder(s) - 38 * Y + s * 22 * X, axis=Y)
    else:
        clasp(f)
    return f


def olympic(i, p):
    """Four phases: first pull, extension, turnover into the catch, recovery."""
    snatch = i in (432, 433, 633, 634, 780)
    block = i in (630, 634, 780)
    hang = i in (430, 432, 766)
    floor = i == 633
    power = i in (630, 633, 634, 766)
    start = (65, 27, 51) if not hang else (85, 13, 22)
    if floor:
        start = (49, 25, 53)
    hip0, back0, tilt0 = start
    pull = at(p, (0, 0), (0.13, 0.25), (0.31, 1), (0.77, 1), (1, 0))
    pop = at(p, (0, 0), (0.225, 0), (0.32, 1), (0.425, 0), (1, 0))
    drop = at(p, (0, 0), (0.325, 0), (0.47, 1), (0.68, 0), (1, 0))
    turnover = at(p, (0, 0), (0.29, 0), (0.47, 1), (0.68, 1), (0.89, 0), (1, 0))
    angle = tilt0 * (1 - pull) - 5 * pop + 16 * drop
    y = -back0 * (1 - pull) - 18 * drop
    if i == 766:
        y = -back0 * (1 - pull) - 11 * drop
    hip = mix(hip0, 93, pull) + 7 * pop - (25 if power else 46) * drop
    f = Frame(v(0, y, hip), lean(angle), yaw=46, duration=3.1)
    f.head(lean(angle * 0.55), Y)
    for s in SIDES:
        f.leg(
            s,
            v(s * (13 + 5 * turnover), 0, 8 + 7 * pop),
            v(s * 31, 65, 57),
            foot=lean(90 + 20 * pop),
            sole=lean(20 * pop),
        )

    shoulder = f.hip + 53.2 * f.up
    grip = (50 + 6 * turnover) if snatch else 37
    low = v(
        0,
        13,
        max(
            22,
            shoulder[2] - sqrt(65.9**2 - (grip - 21.35) ** 2 - (shoulder[1] - 13) ** 2),
        ),
    )
    high = shoulder + 54 * Z - 7 * Y if snatch else f.hip + 56 * f.up + 9 * f.front
    bar = mix(low, high, turnover) + Y * 18 * sin(3.14159 * turnover)
    if i == 766:
        bar[1] = 13
    for s in SIDES:
        pole = f.shoulder(s) + s * X * 55 - 20 * Y + 35 * Z
        if not snatch:
            # Sweep the elbow about the shoulder-to-hand axis. Interpolating
            # two world-space poles here flips the elbow during the turnover.
            d = unit(bar + s * grip * X - f.shoulder(s))
            outward = s * unit(X - d[0] * d)
            under = unit(v(0, d[2], -d[1]))
            phase = rad(180 * min(1, max(0, (turnover - 0.33) / 0.65)))
            pole = f.shoulder(s) + 42 * (outward * cos(phase) + under * sin(phase))
        f.arm(s, bar + s * grip * X, pole, axis=X)
    if block:
        h = (
            hip0
            + 53.2 * cos(rad(tilt0))
            - sqrt(
                65.9**2
                - (grip - 21.35) ** 2
                - (53.2 * sin(rad(tilt0)) - back0 - 13) ** 2
            )
            - 22
        )
        for s in SIDES:
            platform(f, 12, h, 31, 53, s * 76)
    load(f, bar, i, r=22)
    return f


def kneeling(i, p):
    t = wave(p)
    if i == 503:
        t = at(p, (0, 1), (0.15, 1), (0.34, 0), (0.81, 0), (1, 1))
    jump = at(p, (0, 0), (0.26, 0), (0.4, 1), (0.53, 0), (1, 0)) if i == 503 else 0
    rise = at(p, (0, 0), (0.46, 0), (0.7, 1), (0.79, 1), (1, 0)) if i == 503 else 0
    step = at(p, (0, 0), (0.29, 0), (0.48, 1), (0.8, 1), (1, 0)) if i == 503 else 0
    rear = 44 * sin(rad(69 * t))
    h = 7 + 44 * cos(rad(69 * t))
    f = Frame(
        v(0, -rear + 18 * rise, h + 15 * jump + 42 * rise),
        lean(26 * t + 17 * step * (1 - rise)),
        yaw=69,
    )
    for s in SIDES:
        a = v(12 * s, -42 + 60 * step, 8 + 17 * jump)
        f.leg(
            s,
            a,
            v(s * 12, 60, 15),
            foot=lean(270 - 180 * step),
            sole=lean(180 - 180 * step),
        )
    f.box(v(0, -11, 1), (55, 118, 2), "pad")
    back_bar(f)
    return f


def make(i, p):
    if i in SQUAT:
        return squat(i, p)
    if i in PULL:
        return deadlift(i, p)
    if i in SPLIT:
        return split(i, p)
    if i in OLYMPIC:
        return olympic(i, p)
    if i in (503, 505):
        return kneeling(i, p)
    raise KeyError(i)
