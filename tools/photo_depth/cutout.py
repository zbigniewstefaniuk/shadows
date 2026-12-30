import numpy as np
import torch  # noqa: F401 - onnxruntime needs torch's CUDA DLLs loaded first
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from PIL import Image

from .settings import (
    CHANNEL_DEVIATION,
    CHANNEL_MEAN,
    CUTOUT_FILE,
    CUTOUT_PROVIDERS,
    CUTOUT_REPO,
    CUTOUT_SIZE,
    ORT_ERRORS_ONLY,
)


class CutoutModel:
    def __init__(self) -> None:
        ort.set_default_logger_severity(ORT_ERRORS_ONLY)
        options = ort.SessionOptions()
        options.log_severity_level = ORT_ERRORS_ONLY
        options.enable_mem_pattern = False
        file = hf_hub_download(CUTOUT_REPO, CUTOUT_FILE)
        self.session = ort.InferenceSession(file, sess_options=options, providers=list(CUTOUT_PROVIDERS))

    def __call__(self, photo: Image.Image) -> np.ndarray:
        pixels = np.asarray(photo.resize(CUTOUT_SIZE, Image.BICUBIC), np.float32) / 255.0
        normalised = ((pixels - CHANNEL_MEAN) / CHANNEL_DEVIATION).astype(np.float32).transpose(2, 0, 1)[None]
        output = self.session.run(None, {self.session.get_inputs()[0].name: normalised})[0][0, 0].astype(np.float32)
        if output.min() < 0 or output.max() > 1:
            output = 1 / (1 + np.exp(-output))
        return np.asarray(Image.fromarray(output).resize(photo.size, Image.BILINEAR), np.float32).clip(0, 1)
