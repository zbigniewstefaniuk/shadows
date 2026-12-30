from dataclasses import dataclass

import cv2
import numpy as np

from .google_models import moved
from .robust_fit import robust_fit
from .settings import COVERED_SHARE, FIT_BLUR_SHARE, FIT_GRID_SIZE, FIT_RIM_SHARE


@dataclass
class MeasuredShape:
    points: np.ndarray
    triangles: np.ndarray
    steady: np.ndarray
    centre: np.ndarray
    crop_side: float
    extent: float


def sampled(values: np.ndarray, points: np.ndarray) -> np.ndarray:
    columns, rows = (points[:, axis].astype(np.float32)[None] for axis in (0, 1))
    return cv2.remap(values.astype(np.float32), columns, rows, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]


def drawn_mesh(corners: np.ndarray, values: np.ndarray, triangles: np.ndarray, size: int) -> np.ndarray:
    nearest = np.full((size, size), np.inf)
    for triangle in triangles:
        a, b, c = corners[triangle]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        left, top = np.floor(np.minimum(np.minimum(a, b), c)).astype(int).clip(0, size)
        right, bottom = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int).clip(-1, size - 1) + 1
        if abs(area) < 1e-9 or left >= right or top >= bottom:
            continue
        x, y = np.meshgrid(np.arange(left, right), np.arange(top, bottom))
        second = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        third = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        inside = (second >= -1e-6) & (third >= -1e-6) & (second + third <= 1 + 1e-6)
        first_value, second_value, third_value = values[triangle]
        depth = first_value + second * (second_value - first_value) + third * (third_value - first_value)
        window = nearest[top:bottom, left:right]
        window[inside] = np.minimum(window[inside], depth[inside])
    return nearest


def shape_metres(shape: MeasuredShape, metres: np.ndarray, focal_pixels: float) -> np.ndarray:
    measured = sampled(metres, shape.points)
    middle = float(np.median(measured[shape.steady]))
    relief = middle * shape.points[:, 2] / focal_pixels
    offsets = (shape.points[:, :2] - shape.points[:, :2].mean(axis=0)) / shape.crop_side
    columns = np.column_stack([np.ones(len(shape.points)), offsets])
    return relief + columns @ robust_fit(columns[shape.steady], (measured - relief)[shape.steady])


def fitted_surface(metres: np.ndarray, subject: np.ndarray, shape: MeasuredShape, focal_pixels: float) -> np.ndarray:
    height, width = metres.shape
    distances = shape_metres(shape, metres, focal_pixels)
    corner = shape.centre - shape.crop_side / 2
    scale = FIT_GRID_SIZE / shape.crop_side
    into_grid = np.array([[scale, 0, -scale * corner[0]], [0, scale, -scale * corner[1]]])
    on_grid = (FIT_GRID_SIZE, FIT_GRID_SIZE)
    current = cv2.warpAffine(
        metres.astype(np.float32), into_grid, on_grid, flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE
    )
    body = cv2.warpAffine(subject.astype(np.uint8), into_grid, on_grid, flags=cv2.INTER_NEAREST)
    mesh = drawn_mesh(moved(shape.points[:, :2], into_grid), distances, shape.triangles, FIT_GRID_SIZE)
    on_shape = np.isfinite(mesh)
    change = np.where(on_shape, mesh, current) - current
    extent_metres = shape.extent * float(np.median(distances)) / focal_pixels
    seen = (on_shape & (np.abs(change) < COVERED_SHARE * extent_metres)).astype(np.float32)
    blur = FIT_BLUR_SHARE * FIT_GRID_SIZE
    spread = cv2.GaussianBlur(seen, (0, 0), blur)
    smooth_change = cv2.GaussianBlur((change * seen).astype(np.float32), (0, 0), blur) / np.maximum(spread, 1e-3)
    inland = cv2.distanceTransform((on_shape | (body == 0)).astype(np.uint8), cv2.DIST_L2, 5)
    share = (inland / (FIT_RIM_SHARE * shape.extent * scale)).clip(0, 1)
    share = share * share * (3 - 2 * share) * on_shape * spread.clip(0, 1)
    faded_change = smooth_change * share.astype(np.float32)
    onto_photo = cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP
    return metres + cv2.warpAffine(faded_change, into_grid, (width, height), flags=onto_photo)
