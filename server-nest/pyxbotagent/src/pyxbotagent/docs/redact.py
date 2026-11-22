"""Keeps secrets the website publishes out of the shipped manual (docs/security, SEC-0047).

`sync_site` runs every page through `redact()` before the manifest's sha256 is taken, so what is hashed, written,
compared and indexed is already redacted. The manual ships to every customer and feeds the chat's context, so a
credential left in a page is a credential handed out; the website is a different repository and may be fixed later
or not at all.

A value is recognised by the sha256 of the value, not by the value: the plaintext is deliberately not in this file,
because writing it here would be the same leak in a different place. Add an entry with

    python -c "import hashlib,sys; print(hashlib.sha256(sys.argv[1].encode()).hexdigest())" '<the value>'

run from a shell whose history you do not keep.

Every redaction leaves a note on each sync, so the website source stays reported until someone fixes it there.
Values that merely look like credentials are reported too and left alone - deciding about those is a person's job.
"""

from __future__ import annotations

import hashlib
import re

__all__ = ["redact"]

# sha256 of the value -> what takes its place. Keep the replacement exactly as the page should read, backticks and
# all: a bare <api-key> is a valid HTML tag in markdown and disappears wherever the page is rendered.
REDACTED: dict[str, str] = {
    # the HNAS apikey-create sample output, published by the site in
    # content/installation/Hitachi-VSPG-VSP-HUS-AMS-HNAS-monitoring.htm
    "e50d0036e7362f2897030f037688a44c38661da1c7c4517a6d38fdbef29dd4f4": "`<api-key>`",
}

# a value long enough to be a secret; the longest run, so a reformatted line upstream is still the same value
_VALUE = re.compile(r"[A-Za-z0-9._+/=-]{16,}")
# the same, where the text says what it is - the only hits worth reporting as "look at this"
_LABELLED = re.compile(r"(?i)(new\s+key|api[-_ ]?key|apikey|token|secret|passw(?:or)?d)\s*[-:=]+\s*[\"']?"
                       r"([A-Za-z0-9._+/=-]{16,})")
_TRAILING = "._-="


def _random(value: str) -> bool:
    """Random enough to be a credential rather than a path, a file name or a word."""
    return "/" not in value and any(one.isdigit() for one in value) and any(one.isalpha() for one in value)


def redact(file: str, text: str, where: str = "") -> tuple[str, list[str]]:
    """The page with every known secret replaced, and what to tell whoever runs the sync. `where` is the file in the
    website's repository the page was made from, named in the note so the fix has an address."""
    told: list[str] = []
    swapped: set[str] = set()

    def swap(match: re.Match[str]) -> str:
        found = match.group(0)
        value = found.rstrip(_TRAILING)
        replacement = REDACTED.get(hashlib.sha256(value.encode("utf-8")).hexdigest())
        if replacement is None:
            return found
        if value not in swapped:
            swapped.add(value)
            told.append(f"{file}: a secret the website still publishes was replaced with {replacement}; fix "
                        f"{where or 'the site source'} too, the manual hides it but the page does not")
        return replacement + found[len(value):]

    text = _VALUE.sub(swap, text)

    seen: set[str] = set()
    for match in _LABELLED.finditer(text):
        value = match.group(2).rstrip(_TRAILING)
        if value in swapped or value in seen or not _random(value):
            continue
        seen.add(value)
        # never the value itself: these notes are printed, and a printed secret is a secret in the terminal's log
        told.append(f"{file}:{text.count(chr(10), 0, match.start()) + 1}: a credential-shaped value after "
                    f"\"{match.group(1)}\" - check whether it belongs in the manual (docs/security, SEC-0047)")
    return text, told
