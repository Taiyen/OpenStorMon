"""What a running service hands the turn runner: config, clock, and the store/catalog/NG factory when installed.

Each part is found at a fixed entry point (see ENTRY_POINTS), so a part can land without editing the service; a
module that fails to import or lacks its entry point stops the start rather than being mistaken for a missing part.
"""

from __future__ import annotations

import importlib
import importlib.util
from dataclasses import dataclass
from typing import Any, Callable

from .catalog_api import Catalog
from .clock import Clock, system_clock
from .config import Config
from .protocols import NgFactory, Store, TurnRunner

ENTRY_POINTS: dict[str, tuple[str, str]] = {
    "store": ("pyxbotagent.store.memory", "open_memory_store"),
    "catalog": ("pyxbotagent.catalog", "load_catalog"),
    "ng_factory": ("pyxbotagent.ngclient", "client_factory"),
    "runner": ("pyxbotagent.agent.runner", "run_turn"),
}


@dataclass
class Runtime:
    config: Config
    clock: Clock = system_clock
    store: Store | None = None
    catalog: Catalog | None = None
    ng_factory: NgFactory | None = None

    def parts(self) -> dict[str, bool]:
        return {"store": self.store is not None, "catalog": self.catalog is not None,
                "ng_client": self.ng_factory is not None}

    def modes(self) -> dict[str, Any]:
        """What the store holds and which NG is read (host only, never a key), for the health page."""
        store: dict[str, Any] | None = None
        if self.store is not None:
            describe = getattr(self.store, "describe", None)
            store = describe() if callable(describe) else {"mode": "memory"}
        ng: dict[str, Any] | None = None
        if self.ng_factory is not None:
            describe = getattr(self.ng_factory, "describe", None)
            ng = describe() if callable(describe) else {"mode": "unknown"}
        return {"store_mode": store["mode"] if store else None, "storage": store, "ng": ng}

    def close(self) -> None:
        """Stop what the parts run in the background (the store's sweeper, its connections)."""
        close = getattr(self.store, "close", None)
        if callable(close):
            close()


def module_exists(name: str) -> bool:
    try:
        return importlib.util.find_spec(name) is not None
    except ModuleNotFoundError:  # a parent package is missing
        return False


def find_entry(module: str, attr: str) -> Callable[..., Any] | None:
    """The entry point `attr` of `module`, or None when the module does not exist."""
    if not module_exists(module):
        return None
    loaded = importlib.import_module(module)
    entry = getattr(loaded, attr, None)
    if entry is None or not callable(entry):
        raise ImportError(f"{module} exists but has no callable {attr}")
    return entry


def find_runner() -> TurnRunner | None:
    return find_entry(*ENTRY_POINTS["runner"])


def open_configured_store(config: Config, clock: Clock = system_clock) -> Store | None:
    """The memory store of a service start, with the limits of the configuration."""
    open_store = find_entry(*ENTRY_POINTS["store"])
    return open_store(config, clock) if open_store is not None else None


def build_runtime(config: Config, *, clock: Clock = system_clock) -> Runtime:
    """The runtime of a service start: every installed part built from the configuration."""
    runtime = Runtime(config=config, clock=clock)
    runtime.store = open_configured_store(config, clock)
    load_catalog = find_entry(*ENTRY_POINTS["catalog"])
    if load_catalog is not None:
        runtime.catalog = load_catalog(config)
    client_factory = find_entry(*ENTRY_POINTS["ng_factory"])
    if client_factory is not None:
        runtime.ng_factory = client_factory(config)
    return runtime
