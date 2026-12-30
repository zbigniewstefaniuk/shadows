import cv2
import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

RELIEF_MODEL = "depth-anything/Depth-Anything-V2-Large-hf"
SHORT_SIDE = 1036
SIDE_STEP = 14
FIT_SAMPLES = 20000
FIT_ROUNDS = 12
FORM_WAVELENGTH_SHARE = 0.8
FINE_WAVELENGTH_SHARE = 0.015
SURFACE_STEP_LIMIT_SHARE = 8.64
FACING_MIN = 0.08


class ReliefModel:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.precision = torch.float16 if self.device == "cuda" else torch.float32
        self.processor = AutoImageProcessor.from_pretrained(RELIEF_MODEL)
        self.model = AutoModelForDepthEstimation.from_pretrained(RELIEF_MODEL, dtype=self.precision).to(self.device).eval()

    def __call__(self, photo: Image.Image) -> np.ndarray:
        pixels = self.processor(
            images=photo,
            return_tensors="pt",
            size={"height": SHORT_SIDE, "width": SHORT_SIDE},
            keep_aspect_ratio=True,
            ensure_multiple_of=SIDE_STEP,
        )["pixel_values"].to(self.device, self.precision)
        with torch.no_grad():
            straight = self.model(pixel_values=pixels).predicted_depth
            mirrored = self.model(pixel_values=pixels.flip(3)).predicted_depth.flip(2)
            closeness = (straight + mirrored)[:, None].float() / 2
            full_size = torch.nn.functional.interpolate(closeness, size=photo.size[::-1], mode="bicubic", align_corners=False)
        return full_size[0, 0].cpu().numpy()


def relief_scale(closeness: np.ndarray, metres: np.ndarray, subject: np.ndarray) -> float:
    inside = np.flatnonzero(subject)
    samples = inside[:: max(1, len(inside) // FIT_SAMPLES)]
    target = 1 / metres.ravel()[samples]
    columns = np.stack([closeness.ravel()[samples], np.ones(len(samples))], axis=1).astype(np.float64)
    weight = np.ones(len(samples))
    line = np.zeros(2)
    for _round in range(FIT_ROUNDS):
        line = np.linalg.lstsq(columns * weight[:, None], target * weight, rcond=None)[0]
        error = np.abs(columns @ line - target)
        weight = 1 / np.sqrt(np.maximum(error, np.median(error) / 2 + 1e-9))
    return max(float(line[0]), 0.0)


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


def squared_frequency(wavelength_share: float, shape: tuple[int, int]) -> float:
    return (2 * np.pi / (wavelength_share * min(shape))) ** 2


def sculpt(metres: np.ndarray, normal: np.ndarray, focal_pixels: float, closeness: np.ndarray, subject: np.ndarray) -> np.ndarray:
    height, width = metres.shape
    distance = padded_to_fast_size(metres)
    log_depth = np.log(distance)
    form = padded_to_fast_size(closeness)
    slopes = [padded_to_fast_size(slope) for slope in surface_slopes(normal, focal_pixels)]
    form_scale = relief_scale(closeness, metres, subject)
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
    rows, columns = shape = log_depth.shape
    curvature = (2 - 2 * np.cos(np.pi * np.arange(rows) / rows))[:, None] + 2 - 2 * np.cos(np.pi * np.arange(columns) / columns)
    anchor = squared_frequency(FORM_WAVELENGTH_SHARE, metres.shape)
    fine = squared_frequency(FINE_WAVELENGTH_SHARE, metres.shape)
    formed = (anchor * cv2.dct(log_depth) - divergence_spectrum(*form_steps, shape)) / (anchor + curvature)
    sculpted = (fine * formed - divergence_spectrum(*fine_steps, shape)) / (fine + curvature)
    return np.exp(cv2.idct(sculpted))[:height, :width]
