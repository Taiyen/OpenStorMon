"""A call's NG client reads the NG this service runs beside, using that call's own key."""

from __future__ import annotations

import httpx
import pytest

from pyxbotagent.core.config import Config, load_config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.protocols import NgClient
from pyxbotagent.core.runtime import ENTRY_POINTS, find_entry
from pyxbotagent.ngclient import NgHttpClient, client_factory
from pyxbotagent.testing import chat_context, credentials, mcp_context

CA_FILE = "/home/xormon/.xormon/ng-https.crt"


def test_the_service_finds_the_factory_where_it_looks():
    module, attr = ENTRY_POINTS["ng_factory"]
    assert find_entry(module, attr) is client_factory


def test_the_client_speaks_to_this_ng_with_the_calls_key_and_the_fixed_limits():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"statusCode": 200, "data": []})

    config = load_config({"PYXBOT_AGENT_NG_BASE_URL": "https://127.0.0.1:8443"})
    make = client_factory(config, transport=httpx.MockTransport(handler))
    ng = make(chat_context(), credentials(ng_base_url=None, ng_api_key="key-of-this-call-0001"))
    assert isinstance(ng, NgClient) and isinstance(ng, NgHttpClient)
    assert (ng.timeout_s, ng.wide_timeout_s, ng.source) == (40.0, 20.0, "credentials")
    ng.get("architecture/devices")
    assert seen[0].url.host == "127.0.0.1" and seen[0].headers["apiKey"] == "key-of-this-call-0001"


def test_an_address_the_credentials_carry_is_never_used():
    make = client_factory(Config(ng_base_url="https://127.0.0.1:8443"))
    for ctx in (chat_context(), mcp_context(), chat_context(channel="dev")):
        ng = make(ctx, credentials(ng_base_url="https://another-ng.test"))
        assert ng.api_root == "https://127.0.0.1:8443/api/public/v1"


def test_no_address_is_ng_not_configured():
    make = client_factory(Config())
    with pytest.raises(Refusal) as refused:
        make(chat_context(), credentials(ng_base_url="https://another-ng.test"))
    assert refused.value.code == "ng_not_configured"
    with pytest.raises(Refusal) as refused:
        client_factory(Config(ng_base_url="ftp://ng.test"))(chat_context(), credentials())
    assert refused.value.code == "ng_not_configured"


def test_the_certificate_ng_publishes_is_pinned_for_every_channel():
    config = load_config({"PYXBOT_AGENT_NG_BASE_URL": "https://127.0.0.1:8443", "PYXBOT_AGENT_NG_CA_FILE": CA_FILE})
    make = client_factory(config)
    for ctx in (chat_context(), mcp_context(), chat_context(channel="dev")):
        client = make(ctx, credentials())
        assert client.ca_file == CA_FILE and client.insecure is False


def test_the_removed_switches_change_nothing():
    environ = {"PYXBOT_AGENT_NG_BASE_URL": "https://127.0.0.1:8443", "PYXBOT_AGENT_NG_CA_FILE": CA_FILE,
               "PYXBOT_AGENT_NG_INSECURE": "1", "PYXBOT_AGENT_NG_OVERRIDE": "1", "PYXBOT_AGENT_NG_OVERRIDE_BASE_URL": "https://lab.test",
               "PYXBOT_AGENT_NG_OVERRIDE_API_KEY": "override-key-for-dev-0123456789",
               "PYXBOT_AGENT_NG_REMOTE_BASE_URL": "https://ng-remote.test", "PYXBOT_AGENT_NG_REMOTE_API_KEY": "remote-key-0123"}
    make = client_factory(load_config(environ))
    dev = make(chat_context(channel="dev"), credentials(ng_api_key="key-of-this-call-0001"))
    assert dev.api_root == "https://127.0.0.1:8443/api/public/v1" and dev.source == "credentials"
    assert dev._headers["apiKey"] == "key-of-this-call-0001"
    assert dev.insecure is False and dev.ca_file == CA_FILE
