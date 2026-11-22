"""What a test expects the person to read: a text written with NG, as the answer says it (XorMon)."""

from __future__ import annotations

from typing import Any

from ..core.product import product_words


def shown(value: Any) -> Any:
    if isinstance(value, str):
        return product_words(value)
    if isinstance(value, (list, tuple)):
        return type(value)(shown(one) for one in value)
    return value
