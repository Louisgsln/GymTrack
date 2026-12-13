"""Independent plate-loaded levers, based on the Pure Kraft 4385 and 4384."""

from math import acos, atan2, cos, hypot, sin

from fp_glutes import _base, _beam, _hub, _load, _step
from lower_base import SIDES, at, lean
from rig import Frame, X, Y, Z, rad, v

IDS = {922, 923}


def _lateral_raise(t):
    f = Frame((0, 0, 107), yaw=174, elevation=11, duration=3.25)
    _base(f, -15, 73, 32)
    _step(f, v(0, 5, 14), 63, 46)
    f.box(v(0, 5, 8), (51, 36, 5), "night")

    top = v(0, 37, f.shoulder(1)[2])
    _beam(f, v(0, 37, 5), top, 11)
    _beam(f, v(0, 73, 6), v(0, 58, 84), 9)
    _beam(f, v(0, 58, 84), v(0, 37, 84), 9)
    _beam(f, v(0, 26, 6), v(0, 72, 6), 8)
    f.box(top, (50, 10, 8), "night")
    f.rod(v(-27, 67, 45), v(27, 67, 45), 2.45)
    f.rod(v(0, 24, 8), v(0, 24, 43), 3.2, "cable")
    f.rod(v(0, 24, 41), v(0, 37, 41), 2.1, "night")
    f.disc(v(0, 24, 45), Z, 5, 2, "blue")

    # A rotary shaft runs along Y through each shoulder axis. Both the
    # forearm cuff and rear loading pin describe arcs about that shaft.
    theta = rad(12 + 73 * t)
    for s in SIDES:
        outer = s * X
        ankle = 14 * outer + 22 * Z
        f.leg(s, ankle, ankle + 46 * Y + 2 * outer, foot=Y + 0.1 * outer)
        arm = sin(theta) * outer - cos(theta) * Z
        normal = cos(theta) * outer + sin(theta) * Z
        forearm = cos(rad(23)) * arm + sin(rad(23)) * Y
        shoulder = f.shoulder(s)
        elbow = shoulder + 31.7 * arm
        f.arm(s, elbow + 34.7 * forearm, elbow=elbow, palm=-normal)

        spindle = shoulder + 22 * Y
        rear = shoulder + 49 * Y
        f.rod(spindle, rear, 3.15)
        _hub(f, spindle, Y, 5)
        _hub(f, rear, Y, 5)
        pin = rear + 26 * arm + 9 * normal
        _beam(f, rear, pin, 5)
        _load(f, pin, Y, 17)

        # A short angled link fastens to the forward face of the cuff.
        cuff = elbow + 16 * forearm
        link = cuff + 6.5 * (cos(rad(23)) * Y - sin(rad(23)) * arm)
        midpoint = spindle + 24 * arm
        _beam(f, spindle, midpoint, 3.8)
        f.rod(midpoint, link, 1.65, "cable")
        f.disc(cuff, forearm, 6.6, 8, "pad")
        for side in SIDES:
            f.disc(cuff + side * 3.8 * forearm, forearm, 6.9, 0.95, "blue")
        f.disc(link, normal, 2, 6, "metal")
    return f


def _hip_lever(f, s, joint, outer):
    # A short bell crank behind the seat turns a pull on the knee yoke
    # into lift of the weight horn. Solve for a fixed-length connecting rod.
    side = s * X
    pivot = v(s * 36, -56, 30)
    _beam(f, pivot, v(s * 36, -62, 5), 7)
    _hub(f, pivot, X)
    crank = 8
    initial = cos(rad(4)) * side - sin(rad(4)) * lean(106)
    link = joint + 11 * initial - (pivot + crank * Z)
    socket = joint + 11 * outer
    delta = socket - pivot
    cosine = (delta @ delta + crank**2 - link @ link) / (
        2 * crank * hypot(delta[1], delta[2])
    )
    angle = atan2(delta[2], delta[1]) + acos(cosine) - rad(90)
    lug = pivot + crank * (cos(angle) * Z - sin(angle) * Y)
    pin = pivot + 34 * (cos(angle) * Y + sin(angle) * Z)
    _beam(f, pivot, pin, 7)
    _beam(f, pivot, lug, 5)
    _load(f, pin, side, 20)
    f.rod(joint, socket, 2.7, "night")
    f.rod(socket, lug, 1.65)
    for point in (socket, lug):
        f.ball(point, 2.5, "cable")


def _abduction(t):
    f = Frame((0, 0, 73), lean(-24), yaw=13, elevation=27, duration=3.5)
    f.head(lean(-10), Y)
    _base(f, -67, 28, 46)
    # Reclining backrest and independent seat on the central column.
    f.box(v(0, -13, 30), (11, 12, 49), "night")
    f.box(v(0, 4, 56), (39, 32, 6), "cable")
    f.box(v(0, 4, 60), (43, 35, 7), "pad")
    back = f.hip + 30 * f.up - 16 * f.front
    f.box(back, (38, 8, 77), "pad", f.up)
    f.box(back - 5 * f.front, (33, 4, 76), "night", f.up)
    _beam(f, v(0, -66, 6), back - 7 * f.front, 9)
    _beam(f, v(0, -66, 6), v(0, 28, 6), 8)
    f.box(v(0, -6, 52), (61, 8, 7), "night")

    # A tilted axis raises the knee slightly as it sweeps out. The pad
    # and footrest stay fixed relative to the leg throughout the sweep.
    axis = lean(16)
    angle = rad(4 + 39 * t)
    for s in SIDES:
        side = s * X
        radial = cos(angle) * lean(106) + sin(angle) * side
        outer = cos(angle) * side - sin(angle) * lean(106)
        toe = cos(rad(16)) * radial + sin(rad(16)) * axis
        sole = cos(rad(16)) * axis - sin(rad(16)) * radial
        hip = f.socket(s)
        knee = hip + 44 * (cos(rad(8)) * toe + sin(rad(8)) * sole)
        ankle = knee + 42.1 * (sin(rad(17)) * toe - cos(rad(17)) * sole)
        f.leg(s, ankle, knee=knee, foot=toe, sole=sole)

        pad = knee - 5 * toe + 12.5 * outer
        mount = pad + 5 * outer
        f.box(pad, (8, 24, 23), "pad", axis, radial)
        f.box(mount, (3, 20, 23), "night", axis, radial)
        for end in SIDES:
            f.disc(pad + end * 11.5 * axis, radial, 4, 24, "pad")
        joint = hip - 35 * axis
        f.rod(joint, joint + 14 * axis, 3.5, "cable")
        _hub(f, joint, axis, 6)
        base = mount - ((mount - joint) @ axis) * axis
        _beam(f, joint, base, 5)
        _beam(f, base, mount, 6)
        step = ankle + 6 * toe - 8 * sole
        _step(f, step, 17, 34, sole, toe)
        rail = step + 14 * outer - 5 * sole
        _beam(f, base, rail, 5)
        _beam(f, rail, rail + 15 * toe, 5)
        for offset in (-8, 10):
            f.rod(rail + offset * toe, rail + offset * toe - 16 * outer, 2.5)

        # Hand support and the rear plate lever sit outside the seat.
        support = v(s * 32, -5, 88)
        _beam(f, v(s * 28, -6, 52), support, 6)
        grip = v(s * 32, 7, 103)
        f.rod(support, grip - 9 * Z, 2)
        f.disc(grip, Z, 2, 20, "rubber")
        f.disc(grip + 10 * Z, Z, 2.2, 1, "blue")
        f.arm(s, grip, f.shoulder(s) + 32 * side - 59 * Z, axis=Z)
        _hip_lever(f, s, joint, outer)
    return f


def make(i, p):
    t = at(p, (0, 0), (0.42, 1), (0.49, 1), (1, 0))
    f = {922: _lateral_raise, 923: _abduction}[i](t)
    f.poster = 0.46
    return f
