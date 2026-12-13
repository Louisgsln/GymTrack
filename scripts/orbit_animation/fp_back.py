"""Plate-loaded back machines. The handles, pads and loads all follow rigid levers."""

from math import cos, sin, sqrt, tan

from lower_base import SIDES, lean
from rig import Frame, X, Y, Z, cross, rad, unit, v, wave

IDS = {910, 911, 912}


def _beam(f, a, b, size=6, color="night"):
    d = b - a
    f.box((a + b) / 2, (size, size, sqrt(d @ d)), color, d, X)


def _seat(f, rear, front, span):
    f.box(v(0, rear, 4), (span * 2 + 5, 7, 6), "night")
    for y in (rear, front):
        for s in SIDES:
            f.box(v(s * span, y, 2), (11, 16, 4), "rubber")
    for s in SIDES:
        f.box(v(s * span, (rear + front) / 2, 4), (6, front - rear, 5), "cable")
        f.leg(s, v(s * 18, 45, 8), v(s * 18, 96, 55), foot=Y + 0.17 * s * X)
    f.box(v(0, 0, 4), (span * 2, 9, 6), "night")
    f.box(v(0, 0, 16), (11, 11, 24), "night")
    f.disc(v(0, 0, 28), Z, 6.3, 3, "blue")
    f.rod(Z * 28, f.hip - Z * 18, 4)
    f.box(f.hip + Y * 2 - Z * 21, (29, 29, 4), "night")
    f.box(f.hip + Y * 2 - Z * 17, (35, 33, 7), "pad")


def _hub(f, center, axis):
    f.disc(center, axis, 5.6, 8, "night")
    f.disc(center, axis, 4.2, 8.6, "metal")
    f.disc(center, axis, 3.2, 9, "blue")
    f.disc(center, axis, 1.5, 9.6, "rubber")


def _load(f, horn, axis):
    f.rod(horn, horn + 23 * axis, 2.45)
    f.disc(horn + 5 * axis, axis, 4.6, 3, "rubber")
    f.plate(horn + 9 * axis, axis, 17.5, 5)
    f.plate(horn + 14 * axis, axis, 17.5, 5, "pad")
    f.disc(horn + 17 * axis, axis, 4.1, 2, "blue")
    f.disc(horn + 23 * axis, axis, 2.5, 0.8, "rubber")


def _lever(start, end, axis, sweep, t):
    """Find the fixed pivot from a chord, then rotate offsets about its tilted axle."""
    a = rad(sweep)
    pivot = (start + end) / 2 + cross(axis, end - start) / (2 * tan(a / 2))
    c, d = cos(t * a), sin(t * a)

    def rotate(r):
        return c * r + d * cross(axis, r) + (1 - c) * (axis @ r) * axis

    return pivot, rotate


def _workarm(f, s, hub, axis, hand, grip, horn, foot, bend=0):
    out = s * axis
    upright = hub - 10 * out
    _beam(f, foot, upright, 7, "cable")
    f.rod(upright - 4 * out, hub, 3.6)
    _hub(f, hub, out)
    _beam(f, hub, horn)
    _load(f, horn, out)
    tip = hand + 19 * grip
    if bend:
        mid = (hub + tip) / 2 + bend * unit(cross(axis, tip - hub))
        _beam(f, hub, mid, 5)
        _beam(f, mid, tip, 5)
    else:
        _beam(f, hub, tip, 5)
    f.rod(tip, hand - 8 * grip, 1.6)
    f.disc(hand, grip, 1.9, 15, "rubber")
    f.disc(hand - 8 * grip, grip, 2.1, 1.5, "blue")


def _low_row(t):
    f = Frame((0, 0, 56), lean(12), yaw=131, elevation=7, duration=3.25)
    f.head(lean(6), Y)
    _seat(f, -22, 87, 32)
    f.box(v(0, 87, 4), (69, 7, 6), "night")
    f.box(v(0, 79, 104), (62, 5, 5), "cable")
    chest = f.hip + 35 * f.up + 17 * f.front
    f.box(chest, (23, 7, 32), "pad", f.up)
    f.box(chest + 5 * f.front, (17, 4, 29), "night", f.up)
    _beam(f, v(0, 86, 5), chest + 5 * f.front, 6, "cable")
    for s in SIDES:
        # A low, pronated start. Each handle diverges as the elbow passes the ribs.
        start, end = v(s * 24, 64, 67), v(s * 30, 25, 82)
        axis = unit(X + s * (6 / 39) * Y)
        pivot, turn = _lever(start, end, axis, -27, t)
        hub = pivot + s * 18 * axis
        hand = pivot + turn(start - pivot)
        grip = turn(unit(v(s, 0.05, -0.38)))
        horn = hub + turn(v(0, -53, 9))
        _workarm(f, s, hub, axis, hand, grip, horn, v(s * 32, 85, 5))
        shoulder = f.shoulder(s) + f.front * (2 - 3 * t)
        f.arm(s, hand, v(s * 49, -48, 50), axis=grip, palm=-Z, shoulder=shoulder)
    return f


def _front_pulldown(t):
    f = Frame((0, 0, 56), lean(-6), yaw=17, elevation=9, duration=3.5)
    _seat(f, -77, 52, 36)
    f.box(v(0, 26, 4), (8, 55, 6), "night")
    f.box(v(0, -52, 65), (73, 5, 6), "cable")
    f.box(v(0, 52, 34), (6, 7, 61), "night")
    _beam(f, v(0, 52, 64), v(0, 32, 69), 4, "metal")
    f.disc(v(0, 32, 69), X, 2.8, 52, "metal")
    for s in SIDES:
        f.disc(v(s * 14, 32, 69), X, 7.5, 21, "pad")
        f.disc(v(s * 25, 32, 69), X, 4.3, 2, "night")
        # The shoulder rises slightly at full reach, with palms facing the lifter.
        start, end = v(s * 18, 12, 174), v(s * 30, 23, 99)
        axis = unit(X + s * (12 / 75) * Z)
        pivot, turn = _lever(start, end, axis, -68, t)
        hub = pivot + s * 21 * axis
        hand = pivot + turn(start - pivot)
        grip = turn(s * X)
        horn = hub + turn(v(s * 9, -43, -35))
        _workarm(f, s, hub, axis, hand, grip, horn, v(s * 36, -65, 5), bend=11)
        shoulder = f.shoulder(s) + Z * (2.5 - 3 * t)
        pole = v(s * (34 + 12 * t), 35, 47)
        f.arm(s, hand, pole, axis=grip, palm=-Y, shoulder=shoulder)
    return f


def _belt(f, upper, lower, small, large):
    """Open belt with two external tangents between the driving and driven wheels."""
    delta = lower - upper
    ratio = (small - large) / sqrt(delta @ delta)
    along = unit(delta)
    across = cross(X, along)
    for center, r in ((upper, small), (lower, large)):
        f.disc(center, X, r, 4, "rubber")
        f.disc(center, X, r - 1.2, 4.4, "cable")
        _hub(f, center, X)
    for s in SIDES:
        n = ratio * along + s * sqrt(1 - ratio**2) * across
        _beam(f, upper + small * n, lower + large * n, 1.6, "rubber")


def _pullover(t):
    f = Frame((0, 0, 60), lean(-30), yaw=72, elevation=12, duration=3.75)
    _seat(f, -80, 52, 43)
    back = f.hip + 26 * f.up - 16 * f.front
    f.box(back, (33, 8, 67), "pad", f.up)
    f.box(back - 6 * f.front, (24, 5, 74), "night", f.up)
    f.box(back + 42 * f.up, (22, 9, 15), "pad", f.up)
    _beam(f, back - 36 * f.up - 6 * f.front, f.hip - 22 * Z - 10 * Y, 6)
    buckle = f.hip + 13 * f.front + 7 * f.up
    f.box(buckle, (29, 2, 5), "rubber", f.up)
    f.box(buckle + f.front, (7, 2, 5.3), "metal", f.up)
    # A single yoke follows the shoulder axis. Both elbow pads, the hand rest and
    # the relaxed hands move through the same angle without changing elbow flexion.
    sweep = 141 * t
    radial, tangent = lean(3 + sweep), lean(93 + sweep)
    fore, palm = lean(-59 + sweep), -lean(31 + sweep)
    elbow = f.shoulder(0) + sqrt(31.7**2 - (31 - 21.35) ** 2) * radial
    hand = elbow + sqrt(34.7**2 - 19**2) * fore
    rest = hand + 4 * palm
    f.rod(rest - 39 * X, rest + 39 * X, 2.1, "rubber")
    small, large = 7, 16
    for s in SIDES:
        out = s * X
        edge = buckle + 14 * out
        strap = f.hip + 20 * out + 5 * f.front + 5 * f.up
        anchor = f.hip + 17 * out - 8 * Y - 17 * Z
        for a, b in ((edge, strap), (strap, anchor)):
            d = b - a
            f.box((a + b) / 2, (5, 1.5, sqrt(d @ d)), "rubber", d, out)
        shoulder = f.shoulder(0) + 39 * out
        pad = elbow + 31 * out + 7.5 * tangent
        f.box(pad, (15, 6, 17), "pad", radial, tangent)
        f.box(pad + 4 * tangent, (16, 3, 17), "night", radial, tangent)
        bracket = pad + 8 * out + 4 * tangent
        _beam(f, shoulder, bracket, 5)
        f.rod(bracket, rest + 39 * out, 1.9, "night")
        f.arm(s, hand + 12 * out, elbow=elbow + 31 * out, palm=palm, open=True)
        # Clockwise shoulder rotation lifts the rear loading horns via a reduction.
        upper = shoulder + 10 * out
        lower = v(s * 49, -40, 34)
        _beam(f, v(s * 43, -80, 4), upper - 4 * out, 6, "cable")
        _beam(f, v(s * 43, 52, 4), upper - 4 * out, 6, "cable")
        _beam(f, v(s * 43, -40, 4), lower - 4 * out, 7)
        f.rod(shoulder, upper, 3.5)
        _belt(f, upper, lower, small, large)
        horn = lower + 8 * out + 40 * lean(-96 + sweep * small / large)
        _beam(f, lower + 7 * out, horn, 6)
        f.rod(lower - 8 * out, lower + 10 * out, 3)
        _load(f, horn, out)
    return f


def make(i, p):
    return {910: _low_row, 911: _front_pulldown, 912: _pullover}[i](wave(p))
