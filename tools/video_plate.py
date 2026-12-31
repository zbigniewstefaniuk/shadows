import math

import torch
import torch.nn.functional as F

BACKGROUND_SPREAD = 20.0
BODY_SHARE = 0.5
EDGE_STEP = 0.1
HIDDEN_STEP = 0.2
EDGE_GROW = 2
RAMP_SHARE = 0.05
LEDGE_REACH = 9
REACH_SHARE = 0.25
MIRROR_STEPS = (1.0, 0.5, 0.25, 0.0)
FILL_BLUR = 2.0
NEIGHBOURS = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
SEARCH_SHRINK = 2


def spread_background(depth):
    return BODY_SHARE * depth + (1 - BODY_SHARE) * torch.log1p(BACKGROUND_SPREAD * depth) / math.log1p(BACKGROUND_SPREAD)


def widest_near(depth, reach):
    return F.max_pool2d(depth[None, None], 2 * reach + 1, stride=1, padding=reach)[0, 0]


def attached(depth):
    opened = widest_near(-widest_near(-depth, LEDGE_REACH), LEDGE_REACH)
    near = widest_near(depth, LEDGE_REACH)
    ledge = (depth - opened > EDGE_STEP) & (near - depth > EDGE_STEP)
    return torch.where(ledge, near, depth)


def grown(depth):
    whole = attached(depth)
    near = widest_near(whole, EDGE_GROW)
    return torch.where(near - whole > EDGE_STEP, near, whole)


def bridged(depth):
    span = round(RAMP_SHARE * min(depth.shape))
    ramped = depth
    for _ in range(span):
        ramped = torch.maximum(ramped, widest_near(ramped, 1) - 1 / span)
    return torch.where(widest_near(depth, span) - depth < HIDDEN_STEP, ramped, depth)


def layered(depth):
    return bridged(grown(spread_background(depth)))


def offers(known, step):
    height, width = known.shape[-2:]
    padded = F.pad(known, (step, step, step, step), value=-1.0)
    return torch.stack(
        [padded[:, (1 + dy) * step :, (1 + dx) * step :][:, :height, :width] for dy, dx in NEIGHBOURS]
    )


def nearest_behind(depth):
    height, width = depth.shape
    rows, columns = torch.meshgrid(
        torch.arange(height, device=depth.device), torch.arange(width, device=depth.device), indexing="ij"
    )
    here = torch.stack([rows, columns]).float()
    hider = widest_near(depth, EDGE_GROW)
    known = seeds = torch.where(widest_near(depth, 1) - depth > HIDDEN_STEP, here, -1.0)
    reach = REACH_SHARE * width
    step = 2 ** math.floor(math.log2(reach))
    while step >= 1:
        offered = offers(known, step)
        place = (offered[:, 0].clamp(min=0) * width + offered[:, 1].clamp(min=0)).long()
        behind = (depth - depth.take(place) > HIDDEN_STEP) & (depth > hider.take(place) - EDGE_STEP)
        length = (offered - here).square().sum(dim=1)
        length = torch.where((offered[:, 0] >= 0) & behind & (length <= reach * reach), length, float("inf"))
        shortest, choice = length.min(dim=0)
        chosen = offered.gather(0, choice.expand(1, 2, -1, -1))[0]
        known = torch.where(shortest < float("inf"), chosen, seeds)
        step //= 2
    return here, torch.where(shortest < float("inf"), known, -1.0)


def mirrored_source(depth, here, edge):
    height, width = depth.shape
    hidden = edge[0] >= 0
    edge_row, edge_column = edge.clamp(min=0).long()
    behind = depth[edge_row, edge_column]
    source = here.clone()
    waiting = hidden.clone()
    for share in MIRROR_STEPS:
        reflected = edge + share * (edge - here)
        inside = (reflected[0] >= 0) & (reflected[0] < height) & (reflected[1] >= 0) & (reflected[1] < width)
        row, column = reflected.round().long()
        row, column = row.clamp(0, height - 1), column.clamp(0, width - 1)
        fits = waiting & inside & (depth[row, column] < behind + EDGE_STEP)
        source = torch.where(fits, reflected, source)
        waiting = waiting & ~fits
    return hidden, source


def softened(image):
    radius = math.ceil(2 * FILL_BLUR)
    offsets = torch.arange(-radius, radius + 1, device=image.device).float()
    kernel = torch.exp(-0.5 * (offsets / FILL_BLUR) ** 2)
    kernel = (kernel / kernel.sum()).repeat(image.shape[0], 1, 1)
    padded = F.pad(image[None], (radius, radius, radius, radius), mode="replicate")
    across = F.conv2d(padded, kernel[:, :, None, :], groups=image.shape[0])
    return F.conv2d(across, kernel[:, :, :, None], groups=image.shape[0])[0]


def sample(image, source, size):
    height, width = source.shape[-2:]
    grid = torch.stack([(source[1] + 0.5) / width * 2 - 1, (source[0] + 0.5) / height * 2 - 1], dim=-1)
    grid = F.interpolate(grid.permute(2, 0, 1)[None], size=size, mode="nearest-exact")
    return F.grid_sample(
        image[None], grid.permute(0, 2, 3, 1), mode="bilinear", padding_mode="border", align_corners=False
    )[0]


def hidden_background(colour, depth, size):
    coarse = F.max_pool2d(depth[None, None], SEARCH_SHRINK)[0, 0]
    here, edge = nearest_behind(coarse)
    hidden, source = mirrored_source(coarse, here, edge)
    layer = torch.cat([sample(colour, source, size), sample(depth[None], source, size)])
    weight = F.interpolate(hidden[None, None].float(), size=size, mode="bilinear", align_corners=False)[0]
    return torch.lerp(layer, softened(layer), weight)
