"""Visual QA: contact sheet at selected times, without touching production clips."""

import argparse
import importlib
import json

from batch import CACHE, Studio, cycle
from PIL import Image, ImageDraw


def preview():
    p = argparse.ArgumentParser()
    p.add_argument("module")
    p.add_argument("indices", type=int, nargs="+")
    p.add_argument("--at", nargs="+", type=float, default=[0, 0.25, 0.5, 0.75])
    p.add_argument("--width", type=int, default=320)
    p.add_argument("--name", default="check")
    a = p.parse_args()
    mod = importlib.import_module(a.module)
    cat = json.loads((CACHE / "catalog.json").read_text(encoding="utf8"))
    path = CACHE / (a.module + "-check")
    path.mkdir(exist_ok=True)
    s = Studio(a.width * 2)
    w, h = a.width, s.dim[1] // 2
    sheet = Image.new("RGB", (w * len(a.at), h * len(a.indices)))
    label = ImageDraw.Draw(sheet)
    for row, i in enumerate(a.indices):
        f, frames = cycle(mod.make, cat[i])
        s.cameras(frames, f.yaw, f.elevation)
        for col, phase in enumerate(a.at):
            frame = frames[round(phase * len(frames)) % len(frames)]
            im = Image.fromarray(s.draw(frame)).resize((w, h), Image.Resampling.LANCZOS)
            sheet.paste(im, (col * w, row * h))
            label.text((col * w + 3, row * h + 2), str(i), fill="#70E8FF")
    print(path / (a.name + ".png"))
    sheet.save(path / (a.name + ".png"))


if __name__ == "__main__":
    preview()
