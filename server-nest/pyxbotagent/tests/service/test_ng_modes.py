"""Without an NG address, the service warns at startup and on the health page - which never names a key."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import httpx
import pytest
from starlette.testclient import TestClient

from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.ngclient.factory import NO_ADDRESS_WARNING, client_factory
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.store.memory import MemoryStore
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context, credentials

LOCAL = "https://127.0.0.1:8443"


def _recording_transport(seen: list[httpx.Request]) -> httpx.MockTransport:
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"statusCode": 200, "data": []})

    return httpx.MockTransport(handler)


def _run_service_module():
    path = Path(__file__).resolve().parents[2] / "run_service.py"
    spec = importlib.util.spec_from_file_location("pyxbotagent_run_service_for_tests", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_every_call_reads_this_ng_and_warns_when_it_has_no_address(caplog):
    seen: list[httpx.Request] = []
    from_nest = credentials(ng_base_url=None, ng_api_key="key-of-this-call-0001")  # what Nest sends
    make = client_factory(Config(ng_base_url=LOCAL), transport=_recording_transport(seen))
    make(chat_context(), from_nest).get("architecture/devices")
    assert (seen[0].url.host, seen[0].headers["apiKey"]) == ("127.0.0.1", "key-of-this-call-0001")
    assert make.describe() == {"mode": "local", "host": "127.0.0.1:8443", "pinned": False, "warning": None}

    caplog.clear()
    bare = client_factory(Config())
    assert NO_ADDRESS_WARNING in caplog.text  # said at the start, not only when the first call fails
    assert bare.describe()["warning"] == NO_ADDRESS_WARNING
    with pytest.raises(Refusal) as refused:
        bare(chat_context(), from_nest)
    assert refused.value.code == "ng_not_configured"
    run_service = _run_service_module()
    assert "WARNING" in run_service._modes_line({"storage": {"mode": "memory"}, "ng": bare.describe()})
    assert "127.0.0.1:8443" in run_service._modes_line({"storage": {"mode": "memory"}, "ng": make.describe()})


def test_health_names_the_store_and_the_ng_host_and_no_secret():
    token = "service-token-for-tests"
    runtime = Runtime(config=Config(service_token=token), clock=ManualClock(SAMPLE_NOW_MS),
                      store=MemoryStore(max_threads=50, max_data_bytes=1024),
                      ng_factory=client_factory(Config(ng_base_url=LOCAL, ng_ca_file="/srv/ng-https.crt")))
    response = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn)).get("/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["store_mode"] == "memory" and body["storage"]["max_threads"] == 50
    assert body["ng"] == {"mode": "local", "host": "127.0.0.1:8443", "pinned": True, "warning": None}
    assert token not in response.text
