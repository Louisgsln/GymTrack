"""Headless instanced OpenGL studio with fixed camera bounds over a full rep."""

from math import cos, radians, sin
from pathlib import Path

import moderngl as gl
import numpy as np
from athlete import REPLACED, Athlete
from model import primitives
from rig import cross, v

HERE = Path(__file__).parent
CACHE = Path("artifacts/orbite-check/orbit-render")
RATIO = 16 / 9
TILE_RATIO = 192 / 168


def view(yaw, elevation):
    t, a = radians(yaw), radians(elevation)
    eye = v(sin(t) * cos(a), cos(t) * cos(a), sin(a))
    right = v(-cos(t), sin(t), 0.0)
    return np.array([right, cross(eye, right), eye], dtype="f")


def shader(context, source):
    a, b = (HERE / source).read_text().split("// Fragment")
    return context.program(vertex_shader=a, fragment_shader=b)


class Studio:
    def __init__(self, width=1024):
        ctx = self.ctx = gl.create_standalone_context()
        self.dim = (width, round(width / RATIO))
        vertex, fragment = (HERE / "lighting.glsl").read_text().split("// Fragment")
        self.program = ctx.program(vertex_shader=vertex, fragment_shader=fragment)
        self.athlete = Athlete(ctx, fragment)
        self.post = shader(ctx, "finish.glsl")
        self.quad = ctx.vertex_array(self.post, [])
        image = ctx.texture(self.dim, 4)
        depth = ctx.depth_texture(self.dim)
        depth.compare_func = ""
        depth.filter = (gl.NEAREST, gl.NEAREST)
        depth.repeat_x = depth.repeat_y = False
        joints = ctx.texture(self.dim, 1)
        joints.filter = (gl.NEAREST, gl.NEAREST)
        joints.use(2)
        self.post["joints"] = 2
        image.use(0)
        depth.use(1)
        self.post["scene"] = 0
        self.post["depth"] = 1
        self.scene = ctx.framebuffer([image, joints], depth)
        self.final = ctx.simple_framebuffer(self.dim)
        self.batches = {}
        with np.load(CACHE / "figure.npz") as data:
            for name in data.files:
                if not name.endswith("_faces"):
                    self.register(name, data[name], data[name + "_faces"])
        for args in primitives():
            self.register(*args)

    def register(self, name, vertices, faces):
        ctx = self.ctx
        pts = vertices[:, :3]
        mid, extent = (pts.min(0) + pts.max(0)) / 2, (pts.max(0) - pts.min(0)) / 2
        if name in REPLACED:
            # Only the bounding boxes of these meshes inform the camera.
            self.batches[name] = (None, None, mid, extent)
            return
        buf = ctx.buffer(reserve=512 * 25 * 4, dynamic=True)
        layout = [
            (ctx.buffer(vertices.tobytes()), "3f 3f", "pos", "normal"),
            (
                buf,
                "3f 3f 3f 3f 3f 4f 4x 1f 16x /i",
                "origin",
                "ax",
                "ay",
                "az",
                "paint",
                "detail",
                "surface",
            ),
        ]
        vao = ctx.vertex_array(self.program, layout, ctx.buffer(faces.tobytes()))
        self.batches[name] = (buf, vao, mid, extent)

    def bounds(self, frames):
        points = []
        # Project the bounding cages of every prop and every articulated segment.
        signs = np.array(
            [[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], "f"
        )
        for frame in frames:
            for key, items in frame.instances.items():
                _, _, mid, r = self.batches[key]
                cage = (signs * r + mid) @ items[:, 3:12].reshape(-1, 3, 3)
                points.append((items[:, None, :3] + cage).reshape(-1, 3))
        return np.concatenate(points)

    def cameras(self, frames, yaw, elevation, dual=True):
        points = self.bounds(frames)

        def camera(angle, tilt):
            orientation = view(angle, tilt)
            q = points @ orientation.T
            lo, hi = q.min(0), q.max(0)
            return orientation, (lo + hi) * 0.5, hi - lo

        first = camera(yaw, elevation)
        # Second, complementary angle where both views can stay legible.
        second_yaw = yaw - 78 if yaw % 180 > 48 else yaw + 78
        target = frames[0].primary
        if (
            target
            in {
                "back",
                "lats",
                "traps",
                "lower_back",
                "rear_delts",
                "triceps",
                "hamstrings",
                "glutes",
                "calves",
            }
            and abs(yaw) <= 90
        ):
            second_yaw = yaw + (85 if yaw >= 0 else -85)
        # Expose the sternum above a bench without losing the side view.
        lift = 19 if target in {"chest", "upper_chest"} else 6
        second = camera(second_yaw, min(46, elevation + lift))
        views = [first]
        if (
            dual
            and max(first[2][0], second[2][0]) < max(first[2][1], second[2][1]) * 1.04
        ):
            views.append(second)
        # Single views are center-cropped to a tile after rendering.
        visible_ratio = RATIO if dual else TILE_RATIO
        span = (
            max(max(ext[1], ext[0] * len(views) / visible_ratio) for _, _, ext in views)
            * 1.075
        )
        self.cams = []
        self.span = span
        for j, (orientation, center, extent) in enumerate(views):
            center[1] -= span * 0.012
            center[0] += span * RATIO * (0.5 - (j + 0.5) / len(views))
            proj = np.eye(4, dtype="f")
            proj[:3, :3] = orientation
            proj[:3, 3] = -center
            proj[:3] *= np.array([[2 / (RATIO * span)], [2 / span], [-2 / 1400]], "f")
            self.cams.append((proj, orientation))
        if not np.isfinite(span) or span < 1:
            raise ValueError("invalid camera bounds")

    def draw(self, frame):
        ctx = self.ctx
        self.scene.use()
        ctx.enable(gl.DEPTH_TEST)
        self.scene.clear(1.0, 1.0, 1.0, alpha=0.0, depth=1.0)
        batches = []
        for name, instances in frame.instances.items():
            if name in REPLACED:
                continue
            buf, vao, _, _ = self.batches[name]
            buf.write(instances)
            batches.append((vao, len(instances)))
        contacts = []
        for proj, orientation in self.cams:
            self.program["camera"].write(proj.T.copy())
            self.program["orient"].write(orientation.T.copy())
            self.athlete.draw(frame, proj, orientation)
            for vao, count in batches:
                vao.render(instances=count)
            for x, y, z, r, w in frame.contacts[: 32 // len(self.cams)]:
                a, b, _, _ = proj @ [x, y, z, 1]
                contacts.append((a * 0.5 + 0.5, b * 0.5 + 0.5, r / self.span, w))
        self.final.use()
        ctx.disable(gl.DEPTH_TEST)
        self.post["span"] = self.span
        self.post["views"] = len(self.cams)
        self.post["count"] = len(contacts)
        self.post["contacts"].write(
            np.array(contacts + [(0, 0, 1, 0)] * (32 - len(contacts)), dtype="f")
        )
        self.quad.render(vertices=3)
        return np.frombuffer(self.final.read(components=4), np.uint8).reshape(
            self.dim[1], self.dim[0], 4
        )[::-1, :, :3]
