import cv2
import numpy as np

from .distances import Scene
from .robust_fit import robust_fit
from .settings import (
    FACING_MIN,
    FINE_WAVELENGTH_SHARE,
    FORM_WAVELENGTH_SHARE,
    RELIEF_FIT_SAMPLES,
    SURFACE_STEP_LIMIT_SHARE,
)


def relief_scale(closeness: np.ndarray, metres: np.ndarray, subject: np.ndarray) -> float:
    inside = np.flatnonzero(subject)
    samples = inside[:: max(1, len(inside) // RELIEF_FIT_SAMPLES)]
    columns = np.stack([closeness.ravel()[samples], np.ones(len(samples))], axis=1).astype(np.float64)
    return max(float(robust_fit(columns, 1 / metres.ravel()[samples])[0]), 0.0)


def surface_slopes(normal: np.ndarray, focal_pixels: float) -> tuple[np.ndarray, np.ndarray]:
    height, width = normal.shape[:2]
    across = (np.arange(width) + 0.5 - width / 2) / focal_pixels
    down = (np.arange(height) + 0.5 - height / 2)[:, None] / focal_pixels
    facing = np.minimum(normal[..., 0] * across + normal[..., 1] * down + normal[..., 2], -FACING_MIN)
    return -normal[..., 0] / (focal_pixels * facing), -normal[..., 1] / (focal_pixels * facing)


def neighbours(values: np.ndarray, axis: int) -> tuple[np.ndarray, np.ndarray]:
    size = values.shape[axis]
    return np.take(values, range(size - 1), axis), np.take(values, range(1, size), axis)


def padded_to_fast_size(values: np.ndarray) -> np.ndarray:
    margins = [(0, 2 * cv2.getOptimalDFTSize((size + 1) // 2) - size) for size in values.shape]
    return np.pad(values.astype(np.float64), margins, mode="edge")


def divergence_spectrum(step_x: np.ndarray, step_y: np.ndarray, shape: tuple[int, int]) -> np.ndarray:
    divergence = np.zeros(shape)
    divergence[:, :-1] += step_x
    divergence[:, 1:] -= step_x
    divergence[:-1] += step_y
    divergence[1:] -= step_y
    return cv2.dct(divergence)


def curvature_spectrum(shape: tuple[int, int]) -> np.ndarray:
    rows, columns = shape
    down = 2 - 2 * np.cos(np.pi * np.arange(rows) / rows)
    return down[:, None] + 2 - 2 * np.cos(np.pi * np.arange(columns) / columns)


def squared_frequency(wavelength_share: float, shape: tuple[int, int]) -> float:
    return (2 * np.pi / (wavelength_share * min(shape))) ** 2


def sculpted_metres(scene: Scene, closeness: np.ndarray, subject: np.ndarray) -> np.ndarray:
    height, width = scene.metres.shape
    distance = padded_to_fast_size(scene.metres)
    log_depth = np.log(distance)
    form = padded_to_fast_size(closeness)
    slopes = [padded_to_fast_size(slope) for slope in surface_slopes(scene.normal, scene.focal_pixels)]
    form_scale = relief_scale(closeness, scene.metres, subject)
    limit = SURFACE_STEP_LIMIT_SHARE / min(height, width)
    form_steps = []
    fine_steps = []
    for axis, slope in zip((1, 0), slopes, strict=True):
        measured = np.diff(log_depth, axis=axis)
        near, far = neighbours(distance, axis)
        form_step = -form_scale * np.sqrt(near * far) * np.diff(form, axis=axis)
        fine_step = sum(neighbours(slope, axis)) / 2
        on_surface = np.abs(measured) < limit
        form_steps.append(np.where(on_surface & (np.abs(form_step) < limit), form_step, measured))
        fine_steps.append(np.where(np.abs(measured - fine_step) < limit, fine_step, measured))
    curvature = curvature_spectrum(log_depth.shape)
    anchor = squared_frequency(FORM_WAVELENGTH_SHARE, scene.metres.shape)
    fine = squared_frequency(FINE_WAVELENGTH_SHARE, scene.metres.shape)
    formed = (anchor * cv2.dct(log_depth) - divergence_spectrum(*form_steps, log_depth.shape)) / (anchor + curvature)
    sculpted = (fine * formed - divergence_spectrum(*fine_steps, log_depth.shape)) / (fine + curvature)
    return np.exp(cv2.idct(sculpted))[:height, :width]
