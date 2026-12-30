import cv2
import numpy as np

from .faces import Face
from .settings import FEATURE_SOFTNESS_SHARE

RIGHT_EYE = (33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246)
LEFT_EYE = (263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466)
LIPS = (61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185)
NOSTRILS = (48, 64, 98, 97, 2, 326, 327, 294, 278, 4)


def drawn_features(faces: list[Face], height: int, width: int) -> np.ndarray:
    drawn = np.zeros((height, width), np.float32)
    for face in faces:
        part = np.zeros_like(drawn)
        for feature in (RIGHT_EYE, LEFT_EYE, LIPS, NOSTRILS):
            outline = cv2.convexHull(face.points[list(feature), :2].astype(np.float32))
            cv2.fillConvexPoly(part, outline.round().astype(np.int32), 1)
        grown = 2 * cv2.GaussianBlur(part, (0, 0), FEATURE_SOFTNESS_SHARE * face.side)
        drawn = np.maximum(drawn, grown.clip(0, 1))
    return drawn
