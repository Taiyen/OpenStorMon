import httpx
import pytest

from pyxbotagent.testing.fake_ng import MissingRecording
from tools.offline_pilot import World
from tools.offline_pilot import world
from tools.replay_offline_pilot import ExactTransport


def test_replay_compares_the_actual_tools_and_every_input_message():
    body = {"model": "local", "messages": [{"role": "user", "content": "Count VMs"}],
            "tools": [{"function": {"name": "list_objects", "parameters": {"type": "object"}}}]}
    call = {"method": "POST", "path": "/v1/chat/completions", "request": body, "status": 200,
            "response": {"choices": []}}
    transport = ExactTransport([call])
    with httpx.Client(transport=transport) as client:
        assert client.post("https://unused.invalid/v1/chat/completions", json=body).json() == {"choices": []}
    assert transport.position == 1 and not transport.errors
    for altered in ({**body, "tools": []}, {**body, "messages": []}):
        transport = ExactTransport([call])
        with httpx.Client(transport=transport) as client, pytest.raises(AssertionError, match="Exact model input"):
            client.post("https://unused.invalid/v1/chat/completions", json=altered)
        assert transport.errors and transport.position == 0


@pytest.mark.parametrize("path", ["architecture/items", "data_status"])
def test_replay_cannot_synthesize_an_unrecorded_empty_response(path):
    ng = World(allow_generated=False)
    with pytest.raises(MissingRecording):
        ng.post(path, {"subject": {}})
    assert ng.fixture_errors


def test_error_recording_keeps_the_response_actually_played():
    from pyxbotagent.core.errors import NgError

    ng = World()
    ng.add("GET", "example", error={"status": 503})
    ng.add("GET", "example", response={"ok": True})
    with pytest.raises(NgError):
        ng.get("example")
    assert ng.recorded[0]["error"]["status"] == 503
    assert ng.get("example") == {"ok": True}
    assert ng.recorded[1]["response"] == {"ok": True}


def test_absent_volume_world_explicitly_has_no_connections():
    ng = world("absent_volume")
    assert ng.get("connections") == []
    assert ng.get("connections", {"name": "missing", "name_op": "eq"}) == []
    assert not ng.fixture_errors
