import json

import numpy as np
from PIL import Image

from .settings import INVERSE_DEPTH_PERCENTILES, PACKED_MAX


def as_bytes(share: np.ndarray) -> np.ndarray:
    return (share * 255).round().astype(np.uint8)


def save_share(share: np.ndarray, file: str) -> None:
    Image.fromarray(as_bytes(share)).save(file)


def save_person(alpha: np.ndarray, base: str) -> None:
    save_share(alpha, base + "_person.png")


def save_labels(hair: np.ndarray, features: np.ndarray, base: str) -> None:
    channels = np.stack([hair, features, np.zeros_like(hair)], axis=-1)
    Image.fromarray(as_bytes(channels)).save(base + "_labels.png")


def save_depth(metres: np.ndarray, focal_pixels: float, base: str) -> dict[str, float]:
    inverse = 1 / metres
    farthest, nearest = np.percentile(inverse, INVERSE_DEPTH_PERCENTILES)
    depth = np.clip((inverse - farthest) / (nearest - farthest), 0, 1)
    packed = np.round(depth * PACKED_MAX).astype(np.uint16)
    channels = np.stack([packed >> 8, packed & 255, np.zeros_like(packed)], axis=-1).astype(np.uint8)
    Image.fromarray(channels).save(base + "_depthL.png")
    save_share(depth, base + "_depth.png")
    geometry = {"a": float(nearest - farthest), "b": float(farthest), "fpx": focal_pixels}
    with open(base + "_geo.json", "w", encoding="utf-8") as file:
        json.dump(geometry, file)
    return geometry
