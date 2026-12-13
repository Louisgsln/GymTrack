"""Cyclic locomotion, ergometers, resisted drills and carries."""

from math import cos, sin, sqrt, tau

from lower_base import SIDES, at, clasp, ease, lean, platform, press_feet, rickshaw
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

GAIT = {9, 10, 133, 159, 191, 478, 639, 674, 685, 742, 755, 756, 862, 882}
MACHINE = {125, 126, 127, 131, 160, 161, 655, 840}
IDS = GAIT | MACHINE | {128, 151, 286, 522, 523, 635, 656, 754, 898}


def cone(f, center):
    f.box(center + Z, (18, 18, 2), "band")
    for k in range(7):
        f.disc(
            center + (3 * k + 3) * Z, Z, 7.8 - k, 3.2, "ice" if k in (3, 4) else "band"
        )


def pump(f, s, phase, walk=False):
    """Antiphase arm swing with an articulated elbow."""
    a = (24 if walk else 48) * sin(tau * phase + 1.15)
    angle = 180 + a + (-2 if walk else 11)
    elbow = f.shoulder(s) + 31.7 * lean(angle)
    hand = elbow + 34.7 * lean(angle - (29 if walk else 90))
    f.arm(s, hand, elbow=elbow, open=walk)


def stride(phase, run=True, pace=1):
    """Heel strike, flat support, toe-off, recovery, then forward swing."""
    if run:
        keys = [
            (0, v(28, 10, -10)),
            (0.16, v(0, 8, 0)),
            (0.33, v(-32, 18, 37)),
            (0.51, v(-48, 49, 76)),
            (0.67, v(-26, 68, 64)),
            (0.79, v(8, 51, 39)),
            (0.92, v(30, 24, 3)),
            (1, v(28, 10, -10)),
        ]
    else:
        keys = [
            (0, v(28, 10, -12)),
            (0.09, v(20, 8, 0)),
            (0.3, v(-1, 8, 0)),
            (0.49, v(-21, 10, 6)),
            (0.61, v(-31, 20, 45)),
            (0.76, v(-6, 21, 30)),
            (0.93, v(22, 16, -7)),
            (1, v(28, 10, -12)),
        ]
    y, z, a = at(phase, *keys)
    return y * pace, 8 + (z - 8) * (pace if run else 1), a


def treadmill(f, slope, h):
    n = lean(-slope)
    d = lean(90 - slope)
    o = h * Z
    f.box(o - 6 * n, (73, 157, 12), "night", n, d)
    f.box(o - 0.6 * n, (58, 148, 1.5), "rubber", n, d)
    for s in SIDES:
        f.rod(o + 73 * s * d - 6 * n - 34 * X, o + 73 * s * d - 6 * n + 34 * X, 4)
        a = o + 35 * s * X + 59 * d
        f.rod(a, v(35 * s, 56, 133 + h), 3.1)
        f.rod(v(35 * s, 56, 114 + h), v(35 * s, 18, 114 + h), 3, "night")
        for side in SIDES:
            b = o + s * 30 * X + 70 * side * d
            f.rod(b - 5 * Z, b - b[2] * Z, 3, "night")
    f.box(v(0, 56, 137 + h), (79, 10, 18), "night", lean(14), Y)
    f.box(v(0, 50, 139 + h), (35, 3, 11), "blue", lean(14), Y)


def sled(f, i):
    rear = i == 755
    push = i in (133, 639)
    center = v(0, -119 if rear else 142, 10)
    for s in SIDES:
        a = center + s * 29 * X
        f.box(a - 6 * Z, (11, 83, 8), "night")
        f.rod(a + 38 * Y - 5 * Z, a + 48 * Y + 3 * Z, 3)
        f.rod(a - 32 * Y, center, 3.2)
        f.rod(a + 32 * Y, center, 3.2)
        if push:
            top = v(29 * s, 98, 103 if i == 639 else 130)
            f.rod(a - 34 * Y, top, 2.7, "night")
            hand = mix(a - 34 * Y, top, 0.88)
            f.arm(s, hand, hand - 38 * Z, axis=Z)
        else:
            if rear:
                grip = f.hip + s * 12 * X + 4 * Z
                f.box(f.hip + 3 * Z, (31, 23, 9), "night", f.up, f.front)
            else:
                grip = f.shoulder(s) + lean(13 if i == 756 else 128) * 65
                f.arm(s, grip, grip - 44 * Y, axis=X)
                f.rod(grip - 8 * X, grip + 8 * X, 1.6, "rubber")
            f.rod(grip, a + (36 if rear else -36) * Y, 1, "band")
    f.rod(center, center + 64 * Z, 3)
    for k in range(5):
        f.plate(center + Z * (7 + 8 * k), Z, 21, 8, "blue" if k == 4 else "night")


def gait(i, p):
    tread = i in (159, 478, 685, 882)
    run = i in (10, 478, 639, 685, 742, 862)
    backward = i in (191, 756)
    pace = 0.77 if i in (478, 133, 639, 674, 755, 756, 191) else 1
    slope = 8 if i == 159 else 4 if i == 862 else 0
    base = 22 if i == 159 else 12 if tread else 8 if i == 862 else 0
    duration = 1.24 if run else 1.74
    lean_angle = {133: 43, 639: 51, 191: -18, 756: -8, 755: 29, 159: 11, 862: 14}.get(
        i, 9 if run else 3
    )
    if i == 742:
        center = 44 * (sin(tau * p) * X + cos(tau * p) * Y)
        p = 4 * p % 1
        duration = 3.6
    else:
        center = v(0, 0, 0)
    if backward:
        p = 1 - p
    phase = (p + 0.08) * 2
    height = (84 + 11 * wave(phase)) if run else 88 + 4 * wave(2 * p)
    if i in (133, 639):
        height = 76 + 3 * wave(phase)
    if i == 742:
        height = 82 + 5 * wave(phase)
    feet = {}
    for s in SIDES:
        u = (p + (0 if s == 1 else 0.5)) % 1
        y, z, a = stride(u, run, pace)
        if i in (133, 639):
            y -= 13
        if i == 742:
            y *= 0.48
        if i == 674:
            y *= 0.78
        z += sin(rad(slope)) * y
        feet[s] = y, z, a, u
        height = min(height, z + sqrt(85.9**2 - y * y))
    f = Frame(
        center + v(0, 0, height + base),
        lean(lean_angle),
        yaw=138 if tread else 61 if i != 742 else 35,
        duration=duration,
        elevation=19 if i == 742 else 11,
    )
    f.head(lean(lean_angle * 0.52), Y)
    for s in SIDES:
        y, z, a, u = feet[s]
        ankle = center + v(10 * s, y, z + base)
        f.leg(s, ankle, ankle + 75 * Y, foot=lean(90 - slope + a), sole=lean(a - slope))
        if i not in (133, 191, 639, 674, 756):
            pump(f, s, u, not run)
    if tread:
        treadmill(f, slope, base)
    if i == 742:
        cone(f, v(0, 0, 0))
    if i in (133, 191, 639, 755, 756):
        sled(f, i)
    if i == 674:
        rickshaw(f, f.hip + 3 * Y - 11 * Z)
    if i == 862:
        f.box(v(0, 0, 2), (52, 143, 12), "wood", lean(-4), Y)
        for k in range(5):
            f.ball(
                v(27 * (1 if k % 2 else -1), k * 24 - 52, k * 2 + 5),
                (7, 10, 7),
                "metal",
            )
    return f


def rowing(p):
    # The legs accelerate the seat first. The upper body opens before the
    # elbows flex. On recovery that order is reversed.
    drive = at(p, (0, 0), (0.29, 1), (0.67, 1), (1, 0))
    swing = at(p, (0, 0), (0.18, 0), (0.38, 1), (0.56, 1), (0.77, 0), (1, 0))
    pull = at(p, (0, 0), (0.26, 0), (0.43, 1), (0.49, 1), (0.63, 0), (1, 0))
    hip = v(0, -47 * drive, 46)
    f = Frame(hip, lean(24 - 42 * swing), yaw=68, elevation=13, duration=3.0)
    handle = f.hip + 53.2 * f.up + mix(62 * Y - 17 * Z, 17 * Y - 20 * Z, pull)
    anchor = v(0, 123, 62)
    f.rod(anchor, handle, 0.75, "cable")
    f.rod(handle - 33 * X, handle + 33 * X, 2.1, "rubber")
    f.box(hip - 14 * Z, (37, 26, 8), "pad")
    f.box(v(0, 8, 24), (12, 166, 9), "metal")
    f.disc(v(0, 106, 38), X, 31, 20, "night")
    f.disc(v(0, 106, 38), X, 26, 22, "metal")
    f.disc(v(0, 106, 38), X, 23, 23, "rubber")
    f.disc(v(0, 106, 38), X, 7, 24, "blue")
    f.rod(anchor, v(0, 107, 53), 3.2)
    f.rod(v(0, 92, 50), v(0, 97, 88), 2)
    f.box(v(0, 97, 88), (19, 5, 14), "night")
    for s in SIDES:
        a = v(12 * s, 34, 26)
        f.leg(s, a, a + 66 * Z, foot=lean(32), sole=lean(-58))
        f.box(
            a - 10 * lean(-58) + 5 * lean(32), (15, 31, 5), "night", lean(-58), lean(32)
        )
        f.arm(s, handle + 26 * s * X, f.shoulder(s) - 43 * Y + 12 * s * X, axis=X)
    for y in (-68, 108):
        f.rod(v(0, y, 2), v(0, y, 23), 4)
        f.box(v(0, y, 3), (58, 12, 6), "night")
    return f


def bike(i, p):
    road = i == 131
    air = i == 127
    rec = i == 655
    crank = v(0, 61, 40) if rec else v(0, 16, 34)
    hip = v(0, 0, 63) if rec else v(0, 0, 98)
    f = Frame(
        hip,
        lean(-17 if rec else 44 if road else 14 if air else 25),
        yaw=66,
        duration=1 if air else 1.5,
    )
    f.head(lean(12 if not rec else -8), Y)
    f.box(hip - 12 * Z, (32, 35, 7) if rec else (21, 28, 6), "pad")
    if rec:
        f.box(hip + 27 * f.up - 13 * f.front, (39, 9, 65), "pad", f.up, f.front)
    f.rod(hip - 13 * Z, crank, 3, "night")
    f.disc(crank, X, 14, 13, "night")
    f.disc(crank, X, 10, 15, "metal")
    front = v(0, 83 if rec else 69, 33)
    rear = v(0, -38, 33)
    if road:
        for hub in (front, rear):
            for k in range(22):
                point = hub + 31 * lean((p + k / 22) * 360)
                edge = hub + 31 * lean((p + (k + 1) / 22) * 360)
                f.rod(point, edge, 2, "rubber")
                if k % 2 == 0:
                    f.rod(hub, point, 0.42, "metal")
            f.disc(hub, X, 4, 13, "blue")
        f.rod(rear, crank, 2, "night")
        f.rod(rear, hip - 24 * Z, 2.2, "blue")
        f.rod(hip - 25 * Z, v(0, 53, 75), 2.6, "blue")
        f.rod(crank, v(0, 53, 75), 3.1, "blue")
        f.rod(v(0, 53, 75), front, 2.5, "metal")
    else:
        f.box(v(0, 22, 4), (12, 128 if not rec else 160, 8), "night")
        f.rod(v(0, 0, 2), hip - 12 * Z, 4)
        f.rod(crank, front, 4, "metal")
        f.rod(front, front - 30 * Z, 4, "night")
        for y in (-27, front[1]):
            f.box(v(0, y, 4), (62, 12, 8), "night")
        f.disc(front, X, 30 if air else 25, 17, "night")
        f.disc(front, X, 26 if air else 19, 19, "metal")
        f.disc(front, X, 22 if air else 16, 21, "rubber")
        if air:
            for k in range(8):
                f.rod(front, front + 23 * lean(360 * p + 45 * k), 2.1, "blue")
        f.disc(front, X, 6, 23, "blue")

    for s in SIDES:
        phase = p + (s + 1) * 0.25
        pedal = crank + 17 * lean(360 * phase) + s * 15 * X
        ankle = pedal + 8 * Z - 7 * Y
        f.leg(s, ankle, ankle + 45 * Y + 45 * Z)
        f.box(pedal, (13, 19, 3), "rubber")
        f.rod(crank + 8 * s * X, pedal, 2)
        if rec:
            grip = v(27 * s, 13, 57)
            f.rod(grip - 19 * Y, grip + 11 * Y, 2, "night")
            f.rod(grip - 17 * Y, hip - 16 * Z, 2)
        elif air:
            grip = v(28 * s, 51 + 19 * sin(tau * phase), 126 + 3 * cos(tau * phase))
            f.rod(front + 14 * s * X, grip, 2.6)
            f.rod(grip - 16 * Z, grip + 8 * Z, 2.8, "rubber")
        else:
            grip = v(23 * s, 68, 95 if road else 107)
            f.rod(grip, grip - 23 * s * X, 2.3, "night")
            if s == 1:
                f.rod(grip - 23 * X, front if not road else v(0, 53, 75), 2.4)
        f.arm(
            s,
            grip,
            f.shoulder(s) - 50 * Z + 17 * s * X,
            axis=Z if air else Y if rec else X,
        )
    return f


def climber(i, p):
    elliptical = i == 161
    if elliptical:
        hip = v(0, 0, 110 + 3 * wave(p * 2))
    else:
        hip = v(0, 0, 117 + 4 * wave(p * 2))
    f = Frame(
        hip,
        lean(12 if not elliptical else 6),
        yaw=142,
        duration=1.65 if i != 840 else 2.2,
    )
    f.box(v(0, 13, 3), (72, 124, 6), "night")
    if not elliptical:
        # Step pitch is matched to the planted half of each foot cycle.
        phase = p * 2 % 1
        for k in range(-2, 5):
            t = k - phase
            # Clip returning steps at both ends of the machine. A full-size
            # tread must never appear abruptly at the phase boundary.
            lo, hi = max(-43, 4 + 31 * t - 15.5), min(78, 4 + 31 * t + 15.5)
            if hi - lo < 0.1:
                continue
            h = max(3, 34 + 19 * t)
            f.box(v(0, (lo + hi) / 2, (h + 3) / 2), (56, hi - lo, h - 3), "night")
            f.box(v(0, (lo + hi) / 2, h), (56, hi - lo, 2), "rubber")
            f.box(v(0, lo, h - 1), (56, min(hi - lo, 2), 2), "metal")
    else:
        f.disc(v(0, -51, 28), X, 25, 23, "night")
        f.disc(v(0, -51, 28), X, 18, 24, "blue")
    for s in SIDES:
        u = (p + (1 + s) * 0.25) % 1
        if elliptical:
            a = v(15 * s, 25 * cos(tau * u), 39 - 10 * sin(tau * u))
            grip = v(30 * s, 44 - 20 * cos(tau * u), 149)
            pedal = a - 10 * Z
            f.box(pedal + 6 * Y, (17, 40, 4), "rubber")
            f.rod(pedal - 12 * Y, v(s * 12, -51, 28), 3)
            f.rod(pedal + 24 * Y, grip + 11 * Z, 2.4)
            f.rod(grip - 14 * Z, grip + 14 * Z, 2.8, "rubber")
        else:
            if u < 0.5:
                y, h = 31 * (1 - u * 2), 34 + 19 * (1 - u * 2)
            else:
                y = at(u, (0.5, 0), (0.62, -5), (0.86, 18), (1, 31))
                h = at(u, (0.5, 34), (0.65, 55), (0.8, 64), (1, 53))
            a = v(s * 12, 4 + y, h + 9)
            grip = v(s * 33, 35, 131 if i == 160 else 122)
            f.rod(v(s * 33, 52, 5), grip + 12 * Y, 3)
            f.rod(grip + 12 * Y, grip - 22 * Y, 2.6, "rubber")
            f.rod(grip - 22 * Y, v(s * 33, -32, 5), 2.5)
            if i == 840:
                pump(f, s, u, True)
        f.leg(s, a, a + 66 * Y)
        if i != 840:
            f.arm(s, grip, f.shoulder(s) - 47 * Z, axis=Z if elliptical else Y)
    f.rod(v(0, 63, 29), v(0, 62, 165), 3)
    f.box(v(0, 60, 165), (33, 8, 21), "night", lean(15), Y)
    f.box(v(0, 56, 166), (24, 2, 13), "blue", lean(15), Y)
    return f


def skipping(p):
    # The rope and its turning wrists share a phase. A straight shaft would
    # strike the feet so the bowed middle follows a larger circular arc.
    a = 360 * p + 180
    jump = (0.5 + 0.5 * cos(tau * p)) ** 2
    f = Frame(v(0, 0, 86 + 20 * jump), lean(3), yaw=44, duration=1.03)
    for s in SIDES:
        f.leg(
            s,
            v(s * 10, 0, 8 + 18 * jump),
            v(10 * s, 44, 55),
            foot=lean(90 + 30 * jump),
            sole=lean(30 * jump),
        )
        handle = f.hip + s * 36 * X + 16 * Y + 8 * Z + 6 * lean(a)
        f.arm(s, handle, f.shoulder(s) - 54 * Z - 17 * Y, axis=X)
        f.rod(handle - 7 * X, handle + 7 * X, 1.7, "rubber")
    for k in range(24):

        def point(u):
            return (
                f.hip + 16 * Y + 8 * Z + 43 * cos(u) * X + (6 + 99 * sin(u)) * lean(a)
            )

        f.rod(point(k * tau / 48), point((k + 1) * tau / 48), 0.82, "band")
    return f


def lateral(i, p):
    skate = i == 754
    carioca = i == 286
    half = 1 if p % 1 < 0.5 else -1
    u = 2 * p % 1
    if skate:
        c = 22 * sin(tau * p)
        f = Frame(v(c, -9, 80 + 6 * wave(p * 2)), lean(31), yaw=33, duration=2.2)
    elif carioca:
        c = half * at(u, (0, -29), (0.45, 0), (1, 29))
        f = Frame(v(c, 0, 83 + 3 * wave(4 * p)), lean(8), yaw=29, duration=3.0)
    else:
        c = half * mix(-21, 21, ease(u))
        f = Frame(v(c, -16, 75), lean(23), yaw=21, duration=3.2)
    for s in SIDES:
        q = (p + 0.25 * (s + 1)) % 1
        if skate:
            x = c + s * (16 + 28 * wave(q))
            a = v(x, -29 * wave(q), 15 + 8 * wave(q))
            toe = unit(Y + 0.37 * s * X)
            f.leg(s, a, a + 58 * Y + s * 24 * X, foot=toe)
            f.box(a - 10 * Z + 7 * toe, (6, 29, 4), "night", Z, toe)
            for k in range(4):
                f.disc(a - 12 * Z + toe * (8 * k - 5), X, 3.8, 3.1, "blue")
            pump(f, s, q)
        elif carioca:
            if s == half:
                x = at(u, (0, -17), (0.21, -39), (0.57, 12), (1, 41))
                z = at(u, (0, 8), (0.11, 16), (0.23, 8), (0.49, 52), (0.75, 8), (1, 8))
                y = at(u, (0, 0), (0.21, -19), (0.5, 24), (0.8, 0), (1, 0))
            else:
                x = at(u, (0, -41), (0.2, -23), (0.36, -11), (0.81, 17), (1, 17))
                z = at(u, (0, 8), (0.3, 11), (0.5, 8), (0.8, 17), (1, 8))
                y = 0
            a = v(x * half, y, z)
            f.leg(s, a, a + 66 * Y)
            pump(f, s, q)
        else:
            lag = 0 if s == half else 0.4
            step = min(1, max(0, (u - lag) / 0.6))
            x = half * mix(-21, 21, ease(step)) + s * 19
            a = v(x, 0, 8 + 9 * sin(step * tau / 2))
            f.leg(s, a, a + 66 * Y + s * 23 * X, foot=unit(Y + s * 0.23 * X))
    if i == 151:
        clasp(f)
        left, right = [mix(f.legs[s][1], f.legs[s][2], 0.70) for s in SIDES]
        for s in SIDES:
            f.rod(left + 6 * s * Y, right + 6 * s * Y, 1.65, "band")
        for a in (left, right):
            f.disc(a, Z, 7, 5, "band")
    return f


def sprint_drill(i, p):
    if i == 522:
        gather = at(p, (0, 0), (0.21, 0.22), (0.47, 1), (0.57, 1), (0.87, 0), (1, 0))
        sprint = at(p, (0, 0), (0.57, 0), (0.78, 1), (1, 0))
        h = 92 - 41 * gather - 8 * sprint
        hip = v(0, -24 * gather + 12 * sprint, h)
        f = Frame(
            hip,
            lean(95 * gather + 22 * sprint),
            lean(90 + 95 * gather + 22 * sprint),
            yaw=65,
            duration=3.3,
        )
        f.head(lean(65 * gather + 10 * sprint), Y)
        front = v(-12, -7 * gather - 14 * sprint, 8 + 7 * sprint)
        rear = v(12, -52 * gather + 38 * sprint, 8 + 11 * gather + 51 * sprint)
        f.leg(-1, front, front + 65 * Y)
        f.leg(
            1, rear, rear + 65 * Y, foot=lean(90 + 44 * gather), sole=lean(44 * gather)
        )
        f.box(v(0, 27, 1), (107, 6, 2), "ice")
        target = mix(f.shoulder(1) - 64 * Z, v(22, 27, 4), gather) - f.shoulder(1)
        f.arm(
            1,
            f.shoulder(1) + unit(target) * min(66, sqrt(target @ target)),
            f.shoulder(1) - 44 * Y,
            palm=-Z,
            open=True,
        )
        f.arm(
            -1,
            f.shoulder(-1) + 64 * lean(180 + 67 * gather - 68 * sprint),
            hip + 30 * f.front,
        )
        return f

    hanging = i == 898
    hip = v(0, 0, 104 if hanging else 93)
    angle = 0 if hanging else 40
    f = Frame(hip, lean(angle), yaw=68 if hanging else 146, duration=1.55)
    if hanging:
        f.rod(v(-68, 0, 223), v(68, 0, 223), 2.2, "metal")
    else:
        f.box(v(0, 101, 93), (105, 5, 186), "ice")
    for s in SIDES:
        q = (p + 0.25 * (s + 1)) % 1
        u = at(q, (0, 0), (0.18, 1), (0.32, 1), (0.5, 0), (1, 0))
        start = 180 if hanging else 210
        k = f.socket(s) + 44 * lean(mix(start, 72 if hanging else 107, u))
        shin = mix(start, 184, u)
        foot = k + 42.1 * lean(shin)
        f.leg(
            s,
            foot,
            knee=k,
            foot=lean(shin - 90 if hanging else 128 - 38 * u),
            sole=lean(shin - 180 if hanging else 38 - 38 * u),
        )
        if hanging:
            f.arm(s, v(28 * s, 0, 223), axis=X)
        else:
            f.arm(s, v(s * 24, 95, 141), palm=Y, open=True)
    return f


def stair_load(p):
    t = wave(p)
    lift = min(1, t * 1.6)
    place = ease((t - 0.5) * 2)
    f = Frame(
        v(0, -17 * (1 - lift) + 17 * place, 43 + 43 * lift - 3 * place),
        lean(27 * (1 - lift) + 7 * place),
        yaw=136,
        duration=3.6,
    )
    press_feet(f, 30, 0.4)
    for k in range(2):
        platform(f, 53 + 39 * k, 37 * (k + 1), 76, 39)
    grip = v(0, 11 + 37 * place, 42 + 49 * lift - 12 * place)
    f.disc(grip - 31 * Z, Z, 13, 21, "night")
    f.rod(grip - 33 * Z, grip, 2.8)
    f.rod(grip - 18 * X, grip + 18 * X, 2, "metal")
    for s in SIDES:
        f.arm(s, grip + 10 * s * X, f.shoulder(s) - 33 * Y, axis=X)
    return f


def partner_pass(p):
    reach = at(p, (0, 0), (0.13, 1), (0.33, 1), (0.48, 0), (0.65, 1), (0.87, 1), (1, 0))
    travel = at(p, (0, 0), (0.13, 0), (0.33, 1), (0.65, 1), (0.87, 0), (1, 0))
    f = Frame(v(0, 0, 75 + 10 * reach), lean(20 - 11 * reach), yaw=75, duration=3.5)
    g = Frame(v(0, 213, 86), lean(-9), -Y)
    f.others.append(g)
    centers = []
    for body, forward, effort in ((f, 1, 1 - travel), (g, -1, travel)):
        for s in SIDES:
            a = body.hip + body.x * 13 * s * 1.0 + 20 * s * body.front
            a[2] = 8
            body.leg(s, a, a + body.front * 60)
        d = mix(27, 65, reach**2)
        c = body.hip + 52 * body.up + forward * d * Y
        centers.append(c)
        for s in SIDES:
            body.arm(
                s,
                c + s * 11 * body.x,
                body.shoulder(s) + s * 25 * body.x - 28 * Z,
                palm=-s * body.x,
                open=True,
            )
    f.ball(mix(*centers, travel) + 14 * Z * sin(tau * 0.5 * travel), 12, "blue")
    return f


def make(i, p):
    if i in GAIT:
        return gait(i, p)
    if i == 125:
        return rowing(p)
    if i in (126, 127, 131, 655):
        return bike(i, p)
    if i in (160, 161, 840):
        return climber(i, p)
    if i == 128:
        return skipping(p)
    if i in (151, 286, 754):
        return lateral(i, p)
    if i in (522, 523, 898):
        return sprint_drill(i, p)
    if i == 635:
        return stair_load(p)
    if i == 656:
        return partner_pass(p)
    raise KeyError(i)
