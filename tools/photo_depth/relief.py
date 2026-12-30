import numpy as np
import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

from .settings import RELIEF_MODEL, RELIEF_SHORT_SIDE, RELIEF_SIDE_STEP


class ReliefModel:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.precision = torch.float16 if self.device == "cuda" else torch.float32
        self.processor = AutoImageProcessor.from_pretrained(RELIEF_MODEL)
        model = AutoModelForDepthEstimation.from_pretrained(RELIEF_MODEL, dtype=self.precision)
        self.model = model.to(self.device).eval()

    def __call__(self, photo: Image.Image) -> np.ndarray:
        pixels = self.processor(
            images=photo,
            return_tensors="pt",
            size={"height": RELIEF_SHORT_SIDE, "width": RELIEF_SHORT_SIDE},
            keep_aspect_ratio=True,
            ensure_multiple_of=RELIEF_SIDE_STEP,
        )["pixel_values"].to(self.device, self.precision)
        with torch.no_grad():
            straight = self.model(pixel_values=pixels).predicted_depth
            mirrored = self.model(pixel_values=pixels.flip(3)).predicted_depth.flip(2)
            closeness = (straight + mirrored)[:, None].float() / 2
            full_size = torch.nn.functional.interpolate(
                closeness, size=photo.size[::-1], mode="bicubic", align_corners=False
            )
        return full_size[0, 0].cpu().numpy()
