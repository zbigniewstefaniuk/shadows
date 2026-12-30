import math
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import torch
import torch.nn.functional as F
from flatbuffers import encode, number_types
from flatbuffers.table import Table
from torch import Tensor

MODEL_CODES, MODEL_GRAPHS, MODEL_BUFFERS = 1, 2, 4
GRAPH_TENSORS, GRAPH_INPUTS, GRAPH_OUTPUTS, GRAPH_LAYERS = 0, 1, 2, 3
TENSOR_SHAPE, TENSOR_TYPE, TENSOR_BUFFER = 0, 1, 2
CODE_SHORT, CODE_LONG = 0, 3
LAYER_CODE, LAYER_INPUTS, LAYER_OUTPUTS, LAYER_OPTIONS = 0, 1, 2, 4
VALUE_TYPES = {0: np.float32, 2: np.int32}
SAME_PADDING = 0
ACTIVATIONS = {0: lambda values: values, 1: F.relu, 3: F.relu6}
TO_CHANNELS_FIRST = (0, 3, 1, 2)
TO_CHANNELS_LAST = (0, 2, 3, 1)


class Record:
    def __init__(self, data: bytes, place: int) -> None:
        self.data = data
        self.table = Table(data, place)

    def number(self, field: int, kind: type = number_types.Int32Flags, default: int = 0) -> int:
        offset = self.table.Offset(4 + 2 * field)
        return self.table.Get(kind, offset + self.table.Pos) if offset else default

    def byte(self, field: int) -> int:
        return self.number(field, number_types.Int8Flags)

    def values(self, field: int, kind: type) -> np.ndarray:
        offset = self.table.Offset(4 + 2 * field)
        if not offset:
            return np.zeros(0, kind)
        return np.frombuffer(self.data, kind, self.table.VectorLen(offset), self.table.Vector(offset))

    def records(self, field: int) -> list["Record"]:
        offset = self.table.Offset(4 + 2 * field)
        start = self.table.Vector(offset)
        return [Record(self.data, self.table.Indirect(start + 4 * k)) for k in range(self.table.VectorLen(offset))]

    def record(self, field: int) -> "Record":
        return Record(self.data, self.table.Indirect(self.table.Offset(4 + 2 * field) + self.table.Pos))


def same_margins(size: int, kernel: int, stride: int) -> tuple[int, int]:
    missing = max((math.ceil(size / stride) - 1) * stride + kernel - size, 0)
    return missing // 2, missing - missing // 2


def convolved(options: Record, activation: int, inputs: list[Tensor], groups: int, weight: Tensor) -> Tensor:
    picture = inputs[0].permute(TO_CHANNELS_FIRST)
    stride = options.number(2), options.number(1)
    if options.byte(0) == SAME_PADDING:
        rows, columns = (same_margins(picture.shape[2 + k], weight.shape[2 + k], stride[k]) for k in (0, 1))
        picture = F.pad(picture, (*columns, *rows))
    output = F.conv2d(picture, weight, inputs[2], stride, groups=groups)
    return ACTIVATIONS[activation](output).permute(TO_CHANNELS_LAST)


def convolution(layer: Record, inputs: list[Tensor]) -> Tensor:
    options = layer.record(LAYER_OPTIONS)
    return convolved(options, options.byte(3), inputs, 1, inputs[1].permute(TO_CHANNELS_FIRST))


def depthwise_convolution(layer: Record, inputs: list[Tensor]) -> Tensor:
    options = layer.record(LAYER_OPTIONS)
    return convolved(options, options.byte(4), inputs, inputs[0].shape[3], inputs[1].permute(3, 0, 1, 2))


def transposed_convolution(layer: Record, inputs: list[Tensor]) -> Tensor:
    options = layer.record(LAYER_OPTIONS)
    _shape, weight, picture, bias = inputs
    stride = options.number(2), options.number(1)
    output = F.conv_transpose2d(picture.permute(TO_CHANNELS_FIRST), weight.permute(3, 0, 1, 2), bias, stride)
    return ACTIVATIONS[options.byte(3)](output).permute(TO_CHANNELS_LAST)


def activated(layer: Record, values: Tensor) -> Tensor:
    return ACTIVATIONS[layer.record(LAYER_OPTIONS).byte(0)](values)


def resized(picture: Tensor, size: Tensor, mode: str) -> Tensor:
    return F.interpolate(picture.permute(TO_CHANNELS_FIRST), size=size.tolist(), mode=mode).permute(TO_CHANNELS_LAST)


LAYERS: dict[int, Callable[[Record, list[Tensor]], Tensor]] = {
    0: lambda layer, inputs: activated(layer, inputs[0] + inputs[1]),
    3: convolution,
    4: depthwise_convolution,
    18: lambda layer, inputs: activated(layer, inputs[0] * inputs[1]),
    22: lambda _layer, inputs: inputs[0].reshape(inputs[1].tolist()),
    23: lambda _layer, inputs: resized(*inputs, mode="bilinear"),
    25: lambda _layer, inputs: inputs[0].softmax(-1),
    39: lambda _layer, inputs: inputs[0].permute(inputs[1].tolist()),
    67: transposed_convolution,
    74: lambda _layer, inputs: inputs[0].sum(inputs[1].flatten().tolist(), keepdim=True),
    97: lambda _layer, inputs: resized(*inputs, mode="nearest"),
}


@dataclass
class Layer:
    run: Callable[[Record, list[Tensor]], Tensor]
    record: Record
    inputs: list[int]
    output: int


class TfliteNetwork:
    def __init__(self, file: str) -> None:
        with open(file, "rb") as stream:
            data = stream.read()
        model = Record(data, encode.Get(number_types.UOffsetTFlags.packer_type, data, 0))
        codes = [max(code.byte(CODE_SHORT), code.number(CODE_LONG)) for code in model.records(MODEL_CODES)]
        buffers = model.records(MODEL_BUFFERS)
        graph = model.records(MODEL_GRAPHS)[0]
        self.constants: dict[int, Tensor] = {}
        for index, tensor in enumerate(graph.records(GRAPH_TENSORS)):
            stored = buffers[tensor.number(TENSOR_BUFFER)].values(0, np.uint8)
            if len(stored):
                values = stored.view(VALUE_TYPES[tensor.byte(TENSOR_TYPE)])
                self.constants[index] = torch.tensor(values).reshape(tensor.values(TENSOR_SHAPE, np.int32).tolist())
        self.layers = [
            Layer(
                LAYERS[codes[layer.number(LAYER_CODE)]],
                layer,
                layer.values(LAYER_INPUTS, np.int32).tolist(),
                int(layer.values(LAYER_OUTPUTS, np.int32)[0]),
            )
            for layer in graph.records(GRAPH_LAYERS)
        ]
        self.input = int(graph.values(GRAPH_INPUTS, np.int32)[0])
        self.output = int(graph.values(GRAPH_OUTPUTS, np.int32)[0])

    def __call__(self, picture: np.ndarray) -> np.ndarray:
        known = {**self.constants, self.input: torch.from_numpy(picture.astype(np.float32))[None]}
        with torch.inference_mode():
            for layer in self.layers:
                known[layer.output] = layer.run(layer.record, [known[index] for index in layer.inputs])
        return known[self.output][0].numpy()
