"""The product's name in every text a person reads: XorMon, never NG (the team's word for it)."""

from __future__ import annotations

import re
from typing import Iterable

PRODUCT_NAME = "XorMon"
#: NG standing alone ("NG's", "in NG."), not inside a name or a path ("NG-PeWu", "/ng/", "NGINX", "XorMon NG").
_NG_WORD = re.compile(r"(?<![\w./-])(?<!XorMon )NG(?![\w/-])")


def product_words(text: str, known: Iterable[str] = ()) -> str:
    """`text` with the word NG said as XorMon; a known name that holds the word stays as written."""
    if "NG" not in text:
        return text
    kept = sorted((name for name in known if name and _NG_WORD.search(name) and name in text), key=len, reverse=True)
    if not kept:
        return _NG_WORD.sub(PRODUCT_NAME, text)
    out, last = [], 0
    for found in re.finditer("|".join(re.escape(name) for name in kept), text):
        out += [_NG_WORD.sub(PRODUCT_NAME, text[last:found.start()]), found.group(0)]
        last = found.end()
    return "".join(out) + _NG_WORD.sub(PRODUCT_NAME, text[last:])
