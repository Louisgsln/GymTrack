"""Jumps, obstacle clearance and changes of support."""

from math import cos, sin, sqrt, tau

from lower_base import SIDES, at, back_bar, bench, ease, lean, platform
from lower_cardio import cone, pump, stride
from rig import Frame, X, Y, Z, mix, rad, unit, v, wave

BOX = {162, 248, 373, 509}
TWO_STAGE = {249, 342, 524, 650}
STRIDE = {227, 738, 747, 751, 847}
SPLIT = {690, 790}
SKIP = {174, 393}
JUMP = {
    223,
    351,
    405,
    406,
    410,
    444,
    497,
    508,
    510,
    677,
    729,
    735,
    744,
    745,
    749,
    822,
    838,
    886,
}
IDS = BOX | TWO_STAGE | STRIDE | SPLIT | SKIP | JUMP


def clamp(a):
    return min(1, max(0, a))


def fly(p, start, stop):
    t = clamp((p - start) / (stop - start))
    return t, 4 * t * (1 - t)


def spring_arm(f, s, angle):
    down = -cos(rad(angle)) * Z + sin(rad(angle)) * unit(v(f.front[0], f.front[1], 0))
    hand = f.shoulder(s) + s * 6 * f.x + 65 * down
    f.arm(s, hand, hand - 38 * f.front - 32 * Z, open=True)


def fit(f, positions):
    # Bound hip height by the currently planted foot during changes of support.
    for s, a in positions.items():
        d = f.socket(s) - a
        f.hip[2] = min(f.hip[2], a[2] + sqrt(max(1, 85.8**2 - d[0] ** 2 - d[1] ** 2)))


def box_jump(i, p):
    seated = i == 373
    side = i == 509
    rebound = i == 248
    direction = X if side else Y
    gap = 67 if side else 58
    h = 34 if side else 43
    t, air = fly(p, 0.21, 0.44)
    push = at(
        p,
        (0, 1 if seated else 0),
        (0.13, 1),
        (0.21, 0),
        (0.42, 0),
        (0.495, 1),
        (0.62, 0),
        (1, 0),
    )
    leg_down = 0
    arm = at(
        p, (0, 0), (0.13, -48), (0.27, 143), (0.44, 86), (0.57, 35), (0.68, 0), (1, 0)
    )
    feet = {}
    if rebound or side:
        u, fall = fly(p, 0.60, 0.84)
        landing = at(p, (0, 0), (0.81, 0), (0.895, 1), (1, 0))
        push += landing
        air += 0.62 * fall
        x = t - u
        level = h * x
        for s in SIDES:
            progress = ease(t) - ease(u)
            feet[s] = (
                direction * gap * progress
                + 15 * s * X
                + (8 + h * progress + 64 * air) * Z
            )
        if rebound:
            arm += 75 * fall
    else:
        x = t - at(p, (0, 0), (0.64, 0), (0.79, 0.33), (0.925, 1), (1, 1))
        level = (
            h * (1 - at(p, (0, 0), (0.665, 0), (0.815, 1), (1, 1)))
            if p > 0.44
            else h * t
        )
        leg_down = at(
            p, (0, 0), (0.63, 0), (0.8, 1), (0.95, 0), (1, 1 if seated else 0)
        )
        for s in SIDES:
            q = clamp((p - (0.63 if s == -1 else 0.78)) / 0.16)
            progress = ease(t) - ease(min(1, q / 0.72))
            high = h * (ease(t) - ease((q - 0.38) / 0.62))
            feet[s] = (
                direction * gap * progress
                + 15 * s * X
                + (8 + high + 67 * air + 9 * sin(tau * q / 2)) * Z
            )
    hip = direction * gap * x + v(
        0, -(36 if seated else 22) * push, 92 + level + 45 * air - 39 * push
    )
    if not (side or rebound):
        hip += -9 * leg_down * Z
        if seated and p > 0.88:
            hip += (-36 * Y - 30 * Z) * ease((p - 0.88) / 0.12)
    f = Frame(
        hip,
        lean(27 * push + 12 * air + (27 if seated else 10) * leg_down),
        yaw=23 if side else 68,
        duration=2.2 if rebound else 3.5,
    )
    fit(f, feet)
    for s in SIDES:
        f.leg(
            s,
            feet[s],
            feet[s] + 64 * Y + s * 12 * X,
            foot=lean(90 + 17 * air),
            sole=lean(17 * air),
        )
        if seated:
            db = f.hip + 40 * f.up + 24 * f.front
            f.arm(s, db + 9 * s * X, db - Z * 38 + 24 * s * X, axis=X)
            if s == 1:
                f.dumbbell(db)
        else:
            spring_arm(f, s, arm)
    if seated:
        bench(f, -44, 43, 75, 33)
    if side:
        platform(f, 5, h, 55, 61, gap)
    else:
        platform(f, gap + 6, h)
    return f


def two_stage(i, p):
    # Drop or jump, rebound, stick the landing, then pivot for the return.
    skip = i == 249
    leap = i == 650
    depth = i in (342, 524)
    a = 34 if depth else 0
    b = 0 if depth else 36
    c = (54 if i == 342 else 38) if depth else 0
    direction = 1 if p % 1 < 0.5 else -1
    start, end = (-58, 65) if depth else (-63, 72)
    if direction == -1:
        start, end = end, start
        a, c = c, a
    phase = (p * 2) % 1
    q = min(1, phase / 0.83)
    turn = ease((phase - 0.83) / 0.17)
    heading = direction * (Y * cos(turn * tau / 2) + X * sin(turn * tau / 2))
    t, first = fly(q, 0.12, 0.37)
    u, second = fly(q, 0.435, 0.80)
    load = at(
        q,
        (0, 0),
        (0.08, 0.27),
        (0.12, 0),
        (0.35, 0),
        (0.402, 1),
        (0.443, 0),
        (0.78, 0),
        (0.87, 0.86),
        (1, 0),
    )
    arm = at(
        q,
        (0, 0),
        (0.12, 6),
        (0.27, 51),
        (0.4, -42),
        (0.57, 161 if leap else 136),
        (0.82, 63),
        (1, 0),
    )
    loc = start * (1 - t) + end * u
    level = mix(a, b, t) + u * (c - b)
    foot_level = mix(a, b, ease(t)) + (c - b) * ease(u)
    rise = first * (13 if depth else 39) + second * (50 if not skip else 35)
    lift = first * (29 if depth else 57) + second * (74 if depth else 52)
    pitch = rad(8 + 23 * load)
    f = Frame(
        v(0, loc, 92 + level + rise - 34 * load) - 18 * load * heading,
        cos(pitch) * Z + sin(pitch) * heading,
        heading,
        yaw=68,
        duration=5.0 if depth else 4.5,
        elevation=13,
    )
    feet = {}
    for s in SIDES:
        afoot = (
            12 * s * f.x
            + (start * (1 - ease(t)) + end * ease(u)) * Y
            + (8 + foot_level + lift + 8 * max(0, s * sin(tau * turn))) * Z
        )
        if skip:
            if s == -1:
                afoot += v(0, 32 * direction, 43) * at(
                    q,
                    (0, 0),
                    (0.28, 0.62),
                    (0.41, 0.78),
                    (0.64, 1),
                    (0.85, 0.56),
                    (1, 0),
                )
            else:
                afoot -= 14 * heading * first
        if depth and s == 1:
            afoot += first * (19 * heading - 7 * Z)
        feet[s] = afoot
    fit(f, feet)
    for s in SIDES:
        f.leg(s, feet[s], feet[s] + 67 * heading, foot=heading)
        if skip:
            spring_arm(f, s, 36 + 48 * s * sin(tau * q))
        else:
            spring_arm(f, s, arm)
    if depth:
        platform(f, -66, 34, 62, 47)
        platform(f, 70, 54 if i == 342 else 38, 65, 57)
    else:
        platform(f, 7, b, 65, 50)
    return f


def box_stride(i, p):
    cross = i in (227, 738, 847)
    side = i in (738, 747, 847)
    u = (2 * p) % 1 if cross else p
    lead = (1 if p % 1 < 0.5 else -1) if cross else 1
    t, jump = fly(u, 0.24, 0.77)
    drive = at(
        u,
        (0, 0),
        (0.12, -0.17),
        (0.38, 0.93),
        (0.5, 1),
        (0.65, 0.92),
        (0.865, -0.17),
        (1, 0),
    )
    switch = ease(t) if cross else 0
    h = 31 if i in (227, 738) else 39
    gap = 51 if side else 42
    height = 87 + (30 if i in (227, 738) else 57) * drive
    x = (-1 + 2 * switch) * lead * 29 if side else 0
    if side and not cross:
        x += 22 * drive
    y = 0 if side else gap * (0.42 + 0.44 * drive)
    f = Frame(
        v(x, y, height),
        lean(14 - 9 * drive),
        yaw=27 if side else 65,
        duration=(2.0 if i == 227 else 2.8) if cross else 1.8,
    )
    feet = {}
    for s in SIDES:
        grounded = 1 - switch if s != lead else switch
        if side:
            low = v(s * gap, 0, 8)
            high = v(s * 9, 0, h + 8)
        else:
            low = v(s * 13, 0, 8)
            high = v(s * 13, gap, h + 8)
        foot = mix(high, low, grounded)
        if cross:
            foot += jump * Z * (30 if i != 847 else 53)
            if i == 847 and s != lead:
                foot += jump * (26 * Y + 24 * Z)
        elif s == lead:
            foot += jump * 25 * Z
        else:
            foot += jump * (77 * Z + 36 * Y)
            if side:
                foot += 25 * jump * X
        feet[s] = foot
    fit(f, feet)
    for s in SIDES:
        f.leg(s, feet[s], feet[s] + 72 * Y)
        if i in (227, 738):
            pump(f, s, p + (1 + s) * 0.25)
        else:
            spring_arm(f, s, -28 + 159 * drive)
    if side:
        platform(f, 3, h, 42, 63)
    elif i == 227:
        bench(f, gap + 7, h, 85, 42)
    else:
        platform(f, gap + 7, h, 67, 48)
    return f


def split_jump(i, p):
    scissors = i == 690
    q = 2 * p % 1 if scissors else p
    s0 = (1 if p % 1 < 0.5 else -1) if scissors else 1
    t, jump = fly(q, 0.23, 0.77)
    split = 1 - 2 * ease(t) if scissors else 1 - jump
    power = at(q, (0, 0), (0.24, 1), (0.76, 1), (1, 0))
    f = Frame(
        v(0, 0, 50 + 34 * power + 42 * jump),
        lean(11 * (1 - power)),
        yaw=63,
        duration=2.6 if scissors else 1.7,
    )
    for s in SIDES:
        part = s * s0 * split
        a = v(11 * s, -6 + 43 * part, 14 - 6 * part + 42 * jump)
        heel = 23 * (1 - part)
        f.leg(s, a, a + 66 * Y, foot=lean(90 + heel), sole=lean(heel))
        if scissors:
            pump(f, s, p + (1 + s) * 0.25)
        else:
            spring_arm(f, s, -12 + 135 * jump)
    return f


def skipping(i, p):
    u = 2 * p % 1
    s0 = 1 if p % 1 < 0.5 else -1
    t, jump = fly(u, 0.12, 0.87)
    fast = i == 393
    offset = 0 if fast else s0 * (2 * ease(t) - 1) * 37
    if fast:
        jump = sin(tau * u) ** 2
    f = Frame(
        v(offset, 0, 85 + (14 if fast else 33) * jump),
        lean(11),
        yaw=59 if fast else 33,
        duration=1.5 if fast else 2.1,
    )
    if not fast:
        f.box(v(0, 0, 1), (5, 112, 2), "ice")
    for s in SIDES:
        q = (p + 0.25 * (s + 1)) % 1
        lift = wave(q) ** 1.5
        a = v(
            offset + 12 * s, 35 * lift - 8, 8 + lift * 50 + jump * (15 if fast else 34)
        )
        f.leg(s, a, a + 66 * Y, foot=lean(90 + 16 * jump), sole=lean(16 * jump))
        pump(f, s, q + 0.5)
    return f


def jump(i, p):
    single = i in (744, 745, 749)
    lateral = i in (508, 510, 729, 735, 745)
    forward = i in (223, 406, 410, 444, 744, 822)
    traveling = lateral or forward
    shuttle = forward or lateral
    finish_sprint = i == 729 and p > 0.63
    run_phase = (p - 0.63) / 0.37
    if i == 729:
        p = min(1, p / 0.63)
    u = 2 * p % 1 if shuttle else p
    lead = (1 if p % 1 < 0.5 else -1) if shuttle else 1
    t, air = fly(u, 0.26, 0.705)
    tuck = air * air
    dip = at(u, (0, 0), (0.15, 1), (0.26, 0), (0.705, 0), (0.806, 1), (1, 0))
    swing = at(u, (0, 0), (0.15, -52), (0.36, 134), (0.59, 97), (0.81, 21), (1, 0))
    h = 93 - 34 * dip + air * (44 if i in (351, 444, 497, 677, 749, 838) else 32)
    pitch = 25 * dip
    if i == 406:
        dip = at(
            u,
            (0, 0.24),
            (0.13, 1),
            (0.26, 0),
            (0.705, 0),
            (0.81, 1),
            (0.92, 0.24),
            (1, 0.24),
        )
        h, pitch = 92 - 47 * dip + 19 * air, 21 * dip
    if i == 405:
        h -= 9 * dip
    offset = v(0, 0, 0)
    angle = 0
    if lateral:
        distance = {508: 52, 510: 41, 729: 42, 735: 61, 745: 37}[i]
        offset = X * lead * (2 * t - 1) * distance
    if forward:
        distance = 68 if i == 822 else 51 if i == 406 else 55
        offset = Y * lead * (2 * t - 1) * distance
        turn = ease((u - 0.81) / 0.19)
        angle = tau * 0.5 * (turn + (1 if lead < 0 else 0))
    front = cos(angle) * Y + sin(angle) * X
    up = cos(rad(pitch)) * Z + sin(rad(pitch)) * front
    run = 0
    hip = offset - 22 * dip * front + h * Z
    if finish_sprint:
        # Keep the landing site fixed while accelerating for two strides.
        u = run_phase
        run = min(ease(u / 0.15), ease((1 - u) / 0.2))
        hip += run * ((-8 + 9 * wave(4 * u)) * Z + 12 * Y)
        up = lean(21 * run)
    f = Frame(
        hip,
        up,
        front,
        yaw=22 if lateral or i == 838 else 68 if forward or i == 351 else 48,
        duration=4.2 if i == 729 else 3.4 if shuttle else 1.8,
    )
    feet = {}
    angles = {}
    for s in SIDES:
        extra = 12 if traveling else 5
        a = offset + f.x * s * (12 if single else 16) + Z * (8 + air * (38 + extra))
        toe_angle = 24 * air
        if forward:
            a += Y * lead * 2 * distance * (ease(t) - t)
            a += Z * (8 * max(0, s * sin(tau * turn)))
        if lateral:
            a += X * lead * 2 * distance * (ease(t) - t)
            if i == 508:
                a += -Y * 18 * air + Z * 18 * max(0, s * lead * (1 - 2 * t))
        if i in (351, 749):
            # Heels curl toward the glutes while the thighs stay near vertical.
            k = f.socket(s) + 44 * lean(180 - 14 * dip - 8 * air)
            kick = 180 + 122 * tuck
            lifted = k + 42.1 * lean(kick)
            a = mix(a, lifted, air)
            toe_angle = 104 * tuck
        if i == 497:
            a += 38 * tuck * Z + 36 * tuck * Y
            toe_angle = 5 * tuck
        if i in (410, 444, 223):
            a += 22 * tuck * Z
        if i == 838:
            a += 53 * s * X * air + 22 * tuck * Z
        if i in (406, 822):
            a += front * (-20 + 40 * t) * air
            a[2] -= 18 * air if i == 406 else 4 * air
        if single and s == -1:
            a = f.socket(s) + 35 * front - 38 * Z
            toe_angle = 12
        if finish_sprint:
            q = (2 * u + (1 + s) * 0.25) % 1
            y, z, a0 = stride(q, True, 0.89)
            a = mix(a, offset + v(11 * s, y + 12, z), run)
            toe_angle = a0 * run
        feet[s] = a
        angles[s] = toe_angle
    fit(f, feet)
    for s in SIDES:
        pole = feet[s] + 66 * front + s * 9 * f.x
        angle = angles[s]
        f.leg(
            s,
            feet[s],
            pole,
            foot=cos(rad(angle)) * front - sin(rad(angle)) * Z,
            sole=cos(rad(angle)) * Z + sin(rad(angle)) * front,
        )
        if i == 886:
            continue
        if i == 405:
            hand = f.shoulder(-s) + 13 * f.front + 4 * s * X
            f.arm(s, hand, f.shoulder(s) - 35 * Z + 22 * Y)
        elif i == 406:
            f.arm(
                s,
                f.hip + 71 * f.up - 8 * f.front + s * 7 * f.x,
                f.shoulder(s) + s * 38 * f.x + 18 * f.front,
            )
        elif i == 497:
            hand = f.hip + 41 * f.up + 42 * f.front + s * 7 * X
            f.arm(s, hand, hand - 38 * Z + 28 * s * X, palm=-Z, open=True)
        elif i == 838:
            a = rad(8 + 132 * air)
            hand = f.shoulder(s) + 65 * (s * sin(a) * X - cos(a) * Z)
            f.arm(s, hand, f.shoulder(s) - 41 * Y, open=True)
        elif i == 677:
            spring_arm(f, s, -16 * dip + 175 * min(1, 1.35 * air))
        elif lateral:
            if finish_sprint:
                q = (2 * u + (1 + s) * 0.25) % 1
                pump(f, s, q)
                if run < 1:
                    rest = f.shoulder(s) - 64 * Z
                    f.arm(s, mix(rest, f.arms[s][2], run), f.shoulder(s) - 48 * Y)
            else:
                hand = (
                    f.shoulder(s)
                    + unit(
                        -Z * (1 - 1.6 * air) + 0.85 * air * lead * X + 0.55 * air * Y
                    )
                    * 64
                )
                f.arm(s, hand, f.shoulder(s) - 34 * Y, open=True)
        else:
            spring_arm(f, s, swing)
    if i == 886:
        back_bar(f)
    if i in (410, 510, 729, 744, 745):
        cone(f, v(0, 0, 0))
    if i == 223:
        bench(f, 0, 34, 76, 27)
    if i == 444:
        for s in SIDES:
            f.box(v(33 * s, 0, 2), (5, 47, 4), "metal")
            f.rod(v(33 * s, 0, 2), v(33 * s, 0, 39), 2.3)
        f.box(v(0, 0, 39), (72, 4, 8), "band")
    if i in (406, 822):
        f.box(v(0, 0, -1), (83, 204, 2), "wood")
        for k in range(-2, 3):
            y = k * 39
            for s in SIDES:
                f.box(v(s * 33, y, 0.25), (14, 2, 0.5), "ice")
    return f


def make(i, p):
    if i in BOX:
        return box_jump(i, p)
    if i in TWO_STAGE:
        return two_stage(i, p)
    if i in STRIDE:
        return box_stride(i, p)
    if i in SPLIT:
        return split_jump(i, p)
    if i in SKIP:
        return skipping(i, p)
    if i in JUMP:
        return jump(i, p)
    raise KeyError(i)
