"""Plate-loaded squat machines. The two yokes turn about opposite ends of the base."""

from math import cos, sin, sqrt, tau

from lower_base import SIDES, lean
from rig import Frame, X, Y, Z, cross, mix, solve, unit, v, wave

IDS = {907, 908, 909}


def _beam(f, a, b, width, depth, color="night"):
    """Rectangular tube in a sagittal plane, including horizontal spans."""
    length = sqrt((b - a) @ (b - a))
    f.box((a + b) / 2, (width, depth, length), color, b - a, cross(b - a, X))


def _base(f, rear, front, half):
    for s in SIDES:
        f.box(v(s * half, (front + rear) / 2, 6), (8, front - rear, 8))
    for y in (rear, front):
        f.box(v(0, y, 6), (2 * half + 20, 10, 8))
        for s in SIDES:
            f.box(v(s * (half + 4), y, 1.5), (14, 14, 3), "rubber")


def _axle(f, pivot, half):
    f.disc(pivot, X, 5, 2 * half, "metal")
    for s in SIDES:
        rim = pivot + s * half * X
        f.disc(rim, X, 7.5, 4)
        f.disc(rim + s * 2 * X, X, 5.3, 1.3, "blue")
        f.disc(rim + s * 3 * X, X, 2.4, 1, "metal")


def _load(f, center, half):
    f.disc(center, X, 2.5, 2 * (half + 23), "metal")
    for s in SIDES:
        collar = center + s * half * X
        f.disc(collar, X, 5.6, 3, "rubber")
        f.plate(collar + s * 4.7 * X, X, 20, 6, "night")
        f.plate(collar + s * 11 * X, X, 20, 6, "blue")
        f.disc(collar + s * 15 * X, X, 4, 2, "rubber")
        f.disc(collar + s * 23 * X, X, 2, 0.6)


def _stance(f, ankle, width, slope, turnout):
    sole, along = lean(-slope), lean(90 - slope)
    for s in SIDES:
        foot = along + turnout * s * X
        a = ankle + s * width * X
        f.leg(s, a, a + 75 * foot, foot=foot, sole=sole)
    if not slope:
        return
    deck = ankle - 11 * sole + 7 * along
    f.box(deck, (80, 63, 5), "night", sole, along)
    f.box(deck + 2.5 * sole, (78, 61, 1), "rubber", sole, along)
    for s in SIDES:
        for k in range(-4, 5):
            f.box(
                deck + 6 * k * along + 33 * s * X + 3 * sole,
                (9, 1.3, 0.7),
                "cable",
                sole,
                along,
            )
        for k in (-23, 23):
            leg = deck + 32 * s * X + k * along - 3 * sole
            _beam(f, v(leg[0], leg[1], 6), leg, 7, 7, "cable")
            f.disc(leg, X, 4.5, 10, "metal")


def _yoke(f, pendulum):
    """Back, headrest, shoulder pads and grips all share the rider's basis."""
    h, u, d = f.hip, f.up, f.front
    spine = h - 22 * d
    top = spine + 68 * u
    _beam(f, spine - 6 * u, spine + 76 * u, 10, 6)
    for height, length, width, offset in (
        (8, 24, 34, 18),
        (40, 38, 38, 16),
        (70, 20, 21, 16),
    ):
        f.box(h + height * u - offset * d, (width, 9.5, length), "pad", u, d)
    f.disc(top, X, 3.8, 44)
    for s in SIDES:
        shoulder = h + 18 * s * X
        f.box(shoulder + 64.5 * u, (15, 29, 8), "pad", u, d)
        f.box(shoulder + 69 * u - 5 * d, (11, 39, 3), "night", u, d)
        hand = shoulder + 4 * s * X + (29 * d + 67 * u if pendulum else 25 * d + 62 * u)
        axis = d if pendulum else unit(d - 0.22 * u)
        bend = hand - 10 * axis
        f.rod(shoulder + 12 * d + 69 * u, bend, 2)
        f.rod(bend, hand + 9 * axis, 1.9, "rubber")
        f.disc(hand + 9 * axis, axis, 2.2, 1.2, "metal")
        f.arm(s, hand, f.shoulder(s) - 35 * u + 8 * s * X, axis=axis)
    return top


def _rider(pivot, start, turn, tilt, yaw, elevation):
    # Rotate the entire carriage about the bearing. No translation along rails.
    offset = start - pivot
    hip = pivot + offset[1] * lean(90 + turn) + offset[2] * lean(turn)
    f = Frame(hip, lean(tilt + turn), yaw=yaw, elevation=elevation, duration=3.5)
    f.head(lean(0.7 * (tilt + turn)), Y)
    return f


def _pendulum(t):
    pivot = v(0, 65, 166)
    turn = -20 * t
    f = _rider(pivot, v(0, -64, 101), turn, -31, 73, 17)
    _stance(f, v(0, 0, 45), 16, 32, 0.2)
    _base(f, -114, 73, 32)
    top = _yoke(f, True)

    # The single long arm runs beside the rider, on the far side of the platform.
    f.box(v(0, 65, 9), (72, 12, 8))
    for s in SIDES:
        mast = pivot + s * 11 * X
        _beam(f, mast - 156 * Z, mast, 10, 12, "cable")
    _axle(f, pivot, 45)
    end = top - 40 * X
    f.rod(top, end, 4.8)
    f.rod(end, pivot - 40 * X, 5.4, "night")
    f.disc(end, X, 6.4, 13, "night")
    weight = top - 33 * f.front - 10 * f.up
    _beam(f, top, weight, 12, 10)
    _load(f, weight, 18)
    balance = pivot + 30 * lean(90 + turn) - 17 * lean(turn)
    _beam(f, pivot, balance, 9, 8)
    f.disc(balance, X, 7, 34)
    return f


def _v_squat(t):
    pivot = v(0, -133, 99)
    f = _rider(pivot, v(0, -34, 120), 25 * t, -14, 68, 13)
    _stance(f, v(0, 0, 42), 19, 16, 0.2)
    _base(f, -151, 41, 32)
    top = _yoke(f, False)
    _axle(f, pivot, 29)
    elbow = top - 30 * f.front
    load = f.hip - 36 * f.front - 21 * f.up
    f.box(v(0, -138, 6), (70, 8, 7))
    for s in SIDES:
        # Raked uprights carry the rear pivot inside the triangular swing arms.
        mast = pivot + s * 12 * X
        _beam(f, v(s * 12, -138, 8), mast, 9, 10, "cable")
        off = s * 23 * X
        _beam(f, pivot + off, elbow + off, 7, 7)
        f.disc(elbow + off, X, 3.8, 7)
        _beam(f, elbow + off, top + off, 7, 7)
        _beam(f, pivot + off, load + off, 8, 11)
        _beam(f, load + off, f.hip - 22 * f.front + off, 8, 10)
    f.disc(f.hip - 22 * f.front, X, 4.5, 51)
    _load(f, load, 30)
    return f


def _belt(f):
    center = f.hip + 10 * f.up
    # Short overlapping pads wrap around the hips, with a front buckle and eye.
    for k in range(16):
        angle = k * tau / 16
        radial = sin(angle) * X + cos(angle) * f.front
        offset = 16.7 * sin(angle) * X + 12.9 * cos(angle) * f.front
        f.box(center + offset, (7, 2.7, 10), "band", f.up, radial)
    buckle = center + 14 * f.front
    f.box(buckle, (10, 3, 8), "rubber", f.up, f.front)
    tab = buckle - 5 * f.up + 1.5 * f.front
    f.disc(tab, X, 2.8, 5, "metal")
    return tab


def _belt_squat(t):
    f = Frame(
        v(0, -3 - 18 * t, 123.5 - 46.5 * t),
        lean(5 + 13 * t),
        yaw=76,
        elevation=12,
        duration=3.25,
    )
    f.head(lean(3 + 5 * t), Y)
    _stance(f, v(0, 0, 39), 21, 0, 0.33)
    _base(f, -30, 114, 32)
    pivot = v(0, 114, 59)
    _axle(f, pivot, 36)
    for s in SIDES:
        # A slot between the decks lets the drawbar pass below the feet.
        f.box(v(s * 24, 2, 27), (34, 62, 6))
        f.box(v(s * 24, 2, 30), (33, 61, 2), "rubber")
        for y in (-20, 23):
            f.box(v(s * 32, y, 17), (8, 9, 18), "cable")
        f.box(v(s * 32, 114, 33), (9, 10, 54), "cable")
        f.box(v(s * 34, 49, 76), (7, 8, 138), "cable")
        grip = v(s * 24, 49, 144)
        f.disc(grip, X, 2.1, 18, "rubber")
        f.disc(grip + s * 13 * X, X, 3.4, 3, "metal")
        f.arm(s, grip, f.shoulder(s) - 35 * Z + 11 * s * X, axis=X, palm=-Z)
    f.box(v(0, 49, 8), (71, 10, 7))
    f.disc(v(0, 49, 144), X, 1.8, 72, "metal")

    # The eye is the lower intersection of the lever and taut chain circles.
    tab = _belt(f)
    eye = solve(pivot, tab, pivot - 100 * Z, 110, 43.5)
    along = unit(pivot - eye)
    normal = cross(X, along)
    tip = eye - 9 * normal
    _beam(f, pivot, tip, 8, 9)
    f.box(eye - 4 * normal, (6, 8, 11), "night", normal, along)
    f.disc(eye, X, 2.5, 8, "metal")
    _load(f, mix(pivot, tip, 0.4), 40)
    # Stagger the link planes by 90 degrees about the tension line.
    direction = unit(tab - eye)
    for k in range(9):
        link = mix(eye, tab, (k + 0.5) / 9)
        side = 1.55 * (X if k % 2 else cross(direction, X))
        end = 2.85 * direction
        for s in SIDES:
            f.rod(link + s * side - end, link + s * side + end, 0.8, "cable")
            f.rod(link + s * end - side, link + s * end + side, 0.8, "metal")
    return f


def make(i, p):
    return {907: _pendulum, 908: _belt_squat, 909: _v_squat}[i](wave(p))
