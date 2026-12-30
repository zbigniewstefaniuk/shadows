import os
import sys
import types
from collections.abc import Callable
from dataclasses import dataclass

import cv2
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
DETAIL_WAVELENGTH_SHARE = 0.12
SURFACE_STEP_LIMIT_SHARE = 8.64
FACING_MIN = 0.08
FIT_ROUNDS = 60
FIT_TOLERANCE = 1e-6
FIT_DAMPING_MAX = 1e8


@dataclass
class SceneGeometry:
    metres: np.ndarray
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


def surface_slopes(normal: np.ndarray, focal_pixels: float) -> tuple[np.ndarray, np.ndarray]:
    height, width = normal.shape[:2]
    across = (np.arange(width) + 0.5 - width / 2) / focal_pixels
    down = (np.arange(height) + 0.5 - height / 2)[:, None] / focal_pixels
    facing = np.minimum(normal[..., 0] * across + normal[..., 1] * down + normal[..., 2], -FACING_MIN)
    return -normal[..., 0] / (focal_pixels * facing), -normal[..., 1] / (focal_pixels * facing)


def between_pixels(slope: np.ndarray, measured: np.ndarray, axis: int, limit: float) -> np.ndarray:
    head = np.take(slope, range(slope.shape[axis] - 1), axis)
    tail = np.take(slope, range(1, slope.shape[axis]), axis)
    middle = (head + tail) / 2
    return np.where(np.abs(measured - middle) < limit, middle, measured)


def carve_detail(metres: np.ndarray, normal: np.ndarray, focal_pixels: float) -> np.ndarray:
    height, width = metres.shape
    even = np.s_[: height // 2 * 2, : width // 2 * 2]
    log_depth = np.log(metres[even]).astype(np.float64)
    slope_x, slope_y = surface_slopes(normal[even].astype(np.float64), focal_pixels)
    limit = SURFACE_STEP_LIMIT_SHARE / min(height, width)
    step_x = between_pixels(slope_x, np.diff(log_depth, axis=1), 1, limit)
    step_y = between_pixels(slope_y, np.diff(log_depth, axis=0), 0, limit)
    divergence = np.zeros_like(log_depth)
    divergence[:, :-1] += step_x
    divergence[:, 1:] -= step_x
    divergence[:-1] += step_y
    divergence[1:] -= step_y
    rows, columns = log_depth.shape
    curvature = (2 - 2 * np.cos(np.pi * np.arange(rows) / rows))[:, None] + 2 - 2 * np.cos(np.pi * np.arange(columns) / columns)
    anchor = (2 * np.pi / (DETAIL_WAVELENGTH_SHARE * min(rows, columns))) ** 2
    spectrum = (anchor * cv2.dct(log_depth) - cv2.dct(divergence)) / (anchor + curvature)
    carved = np.exp(cv2.idct(spectrum))
    return np.pad(carved, ((0, height - rows), (0, width - columns)), mode="edge")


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
        return SceneGeometry(carve_detail(metres, normal, focal_pixels), focal_pixels)
