"""Orbit weight-stack machines. Dimensions in cm, axes follow rig.py."""

from math import cos, sin

from lower_base import SIDES, lean
from rig import Frame, X, Y, Z, rad, v, wave

IDS = {916, 917, 918}


def tower(f, x, y, lift):
    # Stationary guide rods, fixed lower plates and selected moving plates.
    base = v(x, y, 0)
    f.box(base + Z * 3, (44, 26, 6), "rubber")
    f.box(base + Z * 126, (42, 18, 8), "night")
    f.box(base + Z * 123 + 10 * Y, (31, 2, 2), "blue")
    for s in SIDES:
        f.rod(base + s * 10 * X, base + s * 10 * X + 122 * Z, 1.15)
        f.box(base + s * 19 * X + Z * 65, (4, 17, 119), "night")
        f.box(base + s * 19 * X + Z * 65 + Y * 9, (1.3, 1.1, 116), "metal")
    for k in range(14):
        loc = base + (9 + 4.7 * k + (lift if k >= 8 else 0)) * Z
        f.box(loc, (31, 16, 4.1), "pad" if k >= 8 else "night")
        if k == 8:
            f.rod(loc, loc + 10 * Y, 1.45, "blue")
    f.rod(base + (71 + lift) * Z, base + 123 * Z, 0.62, "cable")
    f.box(base * 0.5 + Z * 4, (abs(x), 8, 6), "night")


def handles(f):
    for s in SIDES:
        grip = f.hip + v(s * 29, 13, 1)
        f.rod(grip - 24 * Y, grip + 9 * Y, 1.9)
        f.rod(grip - 9 * Y, grip + 10 * Y, 2.2, "rubber")
        f.rod(grip - 11 * Y, f.hip - 15 * Z - 11 * Y, 2.5, "night")
        f.arm(s, grip, f.shoulder(s) + v(s * 13, -40, -25), axis=Y)


def leg_press(p):
    t = wave(p)
    # The seat and handles ride together on linear guides, the footplate stays fixed.
    hip = v(0, -36 * t, 53)
    f = Frame(hip, lean(-21), yaw=94, elevation=13, duration=3.25)
    f.head(lean(-9), Y)
    f.poster = 0.13
    tower(f, -59, -9, 31 * t)
    for y in (-70, 65):
        f.box(v(0, y, 3), (64, 13, 6), "rubber")
        f.box(v(0, y, 10), (49, 9, 12), "night")
    for s in SIDES:
        f.rod(v(s * 16, -70, 16), v(s * 16, 65, 16), 3.2)
        f.box(hip + v(16 * s, 5, -36), (11, 33, 11), "blue")
        f.rod(v(s * 18, 65, 8), v(s * 18, 64, 57), 3.8, "night")
        f.rod(v(s * 18, 56, 16), v(s * 18, 64, 52), 2.6, "metal")
    f.box(hip + v(0, 6, -25), (39, 36, 15), "night")
    f.box(hip + v(0, 7, -15), (43, 42, 9), "pad")
    pad = hip + 27 * f.up - 16 * f.front
    f.box(pad, (41, 9, 72), "pad", f.up)
    f.box(pad - f.front * 6, (31, 5, 76), "night", f.up)
    f.rod(hip - 21 * Z, pad - f.up * 28 - 6 * f.front, 3.6, "night")
    foot, sole = lean(11), lean(-79)
    ankle = v(0, 47, 42)
    plate = ankle + foot * 5 - sole * 12
    f.box(plate, (66, 8, 54), "night", foot)
    for k in range(-4, 5):
        f.box(plate + foot * k * 5.5 + sole * 4, (62, 1, 1.3), "metal", foot)
    for s in SIDES:
        f.leg(
            s, ankle + X * (s * 15), hip + Z * 56 + X * (s * 18), foot=foot, sole=sole
        )
    handles(f)
    return f


def seat(f):
    f.box(v(0, 11, 3), (57, 78, 6), "rubber")
    f.box(v(0, 10, 22), (21, 21, 34), "night")
    f.disc(v(0, 10, 34), Z, 13, 5, "blue")
    f.box(f.hip + v(0, 8, -15), (45, 37, 10), "pad")
    f.box(v(0, 55, 4), (49, 37, 8), "night")
    for s in SIDES:
        ankle = v(s * 14, 50, 16)
        f.leg(s, ankle, v(s * 15, 80, 68), hip=f.hip + s * 9.5 * X)
        f.box(v(s * 14, 55, 8), (17, 29, 1), "metal")


def rotary(p):
    # Supported pelvis and feet stay fixed. The shoulder yoke rotates about Z.
    angle = rad(39) * (wave(p) * 2 - 1)
    f = Frame(
        (0, 0, 57),
        front=v(-sin(angle), cos(angle), 0),
        yaw=25,
        elevation=23,
        duration=4.5,
    )
    f.pelvis = X, Y, Z
    f.twist = -angle
    seat(f)
    tower(f, -65, -16, 27 * wave(p))
    f.box(v(0, -16, 60), (38, 9, 28), "pad")
    f.rod(v(0, -16, 7), v(0, -16, 68), 3.5, "night")
    f.disc(v(0, 0, 30), Z, 25, 4, "metal")
    # Two rotating posts come up behind the shoulders, clear of the legs.
    for s in SIDES:
        side, ahead = s * f.x, f.front
        f.box(v(23 * s, 34, 55), (7, 23, 24), "pad")
        f.rod(v(23 * s, 34, 7), v(23 * s, 34, 53), 2.7)
        post = 36 * side - 22 * ahead
        f.rod(30 * Z, post + Z * 30, 2.8, "night")
        f.rod(post + Z * 30, post + Z * 105, 2.8, "night")
        f.rod(post + Z * 105, 36 * side + 21 * ahead + Z * 105, 2.5, "blue")
        f.rod(36 * side + 21 * ahead + Z * 105, 14 * side + 21 * ahead + Z * 105, 2.1)
        f.box(17 * side + 14 * ahead + Z * 105, (12, 9, 21), "pad", Z, ahead)
        grip = 28 * side + 32 * ahead + Z * 102
        f.rod(28 * side + 21 * ahead + Z * 105, grip + 8 * Z, 2)
        f.rod(grip - Z * 10, grip + Z * 10, 2, "rubber")
        f.arm(s, grip, grip + 25 * side - 66 * Z, axis=Z)
    return f


def back_extension(p):
    t = wave(p)
    f = Frame((0, 0, 57), lean(35 * (1 - t)), yaw=115, elevation=13, duration=3.5)
    f.pelvis = X, Y, Z
    seat(f)
    tower(f, -56, -17, t * 24)
    handles(f)
    roller = f.hip + 43 * f.up - 18 * f.front
    f.disc(roller, X, 7.5, 40, "pad")
    f.disc(roller, X, 2.5, 57, "metal")
    # Offside pivot shares the hip axis. The near side stays open for entry.
    axis = f.hip - X * 38
    f.rod(axis, axis - 53 * Z, 4, "night")
    f.rod(axis - 53 * Z, 4 * Z, 4, "night")
    f.rod(axis, roller - X * 38, 3.7, "blue")
    f.rod(roller - X * 38, roller - X * 20, 2.8)
    f.plate(axis, X, 8, 8, "night")
    f.box(f.hip - Y * 17, (41, 9, 20), "pad")
    f.rod(v(0, -17, 7), v(0, -17, 49), 3.2, "night")
    for s in SIDES:
        f.rod(v(19 * s, 35, 7), v(19 * s, 35, 68), 2.1)
        f.disc(v(12 * s, 35, 68), X, 5.7, 18, "pad")
    return f


def make(i, p):
    return {916: leg_press, 917: rotary, 918: back_extension}[i](p)
