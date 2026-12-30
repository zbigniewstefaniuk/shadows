import cv2
import numpy as np

from .google_models import Picture
from .settings import LABEL_HAIR, LABEL_MARGIN, LABEL_MODEL, LABEL_SIZE
from .tflite_network import TfliteNetwork


class HairFinder:
    def __init__(self) -> None:
        self.network = TfliteNetwork(LABEL_MODEL)

    def __call__(self, picture: Picture, subject: np.ndarray) -> np.ndarray:
        rows, columns = np.flatnonzero(subject.any(axis=1)), np.flatnonzero(subject.any(axis=0))
        centre = np.array([columns[0] + columns[-1] + 1, rows[0] + rows[-1] + 1]) / 2
        side = LABEL_MARGIN * max(np.ptp(columns), np.ptp(rows))
        crop, back = picture.crop(centre, side, 0, LABEL_SIZE)
        scores = self.network(crop / 255)
        likely = np.exp(scores - scores.max(axis=2, keepdims=True))
        hair = (likely[..., LABEL_HAIR] / likely.sum(axis=2)).astype(np.float32)
        return cv2.warpAffine(hair, back, (picture.width, picture.height), flags=cv2.INTER_LINEAR)
