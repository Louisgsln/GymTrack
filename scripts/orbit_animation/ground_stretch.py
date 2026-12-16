"""Assisted mobility, seated and lying stretches, and foam-roller placement."""

from ground_core import (
    SIDES,
    arc,
    back,
    behind,
    bench,
    cross_arms,
    line,
    partner,
    prone_leg,
    reach,
    rest,
    roller,
    straight,
    upright,
)
from rig import Frame, X, Y, Z, mix, unit, v, wave

LYING = {166, 168, 182, 428, 443, 446, 462, 494, 534, 540, 544, 545, 573, 605}
PRONE = {463, 467, 549, 574, 603, 638, 648, 728, 733}
SEATED = {
    221,
    302,
    330,
    424,
    442,
    610,
    614,
    621,
    629,
    697,
    699,
    706,
    707,
    708,
    710,
    711,
    716,
    858,
    874,
}
SMR = {167, 183, 253, 283, 427, 447, 511, 530, 620, 624, 649, 673}
IDS = LYING | PRONE | SEATED | SMR


def belt(f, point, grips, axis=X):
    f.rod(point - 6 * axis, point + 6 * axis, 1.3, "band")
    for s, h in zip(SIDES, grips):
        line(f, point + 6 * s * axis, h, "band", 1.25)
        f.arm(s, h, f.shoulder(s) + s * X * 27 - f.up * 42, axis=axis)


def lying(i, p):
    t = wave(p)
    hip = v(0, 0, 66 if i == 573 else 13)
    f = Frame(
        hip,
        -Y,
        Z,
        yaw=130 if i == 168 else 47 if i not in (494, 540) else 19,
        elevation=23 if i not in (446, 462, 494, 540) else 49,
        duration=4,
    )
    for s in SIDES:
        rest(f, s, hip[2] - 13)
    if i == 166:
        back(f, -1, 0)
        back(f, 1, 90, 90 - 88 * t)
        for s in SIDES:
            f.arm(
                s,
                reach(f.shoulder(s), v(10 + 8 * s, -6, 39)),
                hip - 16 * Y + 42 * s * X,
                open=True,
            )
    elif i == 168:
        contacts = []
        for s in SIDES:
            a = 34 + 13 * t
            thigh = arc(a, Z, s * X)
            ankle = hip + 86 * thigh + s * X * 9.5 + 5 * Y
            f.leg(s, ankle, hip + 42 * Y, foot=-Y, sole=-Z)
            contacts.append(ankle + Y * 6)
        partner(f, v(0, 64, 68), contacts[::-1], -Y, 32, False)
    elif i == 182:
        _, k, _ = back(f, -1, 72 + 32 * t, 91)
        f.leg(1, k + 7 * Z, hip + 61 * X + Z * 32, foot=-X, sole=-Y)
        for s in SIDES:
            h = k + 7 * s * X - 9 * Z
            f.arm(s, reach(f.shoulder(s), h), hip - 12 * Y + 43 * s * X, open=True)
    elif i in (428, 446, 462, 545):
        back(f, -1, 0)
        spread = -38 - 24 * t if i == 446 else 41 + 25 * t if i == 462 else 0
        angle = 72 + 23 * t if i in (428, 545) else 68
        d = arc(spread, arc(angle), X)
        ankle = f.socket(1) + 86 * d
        toes = arc(angle + 82)
        f.leg(1, ankle, hip + Z * 59, foot=toes, sole=d)
        if i == 545:
            partner(f, v(-44, 1, 44), [ankle - Z * 25, ankle], X, 30)
        else:
            point = ankle + toes * 15
            grips = [
                f.shoulder(s) + 57 * unit(point + s * 7 * X - f.shoulder(s))
                for s in SIDES
            ]
            belt(f, point, grips)
    elif i in (443, 605):
        if i == 443:
            f.yaw, f.elevation = 95, 1
        for s in SIDES:
            if i == 605 and s == -1:
                back(f, s, 0)
            else:
                back(f, s, 105 + 29 * t, 107 + 20 * t)
        for s in SIDES:
            knee = f.legs[s if i == 443 else 1][1]
            f.arm(
                s,
                knee + X * (s * 6) - Z * 6,
                f.shoulder(s) + X * s * 32 + Y * 34,
                open=True,
            )
    elif i in (494, 540):
        back(f, -1, 0)
        k = f.socket(1) + 44 * arc(32 + 34 * t, Z, -X)
        ankle = k + Y * 41 - Z * 9
        f.leg(1, ankle, knee=k, foot=-X, sole=Y)
        straight(f, 1, X, open=True)
        if i == 494:
            f.arm(
                -1, reach(f.shoulder(-1), k + Z * 4), f.hip - 52 * X + Z * 24, open=True
            )
        else:
            partner(f, v(-80, -27, 43), [k + 3 * Z, f.shoulder(-1) + 7 * Z], X, 70)
    elif i == 534:
        knees = []
        for s in SIDES:
            _, k, _ = f.leg(
                s,
                v(s * 6, 42, 10),
                hip + X * s * 52 + Z * (37 - 23 * t),
                foot=Y,
                sole=s * X,
            )
            knees.append(k + 6 * Z)
        partner(f, v(0, 86, 45), knees[::-1], -Y, 64)
    elif i == 544:
        back(f, -1, 0)
        k = f.socket(1) + 44 * unit(arc(86 + 25 * t) + X * 0.31)
        ankle = k - X * 42
        f.leg(1, ankle, knee=k, foot=-Y, sole=-Z)
        partner(f, v(-65, 8, 46), [ankle, k], X, 56)
    else:
        bench(f, v(-11, -9, 53), 36, 160)
        back(f, -1, 0)
        k = f.socket(1) + 44 * unit(arc(-33 - 5 * t) + X * 0.37)
        ankle = k + 42 * arc(-156 - 14 * t)
        f.leg(1, ankle, knee=k, foot=-Y, sole=Z)
        f.arm(1, ankle + 4 * X, f.shoulder(1) + X * 43 - Z * 31)
    return f


def prone(i, p):
    t = wave(p)
    side = i in (574, 648, 728, 733)
    hip = v(0, 0, 19 if side else 14)
    a = 6 + 15 * t if i == 603 else 6
    f = Frame(
        hip,
        arc(a),
        X if side else arc(a - 90),
        yaw=65 if side else 39,
        elevation=23 if i != 467 else 53,
        duration=3.8,
    )
    if side:
        root = f.socket(-1)
        knee = root + 44 * arc(58, -Y, X)
        f.leg(-1, knee + 42 * arc(-33, -Y, X), knee=knee, foot=X, sole=Y)
        if i in (574, 648):
            k = f.socket(1) + 44 * arc(5 + 11 * t, -Y, -X)
            ankle = k + 42 * arc(143 + 13 * t, -Y, -X)
            f.leg(1, ankle, knee=k, foot=Y, sole=-X)
            straight(f, -1, Y, open=True)
            if i == 574:
                f.arm(1, reach(f.shoulder(1), ankle), hip + Z * 54 - X * 26)
            else:
                h = f.shoulder(1) + 61 * unit(ankle - f.shoulder(1) + 17 * Z)
                line(f, h, ankle, "band", 1.5)
                f.arm(1, h)
        elif i == 728:
            f.yaw, f.elevation = 255, 20
            f.leg(1, f.socket(1) + 84 * unit(-Y - X * 0.26 - Z * 0.21), foot=X, sole=Y)
            h = f.shoulder(1) + 65 * arc(-18 + 15 * t, Y, Z)
            f.arm(1, h, open=True)
            f.arm(
                -1, reach(f.shoulder(-1), h - 9 * Y), f.shoulder(-1) + 38 * X, open=True
            )
        else:
            d = arc(69 + 20 * t, -Y, Z)
            knee = f.socket(1) + 44 * d
            f.leg(1, knee + 42 * d, knee=knee, foot=X, sole=Y)
            f.arm(
                1, reach(f.shoulder(1), knee + Y * 6), hip + 50 * Z + 24 * X, open=True
            )
            f.arm(-1, f.hip + 68 * f.up - 13 * Z, f.shoulder(-1) + X * 36, open=True)
        return f
    prone_leg(f, -1)
    for s in SIDES:
        sh = f.shoulder(s)
        f.arm(
            s,
            sh + Y * 32 - Z * (sh[2] - 4),
            hip + s * 64 * X + Y * 37 - Z * 8,
            palm=-Z,
            open=True,
        )
    if i == 467:
        for s in SIDES:
            straight(f, s, s * X - Z * 0.2, palm=-Z, open=True)
        k = f.socket(1) + 44 * unit(v(-0.28 - 0.9 * t, -0.85, 0.49 - 0.31 * t))
        ankle = k + 42 * arc(87 * t, Z, -X)
        f.leg(1, ankle, knee=k, foot=-X, sole=-Y)
    elif i == 638:
        _, _, ankle = prone_leg(f, 1, 0, 8 + 107 * t)
        partner(f, v(-65, -64, 45), [ankle, ankle + Y * 9], X, 65)
    else:
        a = 4 + 18 * t
        _, k, ankle = prone_leg(f, 1, a, 139 - 4 * t if i == 603 else 109 + 14 * t)
        if i == 549:
            partner(f, v(-70, -20, 45), [ankle, k], X, 65)
        if i == 603:
            f.arm(1, reach(f.shoulder(1), ankle), hip + X * 42 + Z * 29)
            f.arm(-1, hip - X * 10 - Z * 11, hip - 51 * X + 24 * Y, open=True)
        if i == 463:
            grips = [
                f.shoulder(s) + 60 * unit(ankle - f.shoulder(s) + Z * 34 + 12 * s * X)
                for s in SIDES
            ]
            belt(f, ankle, grips)
    return f


def sitting(i, p):
    t = wave(p)
    a = {
        424: 14 + 48 * t,
        442: 7 + 12 * t,
        706: 27 + 39 * t,
        708: 8 + 17 * t,
        710: 17 + 21 * t,
        711: 9 + 15 * t,
        858: 13 + 43 * t,
        874: 48 + 27 * t,
        699: 15 + 17 * t,
    }.get(i, 0)
    twist = 21 + 35 * t if i == 330 else 0
    hip = v(0, 0, 14)
    up = arc(27 * t, Z, -X) if i == 716 else upright(a)
    f = Frame(
        hip,
        up,
        arc(twist, arc(-a), X),
        yaw=48 if i != 330 else 126,
        elevation=19,
        duration=4.2,
    )
    if i == 610:
        f.yaw, f.elevation = 135, 8
    if i in (302, 424, 874):
        f.curve = -3 * t
        f.head(arc(11 + 27 * t, f.up, f.front), arc(11 + 27 * t, f.front, -f.up))
    for s in SIDES:
        root = hip + s * 9.5 * X
        if i in (424, 716):
            f.leg(
                s,
                v(s * 5, 32, 8),
                hip + 51 * s * X + 11 * Z,
                hip=root,
                foot=Y,
                sole=X * s,
            )
        elif i == 330 and s == 1:
            f.leg(s, v(-19, 33, 8), hip + 54 * Z + 4 * X, hip=root, foot=Y, sole=Z)
        elif i == 708 and s == 1:
            f.leg(s, v(-9, 33, 52), hip + 56 * X + Z * 32, hip=root, foot=-X, sole=Z)
        elif i in (697, 707, 708) or (i == 699 and s == -1):
            f.leg(s, v(s * 13, 57, 8), hip + Z * 69, hip=root)
        elif i == 706 and s == -1:
            f.leg(s, v(-3, 40, 9), hip - 51 * X + 9 * Z, hip=root, foot=Y, sole=-X)
        elif i == 442:
            f.leg(s, v(38 * s, 56, 8), hip + 44 * X * s + 41 * Z)
        elif i == 858:
            back(f, s, -3, spread=52)
        else:
            ankle = root + 85.8 * Y - 5 * Z
            toe, sole = Z, -Y
            if (i in (621, 629, 699, 711)) and s == 1:
                ankle += 9 * Z
                side = -1 if i == 621 else 1
                toe = arc(33 * t * side, Z, X) if i in (621, 629) else arc(71 + 26 * t)
                sole = Y
            f.leg(s, ankle, hip + Z * 55, foot=toe, sole=sole, hip=root)
    points = []
    if i == 442:
        f.ball(v(0, 54, 30), 30)
    for s in SIDES:
        sh = f.shoulder(s)
        if i == 221:
            behind(f, s, 7 - 33 * t)
            points.append(f.arms[s][1] - 4 * Y)
        elif i == 302:
            h = hip + 61 * Z + f.neck[2] * 18 - f.neck[1] * 9 + 4 * s * X
            f.arm(s, h, sh + Y * 41 + Z * 10, open=True)
        elif i == 330:
            h = v(27, -14, 4) if s == 1 else f.legs[1][1] + 3 * X
            f.arm(s, reach(sh, h), hip + Y * 34 - Z * 4 + 33 * s * X, open=True)
        elif i in (424, 716):
            if i == 716 and s == -1:
                f.arm(s, v(-40, 10, 5), hip - 61 * X, open=True)
            else:
                behind(f, s, 47)
        elif i == 442:
            f.arm(s, v(s * 25, 67, 42), v(s * 56, 48, 29), open=True)
        elif i in (610, 614) and s == 1:
            hand = sh + v(-14, -14, 4 - 7 * t)
            _, el, _ = f.arm(s, hand, sh + Z * 59 - Y * 11)
            points = [hand, mix(el, sh, 0.22 if i == 610 else 0.0)]
        elif i in (697, 707):
            d = arc(2 + 16 * t, -Y, Z) if i == 697 else arc(14 + 21 * t, X * s, -Y)
            straight(f, s, d, palm=-s * X if i == 697 else -Z, open=True)
            points.append(f.arms[s][2] + 4 * Z)
        elif i in (708, 710):
            points.append(sh + 4 * Z - 5 * Y)
            f.arm(
                s,
                reach(sh, hip + Y * 54 + s * 23 * X - Z * 5),
                hip + 38 * s * X,
                open=True,
            )
        elif i == 706:
            target = f.legs[1][2] + 5 * Z + X * s * 7
            f.arm(s, reach(sh, target), sh + X * 42 * s - Z * 22, open=True)
        elif i == 858:
            h = v(s * 21, 59 + 39 * t, 3)
            f.arm(s, reach(sh, h), hip + 27 * X * s + Y * 29, palm=-Z, open=True)
        elif i == 874:
            f.arm(s, v(s * 6, 29, 5), hip + s * X * 57 + Y * 37, open=True)
        elif i not in (621, 629, 699, 711):
            f.arm(s, hip + v(s * 23, 8, -9), hip + s * 46 * X - 11 * Y, open=True)
    if i in (621, 629, 699, 711):
        toe = f.legs[1][2] + 17 * f.feet[1][1]
        grips = [
            v((9 if i != 621 else -1) + 14 * s, 47 - 10 * t, 43 + 6 * t) for s in SIDES
        ]
        belt(f, toe, grips)
    if points:
        if i in (610, 614):
            partner(f, v(0, -62, 45), points, Y, 24)
        elif i == 697:
            partner(f, v(0, -116, 77), points, Y, 56, False)
        elif i == 707:
            partner(f, v(0, -74, 44), points, Y, 56)
        elif i == 221:
            partner(f, v(0, -72, 45), points, Y, 48)
        else:
            partner(f, v(0, -66, 74), points, Y, 75, False)
    return f


def rolling(i, p):
    t = wave(p)
    shift = 17 * (t - 0.5)
    if i == 183:
        hip = v(0, 0, 14)
        f = Frame(hip, upright(29 + 20 * t), arc(-29 - 20 * t), yaw=56, elevation=19)
        for s in SIDES:
            f.leg(s, v(s * 11, 59, 8), hip + 48 * Z)
        _, k, ankle = f.legs[1]
        roll = mix(k, ankle, 0.22 + 0.56 * t) + unit(v(0, 1, 0.75)) * 11
        roller(f, roll, X, 22, 4)
        line(f, roll - 25 * X, roll + 25 * X, "metal", 1.65)
        for s in SIDES:
            h = roll + 20 * s * X
            f.arm(s, h, f.shoulder(s) + s * X * 25 - Z * 32, axis=X)
        return f
    if i in (283, 427, 624):
        hip = v(0, shift, 27 if i == 624 else 24)
        f = Frame(hip, upright(-41), arc(41), yaw=63, elevation=21)
        c = v(0, shift * 0.5 + {283: 66, 427: 23, 624: 0}[i], 8)
        roller(f, c)
        for s in SIDES:
            if i == 624:
                if s == -1:
                    f.leg(s, v(-10, 54, 8), hip + 48 * Z)
                else:
                    f.leg(s, v(-12, 33, 56), hip + 56 * X + Z * 32, foot=-X, sole=-Y)
            else:
                f.leg(
                    s, hip + X * 10 * s + 85.8 * Y - 2 * Z, hip + Z * 39, foot=Z, sole=Y
                )
            f.arm(s, v(s * 25, -34, 3), hip + s * X * 42 - 45 * Y, palm=-Z, open=True)
        return f
    if i in (530, 673, 511):
        a = 24 if i == 530 else 8
        hip = v(0, shift, 19 if i == 530 else 21)
        f = Frame(
            hip,
            arc(a, -Y, Z),
            arc(12 if i == 511 else 0, arc(a, Z, Y), -X),
            yaw={530: 135, 511: 102}.get(i, 55),
            elevation=5 if i != 673 else 19,
        )
        c = v(-13 if i == 511 else 0, shift * 0.5 - (21 if i == 530 else 44), 8)
        roller(f, c)
        for s in SIDES:
            f.leg(s, v(11 * s, 60, 8), hip + Z * 53)
            if i == 511:
                straight(f, s, -Y if s == -1 else Y - 0.16 * Z, open=True)
        if i != 511:
            cross_arms(f)
        return f
    if i in (253, 447, 620):
        upper = i == 253
        hip = v(0, shift, 35 if upper else 40 if i == 447 else 44)
        a = 8 if upper else 17 if i == 447 else 9
        f = Frame(hip, arc(a), X, yaw=66, elevation=17)
        offset = 38 if upper else -21 if i == 447 else -59
        roller(f, v(0, shift * 0.5 + offset, 8), X)
        for s in SIDES:
            if s == -1 or upper:
                d = 13 if upper else 16 if i == 447 else 14
                f.leg(s, f.socket(s) - 85.9 * arc(d), foot=X, sole=Y)
            else:
                f.leg(s, v(32, shift - 33, 8), hip + X * 46 + Z * 24, foot=-Y, sole=Z)
            if s == 1:
                f.arm(
                    s,
                    reach(f.shoulder(s), v(36, shift + 24, 4)),
                    hip + X * 49 + 12 * Y,
                    palm=-Z,
                    open=True,
                )
            elif upper:
                straight(f, s, -Y - 0.07 * Z, open=True)
            else:
                el = f.shoulder(s) - 31.7 * Z
                f.arm(s, el + 34.7 * X, elbow=el, palm=-Z, open=True)
        return f
    hip = v(0, shift, 27)
    f = Frame(
        hip,
        arc(10),
        arc(-80),
        yaw=45 if i == 167 else 62,
        elevation=39 if i == 167 else 14,
    )
    if i == 167:
        roller(f, v(34, shift * 0.5, 8), Y, 35)
    else:
        roller(f, v(10, shift * 0.5 - 21, 8), X, 33)
    for s in SIDES:
        if i == 167 and s == 1:
            k = f.socket(s) + 44 * X
            f.leg(s, k - 42 * Y, knee=k, foot=-Y, sole=Z)
        else:
            prone_leg(f, s, -5 if s == -1 else -2)
        e = f.shoulder(s) - 31.7 * Z
        f.arm(s, e + 34.7 * Y, elbow=e, palm=-Z, open=True)
    return f


def make(i, p):
    if i in LYING:
        return lying(i, p)
    if i in PRONE:
        return prone(i, p)
    if i in SEATED:
        return sitting(i, p)
    return rolling(i, p)
