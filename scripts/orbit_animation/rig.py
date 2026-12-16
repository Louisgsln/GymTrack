"""Cime skeleton and training equipment, in cm. Axes and grips in CONTRACT.md."""

import itertools
from math import cos, radians, sqrt, tau

import numpy as np


def v(x, y, z):
    return np.array((x, y, z), dtype=float)


X, Y, Z = np.eye(3)
rad = radians


def unit(a, fallback=Z):
    a = np.asarray(a, float)
    n = float(a @ a)
    return a / sqrt(n) if n > 1e-10 else fallback


def mix(a, b, t):
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def wave(p):
    return 0.5 - 0.5 * cos(tau * p)


def cross(a, b):
    x, y, z = a
    u, w, t = b
    return v(y * t - z * w, z * u - x * t, x * w - y * u)


def perpendicular(z, hint=Y):
    p = np.asarray(hint, float)
    p = p - z * (z @ p)
    if p @ p < 1e-8:
        p = cross(z, Z if abs(z[2]) < 0.92 else X)
    return unit(p)


def axes(up, front):
    z = unit(up)
    y = perpendicular(z, front)
    return cross(y, z), y, z


def solve(a, b, pole, length, distal):
    d = b - a
    n = max(0.001, sqrt(d @ d))
    direction = d / n
    # Keep both ends attached to the apparatus. Hyperextension is audited at export.
    t = (
        n * length / (length + distal)
        if n >= length + distal
        else (n * n + length * length - distal * distal) / (2 * n)
    )
    t = min(length, max(-length, t)) if n < length + distal else t
    side = perpendicular(direction, np.asarray(pole) - a)
    return a + direction * t + side * sqrt(max(0, length * length - t * t))


class Frame:
    def __init__(
        self, hip=(0, 0, 94), up=Z, front=Y, yaw=30, elevation=11, duration=3.0
    ):
        self.hip = np.asarray(hip, float)
        self.x, self.front, self.up = axes(up, front)
        self.yaw, self.elevation, self.duration = yaw, elevation, duration
        self.arms, self.legs, self.hands, self.feet = {}, {}, {}, {}
        self.neck = self.x, self.front, self.up
        self.objects, self.others = [], []

    def shoulder(self, s):
        return self.hip + self.up * 53.2 + self.x * (s * 21.35)

    def socket(self, s):
        return self.hip + self.x * (s * 9.5)

    def head(self, up, front):
        self.neck = axes(up, front)

    def arm(
        self,
        s,
        hand,
        pole=None,
        *,
        elbow=None,
        palm=None,
        axis=None,
        shoulder=None,
        open=False,
    ):
        a = self.shoulder(s) if shoulder is None else np.asarray(shoulder, float)
        b = np.asarray(hand, float)
        if pole is None:
            pole = a - self.front * 48 + self.x * s * 20 - self.up * 35
        c = solve(a, b, pole, 31.7, 34.7) if elbow is None else np.asarray(elbow, float)
        self.arms[s] = a, c, b
        self.hands[s] = palm, axis, open
        return self.arms[s]

    def leg(self, s, ankle, pole=None, *, knee=None, foot=Y, sole=Z, hip=None):
        a = self.socket(s) if hip is None else np.asarray(hip, float)
        b = np.asarray(ankle, float)
        if pole is None:
            pole = a + self.front * 50 + self.x * s * 6
        c = solve(a, b, pole, 44, 42.1) if knee is None else np.asarray(knee, float)
        self.legs[s] = a, c, b
        self.feet[s] = axes(sole, foot)
        return self.legs[s]

    def finish(self):
        for s in (-1, 1):
            if s not in self.arms:
                self.arm(
                    s, self.shoulder(s) + self.x * s * 8 - self.up * 65 + self.front * 6
                )
            if s not in self.legs:
                self.leg(
                    s,
                    self.socket(s) + self.x * s * 4.5 - Z * 86,
                    foot=self.front + self.x * s * 0.12,
                )
        for other in self.others:
            other.finish()
        return self

    def rod(self, a, b, r=2, color="metal"):
        a, b = np.asarray(a, float), np.asarray(b, float)
        self.disc((a + b) * 0.5, b - a, r, sqrt((b - a) @ (b - a)), color)

    def box(self, center, size, color="night", up=Z, front=Y):
        self.objects.append(
            (
                "box",
                np.asarray(center, float),
                axes(up, front),
                np.broadcast_to(size, (3,)),
                color,
            )
        )

    def ball(self, center, r, color="blue"):
        self.objects.append(
            (
                "sphere",
                np.asarray(center, float),
                (X, Y, Z),
                np.broadcast_to(r, (3,)),
                color,
            )
        )

    def disc(self, center, axis, r, depth, color="night"):
        if depth > 0.001 and r > 0.001:
            self.objects.append(
                (
                    "cylinder",
                    np.asarray(center, float),
                    axes(axis, Y),
                    (r, r, depth),
                    color,
                )
            )

    def plate(self, c, axis, r, width, color="night"):
        self.disc(c, axis, r, width * 0.86, color)
        self.disc(c, axis, r * 0.86, width * 0.91, "band")
        self.disc(c, axis, r * 0.79, width * 0.95, color)
        self.disc(c, axis, r * 0.48, width, color)
        self.disc(c, axis, 2.6, width + 0.5, "metal")

    def dumbbell(self, center, axis=X):
        c, u = np.asarray(center, float), unit(axis)
        self.disc(c, u, 1.52, 31, "metal")
        for s in (-1, 1):
            self.plate(c + u * (s * 11.3), u, 9.4, 8)
            self.disc(c + u * (s * 15.65), u, 2.4, 0.45, "ice")

    def kettlebell(self, center, axis=X, down=-Z):
        c, d = np.asarray(center, float), unit(down)
        u = perpendicular(d, axis)
        self.ball(c + d * 17, 10.5, "night")
        self.disc(c + d * 25, d, 6.6, 3, "rubber")
        self.disc(c, u, 1.65, 14, "metal")
        for s in (-1, 1):
            end = c + u * s * 7
            mid = end + d * 3 + u * s * 2
            self.rod(end, mid, 1.65)
            self.ball(end, 1.65, "metal")
            self.ball(mid, 1.65, "metal")
            self.rod(mid, c + u * s * 5 + d * 12, 1.65)
        self.disc(c + d * 17, cross(d, u), 4, 20, "blue")

    def barbell(self, center, axis=X, length=200, r=22, kind="straight"):
        c, u = np.asarray(center, float), unit(axis)
        y = perpendicular(u, Y)
        if kind == "ez":
            path = [
                (c + u * k + y * d)
                for k, d in [
                    (-length * 0.5, 0),
                    (-38, 0),
                    (-28, -4),
                    (-15, 3),
                    (0, 0),
                    (15, 3),
                    (28, -4),
                    (38, 0),
                    (length * 0.5, 0),
                ]
            ]
            for a, b in itertools.pairwise(path):
                self.rod(a, b, 1.65)
        elif kind == "trap":
            for s in (-1, 1):
                self.rod(c + u * s * 32 - y * 24, c + u * s * 32 + y * 24, 1.65)
                self.rod(c - u * 32 + y * s * 24, c + u * 32 + y * s * 24, 2.3)
                for k in (-1, 1):
                    self.rod(c + u * s * 32 + y * k * 24, c + u * s * 55, 2.3)
                self.rod(c + u * s * 55, c + u * s * length / 2, 2.1)
        else:
            self.disc(c, u, 1.58, length, "metal")
        for s in (-1, 1):
            self.disc(c + u * s * length * 0.42, u, 2.45, length * 0.165, "metal")
            self.disc(c + u * s * length * 0.34, u, 4.1, 3, "rubber")
            if r > 0:
                self.plate(c + u * s * (length * 0.34 + 5.25), u, r, 7.4, "blue")
                self.disc(c + u * s * (length * 0.34 + 10), u, 3.8, 2.5, "metal")
