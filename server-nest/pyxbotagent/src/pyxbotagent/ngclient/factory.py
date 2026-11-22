"""Makes the NG client of one call: address from Config (PYXBOT_AGENT_NG_BASE_URL), key always from the call's own credentials."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

import httpx

from ..core.config import Config
from ..core.context import CallContext, Credentials
from ..core.errors import Refusal
from .http import NgHttpClient

LOG = logging.getLogger("pyxbotagent.ngclient")

#: Why calls from Nest will fail although the service started.
NO_ADDRESS_WARNING = ("PYXBOT_AGENT_NG_BASE_URL is not set, so every call from Nest will be refused (ng_not_configured); "
                      "the process manager sets it when it starts the service")


@dataclass(frozen=True)
class NgAddress:
    base_url: str
    api_key: str = field(repr=False)


def _usable_key(key: str) -> bool:
    return bool(key) and all(0x21 <= ord(ch) <= 0x7E for ch in key)


def check_base_url(base_url: str) -> str:
    """The base address, checked: http or https with a host. Refuses ng_not_configured otherwise."""
    base = str(base_url or "").strip().rstrip("/")
    if not base:
        raise Refusal("ng_not_configured", "The public API address of this installation is not known: "
                                           "PYXBOT_AGENT_NG_BASE_URL is not set.")
    parts = urlsplit(base)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.query or parts.fragment:
        raise Refusal("ng_not_configured", f"The public API address {base!r} is not an http(s) address.")
    return base


def host_of(base_url: str) -> str | None:
    parts = urlsplit(base_url or "")
    if not parts.hostname:
        return None
    try:
        port = parts.port
    except ValueError:
        port = None
    return f"{parts.hostname}:{port}" if port else parts.hostname


def resolve_address(creds: Credentials, *, config: Config) -> NgAddress:
    """This NG's address and the call's own key; an address the credentials carry is never used."""
    address = NgAddress(check_base_url(config.ng_base_url), creds.ng_api_key)
    if not _usable_key(address.api_key):
        raise Refusal("ng_not_configured", "The NG API key of this call cannot be sent: it holds blanks or "
                                           "characters a header cannot carry.")
    return address


class ClientFactory:
    def __init__(self, config: Config, *, transport: httpx.BaseTransport | None = None) -> None:
        self.config = config
        self._transport = transport

    def __repr__(self) -> str:
        return f"ClientFactory(host={host_of(self.config.ng_base_url)!r})"

    def __call__(self, ctx: CallContext, creds: Credentials) -> NgHttpClient:
        address = resolve_address(creds, config=self.config)
        return NgHttpClient(address.base_url, address.api_key, timeout_s=self.config.ng_timeout_s,
                            wide_timeout_s=self.config.ng_wide_timeout_s, ca_file=self.config.ng_ca_file,
                            transport=self._transport)

    @property
    def warning(self) -> str | None:
        return None if host_of(self.config.ng_base_url or "") else NO_ADDRESS_WARNING

    def describe(self) -> dict[str, Any]:
        """Host and pinned flag for the health page; never a key."""
        return {"mode": "local", "host": host_of(self.config.ng_base_url or ""),
                "pinned": bool(self.config.ng_ca_file), "warning": self.warning}


def client_factory(config: Config, *, transport: httpx.BaseTransport | None = None) -> ClientFactory:
    """transport is for tests."""
    factory = ClientFactory(config, transport=transport)
    if factory.warning:
        LOG.warning("%s", factory.warning)
    return factory


__all__ = ["ClientFactory", "NO_ADDRESS_WARNING", "NgAddress", "check_base_url", "client_factory", "host_of",
           "resolve_address"]
