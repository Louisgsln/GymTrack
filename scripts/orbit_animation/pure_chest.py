"""Incline and wide presses, and the reclined butterfly with independent levers."""

from math import cos, sin

from fp_back import _beam, _hub, _lever, _load, _seat
from lower_base import SIDES, lean
from rig import Frame, X, Y, Z, rad, unit, v, wave

IDS = {519, 920, 921}


def _rest(f, span):
    back = f.hip + 27 * f.up - 16 * f.front
    f.box(back, (31, 8, 71), "pad", f.up)
    f.box(back - 6 * f.front, (24, 5, 76), "night", f.up)
    f.box(back + 45 * f.up, (23, 9, 18), "pad", f.up)
    f.box(v(0, -24, 4), (span * 2, 7, 6), "night")
    _beam(f, back - 32 * f.up - 6 * f.front, f.hip - 22 * Z - 10 * Y, 6)
    _beam(f, back + 9 * f.up - 6 * f.front, Z * 6 - Y * 24, 7, "cable")


def _press(t, wide):
    f = Frame(
        (0, 0, 59),
        lean(-8 if wide else -12),
        yaw=6 if wide else 23,
        elevation=11,
        duration=3.25,
    )
    f.poster = 0.21 if wide else 0.24
    _seat(f, -43, 42, 63)
    _rest(f, 63)
    f.box(v(0, -43, 177), (132, 7, 7), "cable")
    f.box(v(0, -43, 69), (127, 6, 6), "night")
    for s in SIDES:
        outer = s * X
        top = v(s * 63, -43, 177)
        _beam(f, v(s * 63, -43, 5), top, 7, "cable")
        for height in (26, 62):
            root = v(s * 63, -43, height)
            f.rod(root, root + 17 * outer, 2.4)
            f.disc(root + 4 * outer, outer, 3.7, 2, "rubber")

        # A pair of skewed overhead axles gives a converging hand path. The
        # wide variant starts farther apart and travels slightly downwards.
        if wide:
            start, end = v(s * 43, 14, 105), v(s * 15, 53, 87)
            sweep, slope = 36, 0.49
        else:
            start, end = v(s * 37, 8, 103), v(s * 18, 46, 141)
            sweep, slope = 42, 0.13
        axis = unit(X + (start[0] - end[0]) * Y / (end[1] - start[1]))
        pivot, turn = _lever(start, end, axis, sweep, t)
        out = s * axis
        hub = pivot + (22 if wide else 14) * out
        support = hub + 10 * out
        _beam(f, top, support, 6, "cable")
        f.rod(support + 3 * out, hub - 5 * out, 3.3)
        _hub(f, hub, out)
        hand = pivot + turn(start - pivot)
        grip = turn(unit(outer - slope * Z))
        tip = hand + grip * 16
        # Offset the load ahead of each top bearing, so the discs rise even
        # during the downward stroke of the wide press.
        horn = hub + turn(v(24 * s, 32, -40) if wide else v(14 * s, 33, -44))
        _beam(f, hub, tip)
        _beam(f, hub, horn, 5)
        _beam(f, horn, tip + (hub - tip) * 0.25, 4)
        _load(f, horn, out)
        f.rod(tip, hand - 8 * grip, 1.65)
        f.disc(hand, grip, 1.9, 15, "rubber")
        f.disc(hand - 8 * grip, grip, 2.1, 1.5, "blue")
        shoulder = f.shoulder(s) + f.front * (3 * t - 1)
        pole = shoulder + v(s * (52 if wide else 38), -43, -30)
        f.arm(s, hand, pole, axis=grip, palm=turn(Y), shoulder=shoulder)
    return f


def _butterfly(t):
    f = Frame((0, 0, 48), lean(-50), yaw=5, elevation=23, duration=3.5)
    f.poster = 0.13
    _seat(f, -97, 16, 29)
    _rest(f, 29)
    f.box(v(0, -71, 4), (70, 7, 7), "night")
    angle = rad(17 + 83 * t)
    for s in SIDES:
        out = s * X
        sh = f.shoulder(s)
        # The handle sweeps a circle about the shoulder, leaving the elbow
        # slightly bent. Both arms are driven by their own inclined spindle.
        normal = cos(angle) * out + sin(angle) * f.front
        tangent = -sin(angle) * out + cos(angle) * f.front
        hand = sh + 62 * normal - 4 * f.up
        grip = f.up
        f.arm(s, hand, sh - 38 * tangent - 28 * f.up, axis=grip, palm=tangent)
        shaft = sh + 20 * f.up
        axle = shaft + 10 * f.up
        _beam(f, v(s * 29, -94, 4), axle, 7, "cable")
        f.rod(axle + 3 * f.up, shaft, 3.3)
        _hub(f, shaft, f.up)
        tip = shaft + 62 * normal
        _beam(f, shaft, tip, 5)
        _hub(f, tip, grip)
        f.rod(tip, hand - 8 * grip, 1.6)
        f.disc(hand, grip, 1.9, 15, "rubber")
        f.disc(hand - 8 * grip, grip, 2.1, 1.5, "blue")
        horn = shaft + 35 * normal - 27 * tangent
        _beam(f, shaft, horn)
        _load(f, horn, f.up)
    return f


def make(i, p):
    t = wave(p)
    if i == 920:
        return _butterfly(t)
    if i in (519, 921):
        return _press(t, i == 921)
    raise KeyError(i)
