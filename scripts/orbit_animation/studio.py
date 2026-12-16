"""Legacy Blender reference. Cime uses arm_studio.py for production loops. Build the athlete once and reuse the rig across poses."""

import argparse
import math
import sys
import time
from math import cos, pi, radians, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bpy
import sculpt
from mathutils import Matrix as M
from mathutils import Vector as V

parser = argparse.ArgumentParser()
parser.add_argument("exercise", nargs="+")
parser.add_argument(
    "--out", type=Path, default=Path("artifacts/orbite-check/orbit-render")
)
parser.add_argument("--size", type=int, default=960)
parser.add_argument("--samples", type=int, default=8)
parser.add_argument("--poses", type=float, nargs="+")
parser.add_argument("--frames", type=int, default=84)
parser.add_argument("--view", choices=["double", "solo", "thumb"], default="double")
parser.add_argument("--cpu", action="store_true")
parser.add_argument("--thumbnails", action="store_true")
args = parser.parse_args()
start = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.render.use_persistent_data = True
scene.cycles.samples = args.samples
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 1
scene.cycles.glossy_bounces = 2
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = False
scene.render.resolution_x = args.size
scene.render.resolution_y = round(
    args.size * (0.875 if args.view == "thumb" else 0.5625)
)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 16
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
if not args.cpu:
    gpu = bpy.context.preferences.addons["cycles"].preferences
    try:
        gpu.compute_device_type = "OPTIX"
    except TypeError:
        # Some Blender builds do not offer the OptiX backend. Use Cycles CPU.
        gpu.compute_device_type = "NONE"
    gpu.refresh_devices()
    for dev in gpu.devices:
        dev.use = dev.type == "OPTIX"
    if any(d.use for d in gpu.devices):
        scene.cycles.device = "GPU"
        scene.cycles.denoiser = "OPTIX"
        scene.cycles.denoising_use_gpu = True
scene.world = bpy.data.worlds.new("Studio sky")
scene.world.use_nodes = True
world = scene.world.node_tree.nodes.get("Background")
world.inputs[0].default_value = (0.55, 0.69, 1.0, 1.0)
world.inputs[1].default_value = 0.23


def surface(label, rgb, rough=0.42, metal=0, coat=0.0):
    mat = bpy.data.materials.new(label)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*rgb, 1.0)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    return mat


clay = surface("Porcelain", (0.404, 0.446, 0.519), 0.57, 0.14)
shorts = surface("Midnight weave", (0.009, 0.018, 0.054), 0.73, 0.0)
belt = surface("Hem", (0.025, 0.055, 0.148), 0.39)
blue = surface("Muscle | Ultramarine", (0.004, 0.045, 0.85), 0.37, 0.17, 0.08)
plate = surface("Urethane", (0.012, 0.022, 0.044), 0.295, 0.24, 0.14)
trim = surface("Cobalt", (0.012, 0.078, 0.69), 0.23, 0.29, 0.15)
rim = surface("Pewter", (0.085, 0.15, 0.25), 0.26, 0.55)
steel = surface("Machined steel", (0.57, 0.68, 0.77), 0.23, 0.82)
sole = surface("Sole", (0.45, 0.55, 0.72), 0.55)
ground = surface("Arctic", (0.19, 0.235, 0.355), 0.88)
nodes = ground.node_tree.nodes
shader = nodes.get("Principled BSDF")
shader.inputs["Emission Color"].default_value = (0.94, 1.2, 1.68, 1)
path = nodes.new("ShaderNodeLightPath")
ground.node_tree.links.new(
    path.outputs["Is Camera Ray"], shader.inputs["Emission Strength"]
)


def lathe(name, rings, mat, axis="Z", count=64, exponent=1):
    verts, faces = [], []

    def signed(x):
        return math.copysign(abs(x) ** exponent, x)

    for i, ring in enumerate(rings):
        z, rx = ring[:2]
        ry = ring[2] if len(ring) > 2 else rx
        for j in range(count):
            theta = j * 2 * pi / count
            x, y = rx * signed(cos(theta)), ry * signed(sin(theta))
            verts.append((x, y, z) if axis == "Z" else (z, x, y))
            if i:
                a = (i - 1) * count + j
                b = (i - 1) * count + (j + 1) % count
                faces.append((a, b, b + count, a + count))
    faces.extend(
        [tuple(reversed(range(count))), tuple(range(len(verts) - count, len(verts)))]
    )
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    for face in mesh.polygons:
        face.use_smooth = len(face.vertices) == 4
    return mesh


def place(mesh, transform=None):
    ob = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(ob)
    if transform is not None:
        ob.matrix_world = transform
    return ob


def orient(o, x, y, z):
    return M.Translation(o) @ M((x, y, z)).transposed().to_4x4()


def light(loc, power, size, tint, target=(0, 0, 1.0)):
    data = bpy.data.lights.new("Softbox", "AREA")
    data.energy = power
    data.shape = "DISK"
    data.size = size
    data.color = tint
    ob = bpy.data.objects.new("Softbox", data)
    scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (V(target) - V(loc)).to_track_quat("-Z", "Y").to_euler()


light((3.2, 3.8, 4.7), 500, 2.25, (1.0, 0.96, 0.935))
light((-2.4, -2.05, 3.8), 570, 2.4, (0.59, 0.78, 1.0))
light((-3.9, 1.45, 2.35), 119, 3, (0.72, 0.87, 1.0))
light((0.5, -4.0, 3.2), 400, 4.2, (0.7, 0.8, 1.0), (0, -3.0, 0))
bpy.ops.mesh.primitive_plane_add(size=350, location=(0, 0, -0.001))
bpy.context.object.data.materials.append(ground)
camera = bpy.data.cameras.new("Training")
camera.type = "ORTHO"
cam = bpy.data.objects.new("Training", camera)
scene.collection.objects.link(cam)
scene.camera = cam

# Shape library, reused by both views.
body = [
    sculpt.torso(clay),
    sculpt.head(clay),
    sculpt.legs(clay),
    sculpt.shorts(shorts),
    lathe(
        "Waistband",
        [
            (100.4, 16.35, 12.45),
            (100.65, 16.72, 12.8),
            (104.6, 16.3, 12.8),
            (105, 15.65, 12.45),
        ],
        belt,
        exponent=0.88,
    ),
]
shoes = [
    sculpt.shoe(shorts),
    lathe(
        "Rubber",
        [
            (0, 4.75, 12.95),
            (0.6, 5.48, 13.66),
            (2.64, 5.78, 13.92),
            (3.45, 5.51, 13.71),
        ],
        sole,
        exponent=0.73,
    ),
    lathe(
        "Outsole",
        [(0, 4.92, 13.26), (0.3, 5.45, 13.6), (0.98, 5.55, 13.7)],
        trim,
        exponent=0.75,
    ),
]
parts = [
    sculpt.upper(clay),
    sculpt.biceps(clay),
    sculpt.deltoid(clay),
    sculpt.forearm(clay),
    sculpt.grip(clay),
]
bar = lathe(
    "Brushed grip",
    [(-12, 1.6), (-6, 1.6), (-5.4, 1.41), (5.4, 1.41), (6, 1.6), (12, 1.6)],
    steel,
    "X",
)
weight = [
    lathe("Lock", [(5.68, 1.57), (5.92, 2.14), (7.7, 2.14)], rim, "X"),
    lathe(
        "Disc",
        [
            (6.85, 2.2),
            (7.23, 7.56),
            (7.54, 8.06),
            (8, 8.27),
            (13.67, 8.27),
            (14.26, 8.09),
            (14.58, 7.72),
            (14.58, 7.28),
            (14.41, 7.1),
            (14.2, 6.99),
            (14.2, 3.38),
            (14.49, 3.19),
            (14.49, 2.7),
            (14.16, 2.48),
        ],
        plate,
        "X",
    ),
    lathe("Rim", [(8.4, 8.255), (8.44, 8.30), (9.11, 8.30), (9.19, 8.25)], trim, "X"),
    lathe(
        "Face",
        [(14.16, 6.62), (14.36, 6.64), (14.41, 6.47), (14.4, 5.96), (14.16, 5.91)],
        trim,
        "X",
    ),
    lathe(
        "Hub",
        [(14.16, 2.39), (14.41, 2.37), (14.51, 2.13), (14.49, 1.58), (14.2, 1.36)],
        steel,
        "X",
    ),
    lathe("Bolt", [(14.18, 1.44), (14.26, 1.43)], rim, "X", 12),
]


class Athlete:
    def __init__(self):
        self.body = [place(mesh) for mesh in body]
        self.shoes = [[place(mesh) for mesh in shoes] for _ in range(2)]
        self.parts = [[place(mesh) for mesh in parts] for _ in range(2)]
        self.handle = [place(bar) for _ in range(2)]
        self.plates = [
            [[place(mesh) for mesh in weight] for _ in range(2)] for _ in range(2)
        ]

    def pose(self, ex, t, angle, dx):
        root = (
            M.Translation((dx, 0, 0))
            @ M.Rotation(radians(angle), 4, "Z")
            @ M.Scale(0.01, 4)
        )
        for obj in self.body:
            obj.matrix_world = root
        curl = ex in (
            "dumbbell-curl",
            "hammer-curl",
            "reverse-curl",
            "alternating-hammer-curl",
            "zottman-curl",
        )
        lateral = ex == "lateral-raise"
        press = ex in ("shoulder-press", "neutral-press")
        front_raise = ex == "front-raise"
        if not (curl or lateral or press or front_raise):
            raise ValueError(ex)
        for index, s in enumerate((-1, 1)):
            amount = t[index]
            turn = t[2]
            shoe = (
                root @ M.Translation((s * 14, -0.3, 0)) @ M.Rotation(-s * 0.105, 4, "Z")
            )
            for n, obj in enumerate(self.shoes[index]):
                obj.matrix_world = shoe @ M.Translation((0, 6.38 if n else 0, 0))
            b, bi, de, fore, grip = self.parts[index]
            bi.data.materials[0] = blue if curl else clay
            de.data.materials[0] = clay if curl else blue
            shoulder = V((s * 21.35, 0, 147.2))
            if curl:
                tilt = radians(8 + 0.6 * amount)
                arm = V((s * 0.106, sin(tilt), -cos(tilt))).normalized()
                theta = radians(18 + 113 * amount)
                ulna = V((s * 0.11, sin(theta), -cos(theta))).normalized()
                palm = V((0, cos(theta), sin(theta)))
                if ex in ("hammer-curl", "alternating-hammer-curl"):
                    palm = V((-s, 0, 0))
                elif ex == "reverse-curl":
                    palm.negate()
                elif ex == "zottman-curl":
                    # Supinate during ascent, rotate through neutral at the top.
                    palm = M.Rotation(-s * pi * turn, 3, ulna) @ palm
            elif front_raise:
                tilt = radians(13 + 74 * amount)
                arm = V((0, sin(tilt), -cos(tilt)))
                theta = tilt + radians(10)
                ulna = V((0, sin(theta), -cos(theta)))
                palm = V((0, -cos(theta), -sin(theta)))
            else:
                theta = radians((9 + 78 * amount) if lateral else (84 + 91 * amount))
                forward = 0.29 if ex != "neutral-press" else 0.75
                radial = V((s * cos(forward), sin(forward), 0))
                arm = radial * sin(theta) + V((0, 0, -cos(theta)))
                shoulder += V((-s * 2.35, 1.2, 3.1)) * (
                    amount if press else 0.26 * amount
                )
                if lateral:
                    ulna = (arm + V((0, 0.241, 0))).normalized()
                    palm = radial * (-cos(theta)) + V((0, 0, -sin(theta)))
                else:
                    tilt = radians(1.0 + 1.5 * amount)
                    ulna = V((-s * sin(tilt), -0.028, cos(tilt))).normalized()
                    palm = V((0, 1, 0)) if ex == "shoulder-press" else V((-s, 0, 0))
            elbow = shoulder + arm * 31.7
            center = elbow + ulna * 34.7
            right = (
                V((s, 0, 0))
                if front_raise
                else arm.cross(V((0, 1, 0))).normalized() * s
            )
            front = right.cross(arm) * s
            shoulder_base = root @ orient(shoulder, right, front, arm)
            b.matrix_world = de.matrix_world = shoulder_base
            flex = amount if curl else (1 - amount if press else 0)
            bi.matrix_world = (
                shoulder_base
                @ M.Translation((0, 0.41 * flex, 1.85 * flex))
                @ M.Diagonal((1 + 0.08 * flex, 1 + 0.17 * flex, 1 - 0.115 * flex, 1))
            )
            axis = ulna.cross(palm).normalized() * s
            normal = axis.cross(ulna) * s
            fore.matrix_world = root @ orient(elbow, axis, normal, ulna)
            hand = root @ orient(center, axis, normal, ulna)
            grip.matrix_world = self.handle[index].matrix_world = hand
            for j, sign in enumerate((-1, 1)):
                for section in self.plates[index][j]:
                    section.matrix_world = hand @ M.Diagonal((sign, 1, 1, 1))


athletes = [Athlete() for _ in range(2 if args.view == "double" else 1)]


def compose(ex, t):
    press = ex in ("shoulder-press", "neutral-press")
    lateral = ex == "lateral-raise"
    height = 2.49 if press else 2.08
    z = height * 0.5 - 0.105
    angle = 7 if lateral else 19
    if args.view == "double":
        offset = 0.796 if lateral else 0.757
        athletes[0].pose(ex, t, angle, offset)
        athletes[1].pose(
            ex,
            t,
            (-132 if lateral else -69 if press else -77),
            -1.19 if lateral else -1.01 if ex == "front-raise" else -0.785,
        )
    else:
        athletes[0].pose(ex, t, angle if lateral else 32, 0)
        if args.view == "thumb":
            z = 1.615 if press else 1.32
            height = 1.54 if press else 1.32 if lateral else 1.2
        else:
            height = 1.92 if press else 1.55
            z = 1.42 if press else 1.19
    cam.location = (0, 7, z + 0.77)
    cam.rotation_euler = (
        (V((0, 0, z)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    )
    camera.ortho_scale = height * scene.render.resolution_x / scene.render.resolution_y


def ease(phase):
    if phase < 0.41:
        u = phase / 0.41
    elif phase < 0.49:
        return 1.0
    elif phase < 0.975:
        u = (0.975 - phase) / 0.485
    else:
        return 0.0
    return 0.5 - 0.5 * cos(pi * u)


def ramp(t):
    return 0.5 - 0.5 * cos(pi * min(1, max(0, t)))


def pose_at(ex, phase):
    if ex in ("front-raise", "alternating-hammer-curl"):
        left = phase < 0.5
        a = ease((phase * 2) % 1)
        return (a, 0, 0) if left else (0, a, 0)
    if ex == "zottman-curl":
        a = ramp(phase / 0.33) - ramp((phase - 0.49) / 0.38)
        turn = ramp((phase - 0.34) / 0.14) - ramp((phase - 0.88) / 0.12)
        return (a, a, turn)
    a = ease(phase)
    return (a, a, 0)


for ex in args.exercise:
    if args.thumbnails:
        from export import MOVES

        args.poses = [MOVES[ex][1]]
    if args.poses:
        frames = [
            (a, 0 if ex in ("front-raise", "alternating-hammer-curl") else a, 0)
            for a in args.poses
        ]
    else:
        frames = [pose_at(ex, i / args.frames) for i in range(args.frames)]
    target = args.out / ex
    target.mkdir(exist_ok=True, parents=True)
    for number, phase in enumerate(frames):
        compose(ex, phase)
        scene.render.filepath = str(
            (target / f"{args.view}_{number:03d}.png").resolve()
        )
        bpy.ops.render.render(write_still=True)
        print("RENDER", ex, number, round(time.time() - start, 1), flush=True)
