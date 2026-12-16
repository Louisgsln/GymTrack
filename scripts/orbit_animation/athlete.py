"""GPU skinning of the fitted Blender Studio male athlete."""

from pathlib import Path

import numpy as np
from model import BODY, SHOULDER

HERE = Path(__file__).parent
TARGET = {
    **BODY,
    **SHOULDER,
    "triceps": 10,
    "forearms": 14,
    "quadriceps": 15,
    "hamstrings": 16,
    "calves": 17,
    "adductors": 19,
    "abductors": 20,
    "biceps": 23,
}
BONES = ("torso", "head", "deltoid", "forearm", "thigh", "shin")
REPLACED = {*BONES, "upper", "biceps"}


class Athlete:
    def __init__(self, ctx, fragment):
        self.program = ctx.program(
            vertex_shader=(HERE / "skin.glsl").read_text(), fragment_shader=fragment
        )
        with np.load(HERE / "athlete.npz") as data:
            self.vao = ctx.vertex_array(
                self.program,
                [
                    (
                        ctx.buffer(data["vertices"].tobytes()),
                        "3f 3f 3f 3f 4f 4f 4f 4f 4f 4f 4f",
                        "p1",
                        "p2",
                        "n1",
                        "n2",
                        "binding",
                        "weight0",
                        "weight1",
                        "weight2",
                        "weight3",
                        "weight4",
                        "weight5",
                    )
                ],
                ctx.buffer(data["faces"].tobytes()),
            )

    def draw(self, frame, proj, orient):
        shader = self.program
        shader["camera"].write(proj.T.copy())
        shader["orient"].write(orient.T.copy())
        arrays = frame.instances
        for k, torso in enumerate(arrays["torso"]):
            pair = slice(2 * k, 2 * k + 2)
            parts = np.concatenate(
                [
                    arrays[name][k : k + 1]
                    if name in ("head", "torso")
                    else arrays[name][pair]
                    for name in BONES
                ]
            )
            bones = np.zeros((10, 4, 4), dtype="f")
            bones[:, :3, :3] = parts[:, 3:12].reshape(10, 3, 3)
            bones[:, 3, :3] = parts[:, :3]
            bones[:, 3, 3] = 1
            # Keep the shoulder socket under the clavicle. Elevate it
            # during an overhead reach and preserve the planted elbow.
            for j in (0, 1):
                arm = 2 + j
                side = 2 * j - 1
                lift = float(torso[21 + 2 * j])
                delta = torso[3:6] * (-side * (2.55 + lift * 0.25)) + torso[9:12] * (
                    lift * 2.35
                )
                bones[arm, 3, :3] += delta
                bones[arm, 2, :3] -= delta / 31.7
                # Proximal radius/ulna follow the elbow. Do not spin the
                # entire forearm with the grip on a bar.
                z = bones[4 + j, 2, :3].astype(float)
                z /= max(np.linalg.norm(z), 0.0001)
                h = parts[arm, 9:12]
                anterior = parts[arm, 6:9]
                y = anterior - (anterior @ z) * (h + z) / max(0.08, 1.0 + z @ h)
                y -= z * (y @ z)
                y /= max(np.linalg.norm(y), 0.0001)
                bones[4 + j, 1, :3] = y
                bones[4 + j, 0, :3] = side * np.cross(z, y)
            shader["bone"].write(bones)
            shader["target"].value = TARGET.get(frame.primary, 0) if k == 0 else 0
            shader["reach"].write(torso[21:25])
            shader["spine"].value = (
                float(torso[16]),
                float(torso[17]),
                float(torso[19]),
            )
            shader["flex"].value = tuple(
                float(i) for name in ("upper", "thigh") for i in arrays[name][pair, 21]
            )
            self.vao.render()
