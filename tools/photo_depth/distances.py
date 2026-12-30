import sys
import types
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import torch
from PIL import Image

from . import sparse_layers
from .settings import (
    DISTANCE_CODE,
    DISTANCE_MODEL,
    DISTANCE_REFINE_STEPS,
    DISTANCE_TOKENS,
    FARTHEST_METRES,
    LENS_FIT_DAMPING_MAX,
    LENS_FIT_ROUNDS,
    LENS_FIT_TOLERANCE,
    NEAREST_METRES,
)


@dataclass
class Scene:
    metres: np.ndarray
    normal: np.ndarray
    focal_pixels: float


def fit_single_value(residuals: Callable[[float], np.ndarray], x0: float, **_: object) -> dict[str, np.ndarray]:
    value = float(x0)
    damping = 1e-3
    error = residuals(value)
    cost = float(error @ error)
    for _round in range(LENS_FIT_ROUNDS):
        step = 1e-4 * max(1.0, abs(value))
        slope = (residuals(value + step) - residuals(value - step)) / (2 * step)
        move = -float(slope @ error) / (float(slope @ slope) * (1 + damping) + 1e-12)
        moved_error = residuals(value + move)
        moved_cost = float(moved_error @ moved_error)
        if np.isfinite(moved_cost) and moved_cost < cost:
            settled = cost - moved_cost < LENS_FIT_TOLERANCE * cost
            value, error, cost, damping = value + move, moved_error, moved_cost, damping / 5
            if settled:
                break
        else:
            damping *= 8
            if damping > LENS_FIT_DAMPING_MAX:
                break
    return {"x": np.array(value)}


def install_as_scipy() -> None:
    package, signal, optimize = (types.ModuleType(name) for name in ("scipy", "scipy.signal", "scipy.optimize"))
    signal.fftconvolve = None
    optimize.least_squares = fit_single_value
    sys.modules.update({"scipy": package, "scipy.signal": signal, "scipy.optimize": optimize})


class DistanceModel:
    def __init__(self) -> None:
        sparse_layers.install_as_flex_gemm()
        install_as_scipy()
        sys.path[:0] = DISTANCE_CODE
        from moge.model.v3 import MoGeModel

        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.model = MoGeModel.from_pretrained(DISTANCE_MODEL).to(self.device).eval()

    def __call__(self, photo: Image.Image) -> Scene:
        pixels = torch.from_numpy(np.asarray(photo, np.float32) / 255).to(self.device).permute(2, 0, 1)
        scene = self.model.infer(
            pixels,
            num_tokens=DISTANCE_TOKENS,
            refine_steps=DISTANCE_REFINE_STEPS,
            use_fp16=self.device == "cuda",
            apply_mask=False,
        )
        focal_pixels = float(scene["intrinsics"][0, 0]) * photo.width
        metres = scene["depth"].float().cpu().numpy().clip(NEAREST_METRES, FARTHEST_METRES)
        normal = scene["normal"].float().cpu().numpy()
        return Scene(metres, normal, focal_pixels)
