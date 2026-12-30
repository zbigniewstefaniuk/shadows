import os
import sys
import types
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import torch
from PIL import Image

MODEL_HOME = r"D:\depth-ai\moge3"
MODEL_FILE = os.path.join(MODEL_HOME, "model.pt")
CODE_FOLDERS = ("MoGe", "utils3d-moge")
IMAGE_TOKENS = 3600
REFINE_STEPS = 3
NEAREST_METRES = 0.05
FARTHEST_METRES = 1000.0
FIT_ROUNDS = 60
FIT_TOLERANCE = 1e-6
FIT_DAMPING_MAX = 1e8


@dataclass
class SceneGeometry:
    metres: np.ndarray
    normal: np.ndarray
    focal_pixels: float


def fit_single_value(residuals: Callable[[float], np.ndarray], x0: float, **_: object) -> dict[str, np.ndarray]:
    value = float(x0)
    damping = 1e-3
    error = residuals(value)
    cost = float(error @ error)
    for _round in range(FIT_ROUNDS):
        step = 1e-4 * max(1.0, abs(value))
        slope = (residuals(value + step) - residuals(value - step)) / (2 * step)
        move = -float(slope @ error) / (float(slope @ slope) * (1 + damping) + 1e-12)
        moved_error = residuals(value + move)
        moved_cost = float(moved_error @ moved_error)
        if np.isfinite(moved_cost) and moved_cost < cost:
            settled = cost - moved_cost < FIT_TOLERANCE * cost
            value, error, cost, damping = value + move, moved_error, moved_cost, damping / 5
            if settled:
                break
        else:
            damping *= 8
            if damping > FIT_DAMPING_MAX:
                break
    return {"x": np.array(value)}


def install_as_scipy() -> None:
    package, signal, optimize = (types.ModuleType(name) for name in ("scipy", "scipy.signal", "scipy.optimize"))
    signal.fftconvolve = None
    optimize.least_squares = fit_single_value
    sys.modules.update({"scipy": package, "scipy.signal": signal, "scipy.optimize": optimize})


class GeometryModel:
    def __init__(self) -> None:
        import sparse_layers

        sparse_layers.install_as_flex_gemm()
        install_as_scipy()
        for folder in CODE_FOLDERS:
            sys.path.insert(0, os.path.join(MODEL_HOME, "code", folder))
        from moge.model.v3 import MoGeModel

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model = MoGeModel.from_pretrained(MODEL_FILE).to(self.device).eval()

    def __call__(self, photo: Image.Image) -> SceneGeometry:
        pixels = torch.from_numpy(np.asarray(photo, np.float32) / 255).to(self.device).permute(2, 0, 1)
        scene = self.model.infer(
            pixels,
            num_tokens=IMAGE_TOKENS,
            refine_steps=REFINE_STEPS,
            use_fp16=self.device == "cuda",
            apply_mask=False,
        )
        focal_pixels = float(scene["intrinsics"][0, 0]) * photo.width
        metres = scene["depth"].float().cpu().numpy().clip(NEAREST_METRES, FARTHEST_METRES)
        normal = scene["normal"].float().cpu().numpy()
        return SceneGeometry(metres, normal, focal_pixels)
