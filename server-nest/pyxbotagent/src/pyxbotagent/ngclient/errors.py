"""Maps an NG HTTP status to what it means (no_access, not_found, ambiguous, bad_request, ng_error, timeout) and to the refusal a tool answers for it."""

from __future__ import annotations

from typing import Any, Iterable, Literal

from ..core.errors import NgError, Refusal, door_of

Meaning = Literal["no_access", "not_found", "ambiguous", "bad_request", "ng_error", "timeout"]

#: Cap on candidates carried in an ambiguous refusal's detail.
MAX_CANDIDATES = 50


def meaning_of(exc: NgError) -> Meaning:
    if exc.kind == "timeout":
        return "timeout"
    status = exc.status
    if status is None or exc.kind != "status":
        return "ng_error"
    if status in (401, 402, 403):
        return "no_access"
    if status == 404 or (status == 400 and "no items found" in (exc.body or "").lower()):
        return "not_found"
    if status == 409:
        return "ambiguous"
    if 400 <= status < 500:
        return "bad_request"
    return "ng_error"


def candidates_of(exc: NgError) -> list[Any] | None:
    """The objects NG listed with a 409, when the client kept them (the HTTP client does; a replayed error does not)."""
    data = getattr(exc, "data", None)
    if isinstance(data, list):
        return data[:MAX_CANDIDATES]
    return None


def refusal_for(exc: NgError, *, asked_ids: Iterable[str] = (), asked_names: Iterable[str] = (),
                within: str | None = None) -> Refusal:
    """409 becomes an ambiguous_subject refusal with NG's candidates; everything else is refused as the core says."""
    if meaning_of(exc) != "ambiguous":
        return NgError.refusal(exc, asked_ids=asked_ids, asked_names=asked_names, within=within)
    names = [str(one) for one in asked_names if str(one or "").strip()]
    candidates = candidates_of(exc)
    said = (f"Several objects answer to the name {', '.join(names[:5])}." if names
            else f"The public API found several objects for one name on {door_of(exc.path)}.")
    detail = {"status": exc.status, "path": exc.path, "kind": exc.kind, "asked_names": names[:50] or None,
              "candidates": candidates}
    return Refusal("ambiguous_subject", said, detail=detail,
                   next_step="The person picks one of them; detail.candidates lists them." if candidates else None)


class NgHttpError(NgError):
    """An NG error raised by the HTTP client: the core fields plus `data`, what NG sent beside its message."""

    def __init__(self, status: int | None, path: str, kind: str = "status", body: Any = None, *,
                 ms: int | None = None, data: Any = None, not_sent: bool = False) -> None:
        super().__init__(status, path, kind, body, ms=ms)
        self.data = data
        #: True when the connection never opened, so the request never left and may be sent again.
        self.not_sent = not_sent

    @property
    def meaning(self) -> Meaning:
        return meaning_of(self)

    def refusal(self, *, asked_ids: Iterable[str] = (), asked_names: Iterable[str] = (),
                within: str | None = None) -> Refusal:
        return refusal_for(self, asked_ids=asked_ids, asked_names=asked_names, within=within)


__all__ = ["Meaning", "MAX_CANDIDATES", "NgHttpError", "candidates_of", "meaning_of", "refusal_for"]
