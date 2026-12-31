import gc
import os
from collections.abc import Callable
from dataclasses import dataclass
from typing import TypeVar

import numpy as np
from PIL import Image

from . import files
from .cutout import CutoutModel
from .device import free_memory
from .distances import DistanceModel
from .faces import FaceFinder, with_measured_faces
from .features import drawn_features
from .google_models import Picture
from .labels import HairFinder
from .relief import ReliefModel
from .sculpt import sculpted_metres
from .settings import SUBJECT_ALPHA, SUBJECT_SHARE_MIN

Result = TypeVar("Result")


@dataclass
class PhotoOrder:
    source: str
    out_dir: str
    photo_id: str

    @property
    def base(self) -> str:
        return os.path.join(self.out_dir, self.photo_id)


def run_alone(open_model: Callable[[], Callable[[Image.Image], Result]], photos: list[Image.Image]) -> list[Result]:
    model = open_model()
    results = [model(photo) for photo in photos]
    del model
    gc.collect()
    free_memory()
    return results


def cut_out(photos: list[Image.Image]) -> tuple[list[np.ndarray | None], dict]:
    try:
        return list(run_alone(CutoutModel, photos)), {"ok": True}
    except Exception as error:
        return [None] * len(photos), {"ok": False, "why": f"{type(error).__name__}: {error}"}


def subject_of(alpha: np.ndarray | None, photo: Image.Image) -> np.ndarray:
    subject = alpha > SUBJECT_ALPHA if alpha is not None else np.zeros((photo.height, photo.width), dtype=bool)
    return subject if subject.mean() > SUBJECT_SHARE_MIN else np.ones_like(subject)


def bake_photos(orders: list[PhotoOrder]) -> list[dict]:
    photos = [Image.open(order.source).convert("RGB") for order in orders]
    alphas, person = cut_out(photos)
    reliefs = run_alone(ReliefModel, photos)
    scenes = run_alone(DistanceModel, photos)
    find_faces, find_hair = FaceFinder(), HairFinder()
    baked = []
    for order, photo, alpha, closeness, scene in zip(orders, photos, alphas, reliefs, scenes, strict=True):
        subject = subject_of(alpha, photo)
        picture = Picture(np.asarray(photo))
        faces = find_faces(picture)
        metres = with_measured_faces(sculpted_metres(scene, closeness, subject), scene.focal_pixels, faces, subject)
        if alpha is not None:
            files.save_person(alpha, order.base)
        share = {} if alpha is None else {"share": round(float(alpha.mean()), 3)}
        files.save_labels(find_hair(picture, subject), drawn_features(faces, photo.height, photo.width), order.base)
        geometry = files.save_depth(metres, scene.focal_pixels, order.base)
        baked.append({"geo": geometry, "person": {**person, **share}})
    return baked
