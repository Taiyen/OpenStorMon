"""Configuration from the environment (PYXBOT_AGENT_*); a malformed value fails fast, no service token means no access, threads live only in memory."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Mapping

from .logs import hide

DEFAULT_MEMORY_MAX_THREADS = 1000
DEFAULT_MEMORY_MAX_DATA_MB = 256


class ConfigError(ValueError):
    """A configuration value is present but unusable."""


@dataclass(frozen=True)
class Retention:
    """How long things live (storage.json RetentionDefaults)."""

    thread_inactivity_days: int = 90
    result_data_hours: int = 24
    results_max_per_thread: int = 500


@dataclass(frozen=True)
class Config:
    host: str = ""
    port: int = 0
    #: Bearer token Nest sends; empty means every request is refused.
    service_token: str = field(default="", repr=False)
    #: The most threads held (the longest idle go first) and the most result data, in MB of JSON.
    memory_max_threads: int = DEFAULT_MEMORY_MAX_THREADS
    memory_max_data_mb: int = DEFAULT_MEMORY_MAX_DATA_MB
    #: The public API address of the NG this service runs beside, and the certificate it publishes (pinned).
    ng_base_url: str = ""
    ng_ca_file: str = ""
    retention: Retention = Retention()
    #: A context living longer than this is refused; contexts are meant to live minutes.
    context_max_lifetime_s: int = 900
    #: Clock difference tolerated between Nest and the agent for issued_at.
    context_skew_s: int = 30
    #: Patience of one NG call, and of a wide call (a scope over a whole kind) before a tool splits it.
    ng_timeout_s: float = 40.0
    ng_wide_timeout_s: float = 20.0
    #: Opt-in pilot only; does not change MCP's public tool contracts. A model with a form of its own (the trained
    #: model) gets that form whatever this says.
    prompt_profile: str = "full"
    #: Optional chat-only aggregation planning; never changes the MCP registry.
    query_route: str = "standard"
    #: Opt-in, chat only: the model declares the question card before reading (declare_question) and the answer is
    #: checked against it; off, no request changes and the MCP registry never does.
    declare_first: bool = False
    #: Opt-in, chat only: a file of solved questions; the few most like the sentence are shown to the model as data
    #: (agent.examples). Empty: none are shown and no request changes.
    examples_file: str = ""

    @property
    def token_configured(self) -> bool:
        return bool(self.service_token)


class _Source:
    def __init__(self, environ: Mapping[str, str]) -> None:
        self.environ = environ

    def get(self, name: str) -> str:
        return (self.environ.get(name) or "").strip()

    def integer(self, name: str, default: int, *, minimum: int = 0) -> int:
        raw = self.get(name)
        if not raw:
            return default
        try:
            value = int(raw)
        except ValueError:
            raise ConfigError(f"{name} must be a whole number, not {raw!r}") from None
        if value < minimum:
            raise ConfigError(f"{name} must be at least {minimum}, not {value}")
        return value


def load_config(environ: Mapping[str, str] | None = None) -> Config:
    """The configuration from `environ` (the process environment by default)."""
    src = _Source(os.environ if environ is None else environ)
    port_raw = src.get("PYXBOT_AGENT_PORT")
    port = src.integer("PYXBOT_AGENT_PORT", 0) if port_raw else 0
    if port_raw and not 0 < port < 65536:
        raise ConfigError(f"PYXBOT_AGENT_PORT must be a port number, not {port_raw!r}")
    # the log never shows a secret read here, whatever line would carry it
    hide(src.get("PYXBOT_AGENT_SERVICE_TOKEN"))
    prompt_profile = src.get("PYXBOT_AGENT_PROMPT_PROFILE") or "full"
    if prompt_profile not in ("full", "compact-v1", "trained-v1"):
        raise ConfigError("PYXBOT_AGENT_PROMPT_PROFILE must be full, compact-v1 or trained-v1")
    query_route = src.get("PYXBOT_AGENT_QUERY_ROUTE") or "standard"
    if query_route not in ("standard", "aggregate-v1"):
        raise ConfigError("PYXBOT_AGENT_QUERY_ROUTE must be standard or aggregate-v1")
    declare_first = src.get("PYXBOT_AGENT_DECLARE_FIRST") or "0"
    if declare_first not in ("0", "1"):
        raise ConfigError("PYXBOT_AGENT_DECLARE_FIRST must be 0 or 1")
    return Config(
        host=src.get("PYXBOT_AGENT_HOST"),
        port=port,
        service_token=src.get("PYXBOT_AGENT_SERVICE_TOKEN"),
        ng_base_url=src.get("PYXBOT_AGENT_NG_BASE_URL").rstrip("/"),
        ng_ca_file=src.get("PYXBOT_AGENT_NG_CA_FILE"),
        prompt_profile=prompt_profile,
        query_route=query_route,
        declare_first=declare_first == "1",
        examples_file=src.get("PYXBOT_AGENT_EXAMPLES"),
    )


def bind_address(config: Config) -> tuple[str, int]:
    """Host and port the service listens on; the process manager sets both."""
    if not config.host or not config.port:
        raise ConfigError("PYXBOT_AGENT_HOST and PYXBOT_AGENT_PORT must be set; the process manager sets them")
    return config.host, config.port
