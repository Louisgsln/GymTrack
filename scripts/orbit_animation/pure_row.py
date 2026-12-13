"""Standing linear carriage and seated high-row machines, in centimetres."""

from fp_back import _beam, _hub, _lever, _load, _seat
from lower_base import SIDES, lean
from rig import Frame, X, Y, Z, unit, v, wave

IDS = {518, 919}


def _pad(f, height, length):
    support = f.hip + f.up * height + f.front * 17
    f.box(support, (24, 8, length), "pad", f.up)
    mount = support + f.front * 5
    f.box(mount, (20, 3.5, length - 2), "night", f.up)
    return mount


def _grip(f, center, axis):
    f.rod(center - 8 * axis, center + 12 * axis, 1.65)
    f.disc(center, axis, 1.95, 15, "rubber")
    f.disc(center - 8 * axis, axis, 2.2, 1.4, "blue")


def _linear(t):
    # The sleeves, handle mounts and connecting yoke all move as one sled.
    # Its rails run at 55 degrees to the floor, perpendicular to the chest pad.
    f = Frame((0, 0, 88), lean(55), yaw=122, elevation=16, duration=3.5)
    f.head(lean(42), Y)
    lift = -f.front
    mount = _pad(f, 35, 38)
    foot = mount - lift * ((mount[2] - 6) / lift[2])
    _beam(f, foot, mount, 9)
    f.box(foot, (98, 9, 8), "night")
    f.box(v(0, -7, 2), (89, 46, 4), "rubber")
    f.box(v(0, 10, 4), (90, 8, 6), "night")
    for k in range(8):
        f.box(v(0, k * 5 - 28, 4), (87, 0.8, 0.8), "cable")

    grip_center = f.hip + 27 * f.up + (61 - 39 * t) * f.front
    carriage = grip_center + 27 * f.up + 8 * f.front
    # Offset the yoke to clear both stationary side spars along the whole rail.
    yoke = carriage + 10 * f.up
    f.box(yoke, (110, 6, 6), "night", f.up)
    for s in SIDES:
        out = s * X
        f.leg(s, v(s * 17, -15, 12), v(s * 21, 60, 53), foot=Y + 0.18 * out)
        # Structural spars lie inside the chrome linear bearings.
        center = carriage + 53 * out
        base = center - lift * ((center[2] - 7) / lift[2])
        top = base + 133 * lift
        f.rod(base, top, 2.35)
        f.disc(base + 49 * lift, lift, 3.8, 6, "rubber")
        for offset in range(31, 47, 3):
            f.disc(base + offset * lift, lift, 3.2, 1, "metal")
        _beam(f, base - 10 * out, top - 10 * out, 7, "cable")
        for end in (base, top):
            f.box(end - 5 * out, (18, 8, 5), "night", lift)
        f.box(v(43 * s, (base[1] + 8) / 2, 5), (8, base[1] - 1, 7), "night")
        f.box(v(43 * s, base[1], 3), (12, 14, 6), "rubber")
        _beam(f, v(43 * s, 9, 5), base + lift * 56 - 10 * out, 6, "cable")
        f.disc(center, lift, 4.7, 20, "night")
        _beam(f, center, center + 10 * f.up, 5)
        for d in SIDES:
            f.disc(center + d * 10 * lift, lift, 4.9, 2, "blue")
        _load(f, center, out)

        # Each handle pivots independently at the end of a stalk.
        hand = grip_center + 30 * out
        grip = unit(out + (0.25 + 0.45 * t) * f.up)
        stalk = hand + 9 * f.front
        _beam(f, yoke + 30 * out, stalk, 4)
        f.disc(stalk, f.front, 3.2, 6, "metal")
        f.rod(stalk, hand + 12 * grip, 2.2, "night")
        _grip(f, hand, grip)
        shoulder = f.shoulder(s) + f.front * (2 - 3 * t)
        f.arm(s, hand, v(s * 58, -35, 102), axis=grip, palm=-f.up, shoulder=shoulder)
    return f


def _high(t):
    f = Frame((0, 0, 56), lean(7), yaw=119, elevation=5, duration=3.5)
    f.head(lean(2), Y)
    _seat(f, -83, 72, 37)
    f.box(v(0, 72, 4), (76, 8, 6), "night")
    mount = _pad(f, 35, 34)
    _beam(f, v(0, 72, 5), v(0, 32, 69), 7, "cable")
    _beam(f, v(0, 32, 69), mount, 6, "metal")
    f.disc(v(0, 32, 69), X, 2.5, 52, "metal")
    start, end = v(0, 54, 155), v(0, 26, 96)
    pivot, turn = _lever(start, end, X, -45, t)
    f.box(pivot, (78, 7, 6), "night")
    for s in SIDES:
        out = s * X
        f.disc(v(14 * s, 32, 69), X, 7.5, 21, "pad")
        f.disc(v(25 * s, 32, 69), X, 4.1, 2, "night")

        # Independent left and right arms. A long forward lever lowers
        # the handle while the shorter rear horn rises about the same pivot.
        hub = pivot + 49 * out
        support = hub - 12 * out
        _beam(f, v(37 * s, -81, 5), support, 7, "cable")
        _beam(f, v(37 * s, -28, 5), support - 24 * Y - 77 * Z, 6)
        f.rod(support, hub, 3.4)
        _hub(f, hub, out)
        horn = hub + turn(v(0, -45, -35))
        _beam(f, hub, horn)
        _load(f, horn, out)

        # A small swivel at the end of each arm follows wrist rotation.
        tip = pivot + turn(start - pivot + 45 * out + Z)
        grip = turn(unit(out + (0.08 + 0.92 * t * (1 - t)) * Z))
        hand = tip - 12 * grip
        rise = tip + turn(30 * Z + 3 * out)
        _beam(f, hub, rise)
        _beam(f, rise, tip, 4)
        f.disc(tip, out, 2.8, 5.2, "cable")
        _grip(f, hand, grip)
        shoulder = f.shoulder(s) + (2 - 3 * t) * unit(Z + Y)
        f.arm(s, hand, v(s * 56, -34, 45), axis=grip, palm=-Z, shoulder=shoulder)
    return f


def make(i, p):
    return {518: _high, 919: _linear}[i](wave(p))
