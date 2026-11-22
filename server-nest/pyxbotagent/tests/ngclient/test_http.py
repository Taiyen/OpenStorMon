"""The HTTP client unwraps NG's data, turns failures into typed NgError, logs every call, and never leaks the key."""

from __future__ import annotations

import json

import httpx
import pytest

from pyxbotagent.core.errors import NgError
from pyxbotagent.core.protocols import NgClient
from pyxbotagent.ngclient import NgHttpClient, NgHttpError, clean_path, meaning_of, quote_segment, refusal_for

KEY = "k3y-that-must-never-leak-0123456789"


def client_for(handler, **kwargs) -> NgHttpClient:
    return NgHttpClient("https://ng.test", KEY, transport=httpx.MockTransport(handler), **kwargs)


def test_get_speaks_to_the_api_root_with_the_key_and_unwraps_the_wrapper():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"statusCode": 200, "data": {"items": [{"item_id": "a"}]}})

    ng = client_for(handler)
    assert isinstance(ng, NgClient)
    data = ng.get("/api/public/v1/architecture/search", {"q": "app01", "limit": 10, "empty": None, "exact": True})
    assert data == {"items": [{"item_id": "a"}]}
    request = seen[0]
    assert request.url.path == "/api/public/v1/architecture/search"
    assert dict(request.url.params) == {"q": "app01", "limit": "10", "exact": "true"}
    assert request.headers["apiKey"] == KEY
    calls = ng.take_calls()
    assert [(c.method, c.path, c.status) for c in calls] == [("GET", "architecture/search", 200)]
    assert calls[0].bytes > 0
    assert KEY not in json.dumps([c.model_dump() for c in calls])
    assert ng.take_calls() == []
    assert KEY not in repr(ng)


def test_every_call_asks_for_an_uncompressed_answer():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"metadata": {"total": 0}, "items": []})

    ng = client_for(handler)
    ng.get("architecture/search", {"q": "app01"})
    ng.post("exporter/timeseries/aggregate", {"scope": {"kind": "vm"}, "metric": ["cpu"]})
    assert [request.headers["accept-encoding"] for request in seen] == ["identity", "identity"]


def test_post_sends_compact_json_and_answers_a_bare_body_as_it_came():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["content-type"] == "application/json"
        assert json.loads(request.content) == {"uuids": ["a"], "metric": ["cpu"]}
        return httpx.Response(200, json={"metadata": {"total": 1}, "items": [{"item_id": "a", "value": 3.5}]})

    ng = client_for(handler)
    answer = ng.post("exporter/timeseries/aggregate", {"uuids": ["a"], "metric": ["cpu"]})
    assert answer["items"][0]["value"] == 3.5


@pytest.mark.parametrize("status, body, meaning, code", [
    (401, {"statusCode": 401, "message": "Unauthorized"}, "no_access", "no_access"),
    (403, {"statusCode": 403, "message": "Item not visible"}, "no_access", "no_access"),
    (404, {"statusCode": 404, "message": "Item 'x' not found"}, "not_found", "unknown_item"),
    (400, {"statusCode": 400, "message": "No items found"}, "not_found", "unknown_item"),
    (400, {"statusCode": 400, "message": ["metric must be a string"]}, "bad_request", "ng_error"),
    (500, {"statusCode": 500, "message": "Internal Server Error"}, "ng_error", "ng_error"),
    (502, "<html>bad gateway</html>", "ng_error", "ng_error"),
])
def test_statuses_become_typed_errors(status, body, meaning, code):
    def handler(request: httpx.Request) -> httpx.Response:
        if isinstance(body, str):
            return httpx.Response(status, text=body)
        return httpx.Response(status, json=body)

    ng = client_for(handler)
    with pytest.raises(NgError) as failed:
        ng.post("exporter/configuration", {"uuids": ["a"]})
    assert failed.value.status == status and failed.value.kind == "status"
    assert meaning_of(failed.value) == meaning
    assert failed.value.refusal(asked_ids=["a"]).code == code
    assert ng.take_calls()[0].status == status


def test_a_wrapped_error_under_http_200_is_an_error():
    ng = client_for(lambda request: httpx.Response(200, json={"statusCode": 404, "message": "not found"}))
    with pytest.raises(NgError) as failed:
        ng.get("architecture/relations/x", {"direction": "parents"})
    assert failed.value.status == 404 and meaning_of(failed.value) == "not_found"


def test_409_is_an_ambiguous_subject_with_ngs_candidates():
    candidates = [{"item_id": "a", "label": "db01", "hw_type": "vmware"},
                  {"item_id": "b", "label": "db01", "hw_type": "linux"}]

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(409, json={"statusCode": 409, "error": "Multiple items match the name 'db01'",
                                         "message": "Multiple items match the name 'db01'", "data": candidates})

    ng = client_for(handler)
    with pytest.raises(NgHttpError) as failed:
        ng.get(f"architecture/relations/{quote_segment('db01')}", {"direction": "parents"})
    assert failed.value.meaning == "ambiguous"
    assert failed.value.data == candidates
    refusal = failed.value.refusal(asked_names=["db01"])
    assert refusal.code == "ambiguous_subject"
    assert refusal.detail["candidates"] == candidates
    # the same meaning for an error that carries no candidates (a replayed one)
    plain = NgError(409, "architecture/relations/db01", "status", "Multiple items match")
    assert refusal_for(plain, asked_names=["db01"]).code == "ambiguous_subject"


def test_no_answer_in_time_is_a_timeout_and_the_limit_is_per_call():
    limits = []

    def handler(request: httpx.Request) -> httpx.Response:
        limits.append(request.extensions["timeout"]["read"])
        raise httpx.ReadTimeout("slow", request=request)

    ng = client_for(handler, timeout_s=40)
    with pytest.raises(NgError) as failed:
        ng.post("exporter/timeseries/aggregate", {"scope": {"kind": "vm"}}, timeout_s=20)
    assert failed.value.kind == "timeout" and failed.value.status is None
    assert failed.value.refusal().code == "timeout"
    with pytest.raises(NgError):
        ng.get("architecture/classes")
    assert limits == [20, 40]
    assert [call.status for call in ng.take_calls()] == [None, None]


def test_an_answer_that_trickles_past_the_limit_is_a_timeout():
    import time

    def trickle():
        for _ in range(5):
            time.sleep(0.03)
            yield b" "

    ng = client_for(lambda request: httpx.Response(200, content=trickle()))
    with pytest.raises(NgError) as failed:
        ng.get("architecture/classes", timeout_s=0.05)
    assert failed.value.kind == "timeout"


def test_a_connection_that_never_opened_is_tried_once_more():
    tries = []

    def handler(request: httpx.Request) -> httpx.Response:
        tries.append(1)
        if len(tries) == 1:
            raise httpx.ConnectError("refused", request=request)
        return httpx.Response(200, json={"statusCode": 200, "data": []})

    ng = client_for(handler)
    assert ng.get("architecture/devices") == []
    assert len(tries) == 2
    assert [call.status for call in ng.take_calls()] == [None, 200]

    down = client_for(lambda request: (_ for _ in ()).throw(httpx.ConnectError("refused", request=request)))
    with pytest.raises(NgError) as failed:
        down.get("architecture/devices")
    assert failed.value.kind == "connection" and failed.value.refusal().code == "ng_error"


def test_a_body_that_is_not_json_and_a_redirect_are_errors():
    ng = client_for(lambda request: httpx.Response(200, text="<html>login</html>"))
    with pytest.raises(NgError) as failed:
        ng.get("architecture/classes")
    assert failed.value.kind == "not_json"

    followed = []

    def redirect(request: httpx.Request) -> httpx.Response:
        followed.append(str(request.url))
        return httpx.Response(302, headers={"Location": "https://elsewhere.test/steal"})

    ng = client_for(redirect)
    with pytest.raises(NgError) as failed:
        ng.get("architecture/classes")
    assert failed.value.status == 302
    assert followed == ["https://ng.test/api/public/v1/architecture/classes"]


def test_paths_stay_under_the_api_root():
    assert clean_path("/api/public/v1/exporter/timeseries/") == "exporter/timeseries"
    for bad in ("https://elsewhere/x", "../admin", "a/../b", "search?q=1", "a b", ""):
        with pytest.raises(ValueError):
            clean_path(bad)
    assert quote_segment("db 01/a") == "db%2001%2Fa"


def test_a_base_url_with_or_without_the_api_root_is_the_same():
    for base in ("https://ng.test", "https://ng.test/", "https://ng.test/api/public/v1/"):
        assert NgHttpClient(base, KEY).api_root == "https://ng.test/api/public/v1"
