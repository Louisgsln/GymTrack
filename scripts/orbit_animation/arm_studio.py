"""Standing dumbbell studies on the same articulated figure as the catalogue."""

from math import acos, cos, pi, sin

from rig import Frame, X, Y, Z, cross, perpendicular, rad, unit, v

# Duration in seconds and fraction of the concentric lift used for the cover.
MOVES = {
    55: (3, 0.73),  # lateral raise
    62: (3, 0.68),  # hammer curl
    171: (5, 0.79),  # alternating hammer curl
    357: (3, 0.65),  # supinated curl
    411: (5, 0.76),  # alternating front raise
    809: (3, 0.36),  # shoulder press
    810: (3, 0.54),  # reverse curl
    830: (3, 0.28),  # neutral press
    905: (4, 0.72),  # Zottman curl
}
IDS = set(MOVES)


def ramp(t):
    return 0.5 - 0.5 * cos(pi * min(1, max(0, t)))


def phase(i, p):
    if i == 905:
        # Turn at the top and bottom while the elbow angle is held.
        a = ramp(p / 0.33) - ramp((p - 0.49) / 0.38)
        turn = ramp((p - 0.34) / 0.14) - ramp((p - 0.88) / 0.12)
        return (a, a), turn
    alternating = i in (171, 411)
    t = (2 * p) % 1 if alternating else p
    a = ramp(t / 0.41) - ramp((t - 0.49) / 0.485)
    if alternating:
        return ((a, 0) if p < 0.5 else (0, a)), 0
    return (a, a), 0


def curl(i, s, lift, turn):
    # Keep the inner discs clear of the thighs, including the Zottman turn.
    tilt = rad(14 + 0.6 * lift)
    upper = unit(v(s * 0.165, sin(tilt), -cos(tilt)))
    theta = rad(25 + 113 * lift)
    fore = unit(v(s * 0.11, sin(theta), -cos(theta)))
    palm = v(0, cos(theta), sin(theta))
    if i in (62, 171):
        palm = -s * X
    elif i == 810:
        palm = -palm
    elif i == 905:
        # The palm revolves about the forearm, never about a world axis.
        angle = -s * pi * turn
        palm = palm * cos(angle) + cross(fore, palm) * sin(angle)
    return upper, fore, palm


def make(i, p):
    duration, cover = MOVES[i]
    # Show the knuckles on the reverse curl and the inside of the neutral grip.
    yaw = {55: 7, 810: -28, 830: 10}.get(i, 19)
    f = Frame(yaw=yaw, elevation=7, duration=duration)
    ascent = 0.33 if i == 905 else 0.205 if i in (171, 411) else 0.41
    f.poster = ascent * acos(1 - 2 * cover) / pi
    amounts, turn = phase(i, p)
    for s, lift in zip((-1, 1), amounts):
        shoulder = f.shoulder(s)
        if i == 411:
            tilt = rad(14 + 73 * lift)
            upper = unit(v(s * 0.04, sin(tilt), -cos(tilt)))
            theta = tilt + rad(10)
            fore = v(0, sin(theta), -cos(theta))
            palm = v(0, -cos(theta), -sin(theta))
        elif i in (55, 809, 830):
            lateral = i == 55
            theta = rad(9 + 78 * lift if lateral else 84 + 88 * lift)
            forward = 0.75 if i == 830 else 0.29
            radial = v(s * cos(forward), sin(forward), 0)
            upper = radial * sin(theta) - Z * cos(theta)
            shoulder += v(-s * 2.35, 1.2, 3.1) * lift * (0.26 if lateral else 1)
            if lateral:
                fore = unit(upper + 0.241 * Y)
                palm = -radial * cos(theta) - Z * sin(theta)
            else:
                # Keep a soft elbow at lockout to avoid flipping the upper-arm
                # frame as the wrist, elbow and shoulder approach alignment.
                tilt = rad(1.5 + 4.5 * lift)
                fore = Z * cos(tilt) - radial * sin(tilt)
                palm = Y if i == 809 else -s * X
        else:
            upper, fore, palm = curl(i, s, lift, turn)

        elbow = shoulder + 31.7 * upper
        center = elbow + 34.7 * fore
        # Give the hand and the load the very same orthogonal grip frame.
        palm = perpendicular(fore, palm)
        axis = cross(palm, fore)
        f.arm(s, center, elbow=elbow, palm=palm, axis=axis, shoulder=shoulder)
        f.dumbbell(center, axis)
    return f
