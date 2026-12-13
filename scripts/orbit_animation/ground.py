"""Orbit exercise registry for core, bodyweight, mobility and stretching movements."""

import ground_abs
import ground_mobility
import ground_prone
import ground_stretch

_GROUPS = (
    ground_prone,
    ground_abs,
    ground_mobility,
    ground_stretch,
)
_PLANS = {i: group.make for group in _GROUPS for i in group.IDS}
IDS = set(_PLANS)
assert len(IDS) == sum(len(g.IDS) for g in _GROUPS)


def make(i, p):
    return _PLANS[i](i, p % 1.0)
