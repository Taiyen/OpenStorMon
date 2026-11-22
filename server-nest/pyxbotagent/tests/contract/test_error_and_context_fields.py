from __future__ import annotations

import json

from pyxbotagent.core import schemas
from pyxbotagent.core.context import CallContext
from pyxbotagent.core.datapage import PageRefused, data_page_error
from pyxbotagent.testing import chat_context


def test_a_page_refusal_has_the_one_error_shape():
    with_detail = data_page_error("forbidden", "You may no longer see every object of this table.",
                                  {"route": "exporter/configuration", "status": 403})
    assert with_detail["error"] == {"code": "forbidden", "message": "You may no longer see every object of this table.",
                                    "detail": {"route": "exporter/configuration", "status": 403}}
    assert not schemas.errors(with_detail, "data-ref#/$defs/DataPageError")
    plain = data_page_error("expired", "The data read before is no longer stored.")
    assert "detail" not in plain["error"]
    assert not schemas.errors(plain, "data-ref#/$defs/DataPageError")
    refused = PageRefused("forbidden", "no", detail={"status": 403})
    assert (refused.status, refused.detail) == (403, {"status": 403})
    assert PageRefused("expired", "gone").detail is None


def test_the_ui_base_is_accepted_and_left_out_while_it_is_not_sent():
    ctx = chat_context()
    dumped = ctx.to_json()
    assert "ui_base" not in dumped
    assert not schemas.errors(dumped, "call-context#/$defs/CallContext")
    sent = dict(dumped, ui_base="https://xormon.example.invalid/")
    assert not schemas.errors(sent, "call-context#/$defs/CallContext")
    parsed = CallContext.model_validate(json.loads(json.dumps(sent)))
    assert parsed.ui_base == "https://xormon.example.invalid/" and parsed.to_json()["ui_base"] == sent["ui_base"]
    assert schemas.errors(dict(dumped, ui_url="https://x.invalid/"), "call-context#/$defs/CallContext")
