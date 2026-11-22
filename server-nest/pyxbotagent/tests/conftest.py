"""Shared fixtures for the agent tests: import path setup, the core's test doubles as pytest fixtures, and one
whole turn with a scripted model (turn) that any test folder can run. No test touches the network or a shared
database."""

from __future__ import annotations

import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Callable

import pytest

SRC = Path(__file__).resolve().parents[1] / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from pyxbotagent.adapters import ScriptedAdapter, openai_chat, posting  # noqa: E402
from pyxbotagent.compose.sentences import times_of  # noqa: E402
from pyxbotagent.core.clock import ManualClock  # noqa: E402
from pyxbotagent.core.errors import NgError  # noqa: E402
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, chat_context, tool_ctx  # noqa: E402
from pyxbotagent.testing.fake_ng import MissingRecording, normalize_path  # noqa: E402
from pyxbotagent.agent.runner import run_turn  # noqa: E402
from pyxbotagent.catalog import NgMetadataCache  # noqa: E402
from pyxbotagent.core.config import Config  # noqa: E402
from pyxbotagent.core.runtime import Runtime  # noqa: E402
from pyxbotagent.testing import ask_request, credentials, turn_world  # noqa: E402
from pyxbotagent.tools import identity  # noqa: E402

CLASSES_PATH = "architecture/classes"
ITEMS_PATH = "architecture/items"
CONNECTIONS_PATH = "connections"
RELATIONS_PATH = "architecture/relations/"
#: How what is above an object is read to place it (tools.identity.read_above).
PLACE_READ = {"direction": "ancestry", "depth": 3}


def _metadata_list(path: str) -> bool:
    parts = normalize_path(path).split("/")
    return (normalize_path(path) == CLASSES_PATH
            or (len(parts) == 6 and parts[:2] == ["architecture", "class"] and parts[3] == "hw_type"
                and parts[5] == "subsystems"))


def _exact_name_read(method: str, path: str, payload) -> bool:
    """The second door a settled name is checked at: NG's listing by one name and nothing else."""
    return (method == "POST" and normalize_path(path) == ITEMS_PATH and isinstance(payload, dict)
            and set(payload) == {"subject", "page", "limit"} and isinstance(payload["subject"], dict)
            and set(payload["subject"]) == {"names"})


class TestNg(FakeNg):
    """FakeNg that answers unrecorded class/kind listings with an empty list instead of failing, so tests that
    don't care about labels don't need to record them. An unrecorded exact read of a name answers as an NG without
    that door (404), so the search's own word stands; a test about two doors records the read. So does an unrecorded
read of the configured connections, of one object's relations read for the health of its parts, or of what is above
an object read to place it among others of its name: a test about them records it."""

    __test__ = False  # not a test class, whatever its name

    def _play(self, method, path, payload):
        try:
            return super()._play(method, path, payload)
        except MissingRecording:
            if method == "GET" and _metadata_list(path):
                return []
            if _exact_name_read(method, path, payload):
                raise NgError(404, ITEMS_PATH, "status", "not recorded") from None
            if method == "GET" and normalize_path(path) == CONNECTIONS_PATH:
                raise NgError(404, CONNECTIONS_PATH, "status", "not recorded") from None
            if method == "GET" and normalize_path(path).startswith(RELATIONS_PATH) and payload == {"direction":
                                                                                                    "children"}:
                raise NgError(404, normalize_path(path), "status", "not recorded") from None
            if method == "GET" and normalize_path(path).startswith(RELATIONS_PATH) and payload == PLACE_READ:
                raise NgError(404, normalize_path(path), "status", "not recorded") from None
            raise


@pytest.fixture(autouse=True)
def said_now():
    """Times outside an answer are said against the samples' now, so a year never creeps into them after 2026."""
    with times_of(SAMPLE_NOW_MS):
        yield


@pytest.fixture(autouse=True)
def model_clients():
    """Closes adapter-shared clients (pyxbotagent.adapters.posting) and forgets what servers were learned to take after
    every test so none leak into the next one."""
    yield
    posting.reset_clients()
    openai_chat.forget_layouts()


@pytest.fixture(autouse=True)
def no_ng_pages_kept():
    """The pages NG gave in one test are not known in the next."""
    from pyxbotagent.compose import links

    links.forget_paths()
    yield
    links.forget_paths()


@pytest.fixture(autouse=True)
def no_ng_metadata_kept():
    """The architecture NG gave in one test is not known in the next."""
    yield
    identity.use_metadata_cache(None)
    identity.forget_ng_metadata()


@pytest.fixture
def clock() -> ManualClock:
    return ManualClock(SAMPLE_NOW_MS)


@pytest.fixture
def collection_ok(fake_ng, clock):
    """Explicit successful evidence for tests that require a complete health verdict."""
    def record(*item_ids):
        body = {"start": clock(), "end": clock(), "problems_only": True}
        if item_ids:
            body["item_ids"] = list(item_ids)
        fake_ng.add("POST", "data_status", body=body, response=[])
    return record


@pytest.fixture
def ctx():
    return chat_context()


@pytest.fixture
def store(clock, ctx) -> MemoryStore:
    memory = MemoryStore(clock=clock)
    memory.open_thread(ctx)
    return memory


@pytest.fixture
def fake_ng() -> FakeNg:
    return TestNg()


@pytest.fixture
def catalog() -> StaticCatalog:
    return StaticCatalog()


@pytest.fixture
def tctx(ctx, catalog, clock):
    return tool_ctx(call=ctx, catalog=catalog, clock=clock)


@pytest.fixture
def ng_definitions(fake_ng, clock):
    """A fresh metadata cache per test with NG's definitions of the stand-in world recorded (turn_world)."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    turn_world.record_definitions(fake_ng)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def world() -> turn_world.World:
    return turn_world.World()


@pytest.fixture
def kit() -> SimpleNamespace:
    """The helpers of the stand-in world for the tests (test files do not import from conftest)."""
    return SimpleNamespace(seed_cpu=turn_world.seed_cpu, looks_up=turn_world.looks_up,
                           model_config=turn_world.model_config,
                           MODEL_KEY=turn_world.MODEL_KEY, OBJECTS=turn_world.OBJECTS, VALUES=turn_world.VALUES,
                           SAMPLES=turn_world.SAMPLES, HOUR_MS=turn_world.HOUR_MS)


@pytest.fixture
def agent_catalog() -> StaticCatalog:
    return turn_world.agent_catalog()


@pytest.fixture
def runtime(clock, store, fake_ng, agent_catalog) -> Runtime:
    return Runtime(config=Config(), clock=clock, store=store, catalog=agent_catalog,
                   ng_factory=lambda ctx, creds: fake_ng)


@pytest.fixture
def turn(runtime, world, ng_definitions) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """Run one turn with a scripted model: turn(message, steps, **ask fields) -> (Message, the scripted model).
    scripted_language is what a scripted compose_answer without a language names (None: sent as scripted)."""
    counter = {"n": 0}

    def run(message: str, steps: list[Any], *, model: Any = "default", environ: dict[str, str] | None = None,
            scripted_language: str | None = "en", **fields: Any):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language=scripted_language)
        config = turn_world.model_config() if model == "default" else model
        request = ask_request(message, credentials=credentials(model=config),
                              turn_token=f"turn-{counter['n']}", **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=world.registry,
                          environ=environ or {})
        return answer, adapter

    return run


@pytest.fixture
def chosen_windows_allowed(monkeypatch):
    """Lets a measure read take a window the model chose for a sentence naming none, as before 11 Oct, for tests of
    what such a window does further on (read as sent, binding, a retry after NG failed). A turn with no room to read
    again still reads it, and tools outside measures always do; the guard itself is tested in
    tests/xbot_gpt41/test_c2_a_period_nobody_named_is_never_read.py."""
    from pyxbotagent.agent import loop
    monkeypatch.setattr(loop, "_PERIOD_GUARDED", frozenset())
