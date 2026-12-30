import itertools
import sys
import types
from dataclasses import dataclass

import torch
from torch import Tensor, nn

SPATIAL_DIMS = 3


def voxel_keys(coords: Tensor, shape: torch.Size) -> Tensor:
    keys = coords[:, 0].long()
    for dim in range(1, coords.shape[1]):
        keys = keys * shape[dim] + coords[:, dim]
    return keys


class NeighborCache:
    def __init__(self, coords: Tensor, shape: torch.Size, kernel_size: int) -> None:
        reach = kernel_size // 2
        keys, order = voxel_keys(coords, shape).sort()
        limits = torch.tensor(shape[1 : 1 + SPATIAL_DIMS], device=coords.device)
        self.neighbors: list[tuple[Tensor, Tensor]] = []
        for offset in itertools.product(range(-reach, reach + 1), repeat=SPATIAL_DIMS):
            moved = coords.clone()
            moved[:, 1:] += torch.tensor(offset, dtype=coords.dtype, device=coords.device)
            inside = ((moved[:, 1:] >= 0) & (moved[:, 1:] < limits)).all(dim=1)
            wanted = voxel_keys(moved, shape)
            place = torch.searchsorted(keys, wanted).clamp(max=len(keys) - 1)
            targets = (inside & (keys[place] == wanted)).nonzero()[:, 0]
            self.neighbors.append((targets, order[place[targets]]))


class SubmanifoldConv3d(nn.Module):
    def __init__(self, in_channels: int, out_channels: int, kernel_size: int, algorithm: str | None = None) -> None:
        super().__init__()
        self.kernel_size = kernel_size
        self.weight = nn.Parameter(torch.empty(out_channels, kernel_size, kernel_size, kernel_size, in_channels))
        self.bias = nn.Parameter(torch.empty(out_channels))

    def forward(
        self, feats: Tensor, coords: Tensor, shape: torch.Size, neighbor_cache: NeighborCache | None = None
    ) -> tuple[Tensor, NeighborCache]:
        cache = neighbor_cache or NeighborCache(coords, shape, self.kernel_size)
        taps = self.weight.flatten(1, SPATIAL_DIMS).unbind(1)
        total = self.bias.float().repeat(len(feats), 1)
        for tap, (targets, sources) in zip(taps, cache.neighbors, strict=True):
            total.index_add_(0, targets, (feats[sources] @ tap.T).float())
        return total.type_as(feats), cache


@dataclass
class PoolCache:
    parents: Tensor

    @property
    def T(self) -> "PoolCache":
        return self


class SparsePool3d(nn.Module):
    def __init__(self, kernel_size: int, stride: int, reduce: str) -> None:
        super().__init__()
        self.factor = kernel_size

    def forward(
        self, feats: Tensor, coords: Tensor, shape: torch.Size, output_shape: torch.Size
    ) -> tuple[Tensor, Tensor, torch.Size, PoolCache]:
        coarse = coords.clone()
        coarse[:, 1:] //= self.factor
        pooled_coords, parents, counts = coarse.unique(dim=0, return_inverse=True, return_counts=True)
        total = torch.zeros(len(pooled_coords), feats.shape[1], device=feats.device)
        total.index_add_(0, parents, feats.float())
        return (total / counts[:, None]).type_as(feats), pooled_coords, output_shape, PoolCache(parents)


class SparseUpsample3d(nn.Module):
    def __init__(self, scale_factor: int, mode: str) -> None:
        super().__init__()

    def forward(
        self,
        feats: Tensor,
        coords: Tensor,
        shape: torch.Size,
        output_coords: Tensor,
        output_shape: torch.Size,
        neighbor_cache: PoolCache,
    ) -> tuple[Tensor, Tensor, torch.Size, PoolCache]:
        upsampled_shape = torch.Size([*output_shape[:-1], feats.shape[-1]])
        return feats[neighbor_cache.parents], output_coords, upsampled_shape, neighbor_cache


def install_as_flex_gemm() -> None:
    package, layers, operations = (types.ModuleType(name) for name in ("flex_gemm", "flex_gemm.nn", "flex_gemm.ops"))
    layers.SubmanifoldConv3d = SubmanifoldConv3d
    layers.SparsePool3d = SparsePool3d
    layers.SparseUpsample3d = SparseUpsample3d
    operations.NeighborCache = NeighborCache
    sys.modules.update({"flex_gemm": package, "flex_gemm.nn": layers, "flex_gemm.ops": operations})
