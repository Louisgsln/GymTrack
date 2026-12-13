"""Orbit lower-body catalogue."""

import lower_cardio
import lower_jump
import lower_machine
import lower_strength

_GROUPS = (lower_strength, lower_machine, lower_cardio, lower_jump)
_ROUTE = {i: module.make for module in _GROUPS for i in module.IDS}
IDS = set(_ROUTE)


def make(i, p):
    return _ROUTE[i](i, p % 1)
