"""Paginated reads of a stored result (data-ref.json); pages are built by pyxbotagent.compose.tables.page_of so the first and later pages share the same column/cell rules."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BeforeValidator, Field

from .context import CallContext, Credentials
from .model import DATA_PAGE_CONTRACT, Uuid, XbotModel

PageErrorCode = Literal["unknown_ref", "expired", "purged", "forbidden", "thread_not_found", "malformed_request",
                        "context_invalid"]

#: The most one page may hold (data-ref.json DataPageRequest.limit).
MAX_PAGE_LIMIT = 1000
#: Cell field whose item_id is link-only (e.g. a row's parent); access checks skip it since the row shows only its name.
LINK_ONLY = "link_only"
#: The HTTP status each page refusal travels with.
PAGE_ERROR_STATUS: dict[str, int] = {"malformed_request": 400, "context_invalid": 400, "thread_not_found": 404,
                                     "unknown_ref": 404, "expired": 410, "purged": 410, "forbidden": 403}


class PageRefused(Exception):
    """A page that cannot be served, with a DataPageError code a client branches on."""

    def __init__(self, code: str, message: str, detail: Any = None) -> None:
        if code not in PAGE_ERROR_STATUS:
            raise ValueError(f"{code!r} is not a data page error code")
        super().__init__(message)
        self.code = code
        self.message = message
        #: What code and the log read beside the sentence (the error shape's detail); None when there is none.
        self.detail = detail

    @property
    def status(self) -> int:
        return PAGE_ERROR_STATUS[self.code]


def _whole_number(value: Any) -> Any:
    """A numeric string ("25") is read as its int; anything else is left for the type check to refuse."""
    if isinstance(value, str) and value.isascii() and value.isdigit():
        return int(value)
    return value


_Whole = Annotated[int, BeforeValidator(_whole_number)]


class DataRequest(XbotModel):
    """What Nest posts to /v1/data for one page: the caller (context and credentials, as for an ask), the thread
    and the result the DataRef names, and the page (data-ref.json DataPageRequest: offset, limit, series_index)."""

    schema_version: Literal["agent.data-page/1"] = DATA_PAGE_CONTRACT
    context: CallContext
    credentials: Credentials
    thread_id: Uuid
    ref: Annotated[str, Field(min_length=1, max_length=64)]
    offset: Annotated[_Whole, Field(ge=0)]
    limit: Annotated[_Whole, Field(ge=1, le=MAX_PAGE_LIMIT)]
    series_index: Annotated[_Whole, Field(ge=0)] | None = None
    context_raw: str | None = None


def data_page_error(code: str, message: str, detail: Any = None) -> dict[str, Any]:
    """A DataPageError document {code, message, detail}: code for branching, message for the person, detail left out when none."""
    if code not in PAGE_ERROR_STATUS:
        raise ValueError(f"{code!r} is not a data page error code")
    error: dict[str, Any] = {"code": code, "message": str(message)[:2000]}
    if detail is not None:
        error["detail"] = detail
    return {"schema_version": DATA_PAGE_CONTRACT, "error": error}


__all__ = ["DataRequest", "LINK_ONLY", "MAX_PAGE_LIMIT", "PAGE_ERROR_STATUS", "PageErrorCode", "PageRefused",
           "data_page_error"]
