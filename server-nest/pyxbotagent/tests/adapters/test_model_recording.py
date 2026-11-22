"""Recording is opt-in and keeps wire bodies, not credentials or only request hashes."""

import json
import stat

import httpx
import pytest

from pyxbotagent.adapters.recorder import RecordingTransport


def test_records_the_exact_tool_schema_messages_response_and_usage_privately(tmp_path):
    sent = {"model": "fixture", "messages": [{"role": "user", "content": "Count pools"}],
            "tools": [{"type": "function", "function": {"name": "count", "parameters": {"type": "object"}}}]}
    reply = {"choices": [{"message": {"tool_calls": [{"function": {"name": "count", "arguments": "{}"}}]}}],
             "usage": {"prompt_tokens": 123, "completion_tokens": 7}}
    transport = RecordingTransport(httpx.MockTransport(lambda request: httpx.Response(200, json=reply)),
                                    secrets=["private-fixture-key"])
    with httpx.Client(transport=transport) as client:
        client.post("https://user:password@example.invalid/v1/chat/completions?key=private-fixture-key",
                    headers={"Authorization": "Bearer private-fixture-key"}, json=sent)
    target = tmp_path / "wire.json"
    assert transport.write(target) == 1
    document = json.loads(target.read_text())
    assert document["calls"][0]["request"] == sent and document["calls"][0]["response"] == reply
    assert not document["training_approved"]
    assert "private-fixture-key" not in target.read_text() and "password" not in target.read_text()
    assert stat.S_IMODE(target.stat().st_mode) == 0o600
    with pytest.raises(FileExistsError):
        transport.write(target)


def test_failure_records_no_exception_message_and_a_probe_stays_distinguishable():
    def fail(request):
        raise httpx.ReadTimeout("a secret may occur here")
    transport = RecordingTransport(httpx.MockTransport(fail))
    with httpx.Client(transport=transport) as client, pytest.raises(httpx.ReadTimeout):
        client.post("https://example.invalid/api/chat", json={"options": {"num_predict": 1}})
    [entry] = transport.entries()
    assert entry["path"] == "/api/chat" and entry["error_type"] == "ReadTimeout"
    assert "secret" not in str(entry)


@pytest.mark.parametrize("secret", ["plain-secret", 'secret-"-with-newline\n'])
def test_a_known_secret_in_content_is_refused_without_writing_a_partial_file(tmp_path, secret):
    transport = RecordingTransport(httpx.MockTransport(lambda request: httpx.Response(200, json={})),
                                    secrets=[secret])
    with httpx.Client(transport=transport) as client:
        client.post("https://example.invalid/chat", json={"messages": [{"content": secret}]})
    with pytest.raises(ValueError):
        transport.write(tmp_path / "secret.json")
    assert not (tmp_path / "secret.json").exists()
