"""The .40 turns of 8. 10. (claude-sonnet-5, typed, nothing picked): the model found SIM - eseries, listed its 16
volumes and the 56 Dell Compellent volumes, and gave up one step short of the table (unavailable 'other',
'placeholder', 'missing_scope', 'ambiguous_object'). The person read 'I could not put the answer together'. Now the
answer says what was listed and not read, and code reads the table the sentence asks over the set this turn listed
when every condition holds (agent.code_read), through the same tools and checks as the model's calls."""

from __future__ import annotations

import json
import re
import logging
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.testing.ng_rows import root_parent
from pyxbotagent.tools.measure import AGGREGATE_PATH
from tests.conftest import TestNg

ITEMS = "architecture/items"
CONFIGURATION = "exporter/configuration"
SEARCH = "architecture/search"
RELATIONS = "architecture/relations/"
VOLUME_METRICS = {"read_io": ("IO Read", "IOPS"), "write_io": ("IO Write", "IOPS"), "io_rate": ("IO", "IOPS"),
                  "read": ("Data Read", "bytes_per_second"), "write": ("Data Write", "bytes_per_second"),
                  "data_rate": ("Data", "bytes_per_second"), "resp_t_r": ("Latency Read", "millisecond"),
                  "resp_t_w": ("Latency Write", "millisecond"), "resp_t": ("Latency", "millisecond"),
                  "queue_depth": ("Queue Depth", "count")}
SHORTCUTS = {"IOPS": "IOPS", "bytes_per_second": "B/s", "millisecond": "ms", "count": "", "percent": "%",
             "bytes": "B"}
TYPED = ("Show me a table of all storage volumes from SIM - eseries and Compellent, including the average values for "
         "read IOPS, write IOPS, read data, write data, read latency, and write latency over the last 7 days. Sort by "
         "write latency.")
REPHRASED = ("Read and write IOPS and latency of the volumes of SIM - eseries and Compellent, average over the last 7 "
             "days, sorted by write latency")
WHICH = ("Which volumes of SIM - eseries and Compellent had the highest write latency last week? Show read IOPS, "
         "write IOPS and both latencies.")
GENERIC = "I could not put the answer together"


class Lab:
    """NG as the tools read it: one class, its platforms and kinds with their metric definitions, and objects under
    parents; listings, access checks, searches and table reads are answered from the objects, so a read of the wrong
    set reads the wrong objects. A value is the object's place in its kind times the key's factor (peaks double)."""

    def __init__(self, ng, *, class_: str = "storage", class_label: str = "Storage") -> None:
        self.ng, self.class_, self.class_label = ng, class_, class_label
        self.platforms: dict[str, str] = {}
        self.kinds: dict[str, list[tuple[str, str]]] = {}
        self.metrics: dict[tuple[str, str], dict[str, tuple[str, str]]] = {}
        self.items: list[dict[str, Any]] = []
        #: Keys whose reads NG fails with an error of its own, and objects it returns no value for.
        self.broken: set[str] = set()
        self.missing: set[str] = set()
        self.reads: list[dict[str, Any]] = []

    def kind(self, platform: str, platform_label: str, kind: str, label: str, *, metrics: dict[str, tuple[str, str]],
             members: list[tuple[str, str, str | None]]) -> "Lab":
        self.platforms[platform] = platform_label
        self.kinds.setdefault(platform, []).append((kind, label))
        self.metrics[(platform, kind)] = metrics
        self.items += [{"item_id": item, "label": name, "class": self.class_, "hw_type": platform, "subsystem": kind,
                        "parent_id": parent, **root_parent(self.name_of(parent), parent)} for item, name, parent in
                       members]
        return self

    def name_of(self, item_id: str | None) -> str | None:
        return next((one["label"] for one in self.items if one["item_id"] == item_id), None)

    def row(self, one: dict[str, Any]) -> dict[str, Any]:
        return {key: value for key, value in one.items() if key != "parent_id"}

    def record(self) -> "Lab":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=[{"class": self.class_, "label": self.class_label,
                                                         "active": True}])
        ng.add("GET", f"architecture/class/{self.class_}/hw_types",
               response=[{"hw_type": key, "label": label} for key, label in self.platforms.items()])
        for platform, kinds in self.kinds.items():
            grain = f"architecture/class/{self.class_}/hw_type/{platform}"
            ng.add("GET", f"{grain}/subsystems", response=[{"subsystem": kind, "label": label}
                                                           for kind, label in kinds])
            for kind, _label in kinds:
                ng.add("GET", f"{grain}/subsystem/{kind}/metrics", response=[
                    {"metric": key, "label": label, "unit": unit, "unit_state": "stated",
                     "shortcut": SHORTCUTS.get(unit)} for key, (label, unit) in self.metrics[(platform, kind)].items()])
                ng.add("GET", f"{grain}/subsystem/{kind}/properties", params={"typed": "true"}, response=[])
        played = ng._play

        def play(method: str, path: str, payload: Any) -> Any:
            answer = self.answer(method, normalize_path(path), payload)
            if answer is None:
                return played(method, path, payload)
            ng.requests.append((method, normalize_path(path), json.loads(json.dumps(payload))))
            return json.loads(json.dumps(answer))

        ng._play = play
        return self

    def _in(self, one: dict[str, Any], subject: dict[str, Any]) -> bool:
        kind = subject.get("subsystem") or subject.get("kind")
        platforms = subject.get("platforms") or ([subject["hw_type"]] if subject.get("hw_type") else [])
        container = (subject.get("container") or {}).get("item_id")
        return ((not kind or one["subsystem"] == kind) and (not platforms or one["hw_type"] in platforms)
                and (not subject.get("class") or one["class"] == subject["class"])
                and (not container or one["parent_id"] == container)
                and (not subject.get("item_ids") or one["item_id"] in subject["item_ids"])
                and (not subject.get("names") or one["label"] in subject["names"]))

    def value(self, one: dict[str, Any], key: str, values: str) -> float:
        place = [row["item_id"] for row in self.items if row["subsystem"] == one["subsystem"]].index(one["item_id"])
        factor = 1 + sorted(self.metrics[(one["hw_type"], one["subsystem"])]).index(key)
        return float((place + 1) * factor * (2 if values == "max" else 1))

    def answer(self, method: str, path: str, payload: Any) -> Any:
        if (method == "GET" and path.startswith(RELATIONS) and isinstance(payload, dict)
                and payload.get("direction") == "children"):
            above = path[len(RELATIONS):]
            rows = [self.row(one) for one in self.items if one["parent_id"] == above
                    and (not payload.get("kind") or one["subsystem"] == payload["kind"])]
            return {"item": {"item_id": above}, "direction": "children", "items": rows, "items_dropped": 0}
        if method == "GET" and path == SEARCH and isinstance(payload, dict) and payload.get("search"):
            rows = [{**self.row(one), "parents": []} for one in self.items if one["label"] == payload["search"]]
            return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0, "total": len(rows),
                                 "limit": 10}, "items": rows}
        if method != "POST" or not isinstance(payload, dict):
            return None
        if path == ITEMS and isinstance(payload.get("subject"), dict):
            rows = [self.row(one) for one in self.items if self._in(one, payload["subject"])]
            if payload.get("count"):
                return {"count": len(rows)}
            return {"count": len(rows), "page": 1, "limit": 1000, "items": rows}
        if path == CONFIGURATION and isinstance(payload.get("uuids"), list):
            return [{**self.row(one), "configuration": {}} for one in self.items if one["item_id"] in payload["uuids"]]
        if path == AGGREGATE_PATH and isinstance(payload.get("scope"), dict) and payload.get("metric"):
            self.reads.append(json.loads(json.dumps(payload)))
            key = payload["metric"][0]
            if key in self.broken:
                raise NgError(500, path, "status", "internal error")
            held = [one for one in self.items if self._in(one, payload["scope"])]
            unit = self.metrics[(held[0]["hw_type"], held[0]["subsystem"])][key][1] if held else None
            rows = [{**self.row(one), "value": self.value(one, key, payload.get("values")), "unit": unit,
                     "unit_shortcut": SHORTCUTS.get(unit), "contributed_key": key} for one in reversed(held)
                    if one["item_id"] not in self.missing]
            return {"items": rows, "metadata": {"total": len(rows), "windows": [
                {"start": int(payload["start"]) // 1000, "end": int(payload["end"]) // 1000}]}}
        return None


def volumes_lab(fake_ng, *, eseries: int = 16, compellent: int = 56, pools: bool = False) -> Lab:
    """The .40 estate of the turns: SIM - eseries with its volumes, two Compellent arrays sharing the volumes (and
    a pool on each, when asked)."""
    lab = Lab(fake_ng)
    lab.kind("eseries", "E-series", "device", "Device", metrics={}, members=[("es-device", "SIM - eseries", None)])
    lab.kind("eseries", "E-series", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"es-{at}", f"es-volume-{at:02d}", "es-device") for at in range(1, eseries + 1)])
    lab.kind("compellent", "Dell Compellent", "device", "Device", metrics={},
             members=[("sc-1", "SIM - compellent", None), ("sc-2", "SIM - compellent - 2", None)])
    lab.kind("compellent", "Dell Compellent", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"sc-v{at}", f"sc-volume-{at:02d}", "sc-1" if at <= compellent // 2 else "sc-2")
                      for at in range(1, compellent + 1)])
    if pools:
        lab.kind("compellent", "Dell Compellent", "pool", "Pool", metrics={"read_io": ("IO Read", "IOPS")},
                 members=[("sc-p1", "pool-1", "sc-1"), ("sc-p2", "pool-2", "sc-2")])
    return lab.record()


@pytest.fixture(autouse=True)
def checks_logged(caplog):
    """Why code read nothing is logged by the turn's checks."""
    caplog.set_level(logging.INFO, logger="pyxbotagent.trace.check")


@pytest.fixture(scope="module")
def real_catalog():
    return load_catalog(None)


def _chat(clock, store, ng, catalog) -> Callable[[str, list[Any]], tuple[dict[str, Any], ScriptedAdapter]]:
    """chat(sentence, steps) -> (message, model): one whole turn of the service over the real tools and catalogue."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=catalog, ng_factory=lambda ctx, creds: ng)
    turns = {"n": 0}

    def run(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        turns["n"] += 1
        model = ScriptedAdapter(steps, language="en")
        request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-code-read-{turns['n']}")
        message = run_turn(request, runtime, adapter_factory=lambda choice: model, registry=default_registry(),
                           environ={})
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message, model

    return run


@pytest.fixture
def chat(clock, store, fake_ng, real_catalog, metadata_cache):
    return _chat(clock, store, fake_ng, real_catalog)


@pytest.fixture
def world(clock, real_catalog, metadata_cache):
    """world(build) -> (chat, lab): NG built by build(ng) and a store of their own, so the turns of a pair never
    meet."""
    def make(build: Callable[[Any], Lab]) -> tuple[Callable[..., Any], Lab]:
        ng = TestNg()
        held = MemoryStore(clock=clock)
        held.open_thread(chat_context())
        return _chat(clock, held, ng, real_catalog), build(ng)

    return make


def answers(request: dict[str, Any]) -> list[dict[str, Any]]:
    """Every tool answer the model was sent so far, oldest first."""
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]


def step(name: str, args: dict[str, Any] | Callable[[list[dict[str, Any]]], dict[str, Any]]) -> Any:
    """One scripted model call; arguments built from the tool answers so far when given a function."""
    if callable(args):
        return lambda request: tool_calls((name, args(answers(request))))
    return tool_calls((name, args))


def made(answers_: list[dict[str, Any]], tool: str, key: str, at: int = -1) -> str:
    """A ref one of the earlier answers of a tool made (the newest by default)."""
    return [one for one in answers_ if one.get("tool") == tool][at]["refs_out"][key]


def found(answers_: list[dict[str, Any]], name: str) -> str:
    """The o_ ref of the object a search found by its whole name."""
    for one in answers_:
        for row in (one.get("refs_out") or {}).get("object_refs") or []:
            if row.get("name") == name:
                return row["ref"]
    raise AssertionError(f"{name} was not found")


#: What a model declares when it reads the sentence as asking a table of every object (11 Oct: code reads a table
#: only for a turn whose model declared that, never from the sentence's words).
TABLE_ASK = [{"form": "which", "about": [], "quantity": "the measures named of each object", "evidence": None}]


def gave_up(reason: str, note: str | None = None, asked: list[dict[str, Any]] | None = None) -> Any:
    claim = {"kind": "unavailable", "result_refs": [], "unavailable_reason": reason}
    return tool_calls(("compose_answer", {"claims": [{**claim, **({"note": note} if note else {})}],
                                          "language": "en", **({"asked": asked} if asked else {})}))


def declaring_table(args: Any) -> Callable[[list[dict[str, Any]]], dict[str, Any]]:
    """A compose_answer step's arguments with the table ask a model declares over the set it listed (its union, else
    every listing): a recorded turn that declared none would leave code nothing to finish since 11 Oct."""
    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        made_ = [one for one in seen if isinstance(one, dict) and (one.get("refs_out") or {}).get("selection_ref")]
        unions = [one["refs_out"]["selection_ref"] for one in made_ if one.get("tool") == "combine_selections"]
        listed = [one["refs_out"]["selection_ref"] for one in made_ if one.get("tool") in ("list_objects", "relations")]
        held = args(seen) if callable(args) else dict(args)
        return {**held, "asked": [{**TABLE_ASK[0], "about": unions[-1:] or listed}]}
    return draft


def gave_up_declaring(reason: str, form: str, about: list[str] | None = None) -> Any:
    """The model gave up after declaring an ask of `form`, about the set it listed (or `about` as given)."""
    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        listed = [one["refs_out"]["selection_ref"] for one in seen if isinstance(one, dict)
                  and one.get("tool") in ("list_objects", "combine_selections")
                  and (one.get("refs_out") or {}).get("selection_ref")]
        return {"claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": reason}], "language": "en",
                "asked": [{**TABLE_ASK[0], "form": form, "about": listed[-1:] if about is None else about}]}
    return step("compose_answer", draft)


def gave_up_table(reason: str, note: str | None = None, listings: tuple[int, ...] | None = None) -> Any:
    """The model gave up after declaring a table of every object of the set it listed (its union, else every
    listing, else the listings given by their order): the turn code may finish."""
    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        made_ = [one for one in seen if isinstance(one, dict) and (one.get("refs_out") or {}).get("selection_ref")]
        unions = [one["refs_out"]["selection_ref"] for one in made_ if one.get("tool") == "combine_selections"]
        listed = [one["refs_out"]["selection_ref"] for one in made_ if one.get("tool") in ("list_objects", "relations")]
        about = [listed[at] for at in listings] if listings is not None else unions[-1:] or listed
        claim = {"kind": "unavailable", "result_refs": [], "unavailable_reason": reason, **({"note": note} if note else {})}
        return {"claims": [claim], "language": "en",
                "asked": [{**TABLE_ASK[0], "about": about}] if about else TABLE_ASK}
    return step("compose_answer", draft)


def listed_typed() -> list[Any]:
    """1d12a922 / ed07de0c up to the first compose_answer: both searches, both listings, their union, one look-up."""
    return [step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
            step("search_objects", {"query": "SIM - eseries"}),
            step("search_objects", {"query": "Compellent"}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                         "container_ref": found(seen, "SIM - eseries")}}),
            step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
            step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                     "b": made(seen, "list_objects", "selection_ref", 1)}),
            step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "IOPS"})]


def table_of(message: dict[str, Any]) -> dict[str, Any] | None:
    return next((one for one in message["blocks"] if one.get("type") == "table"), None)


def texts(message: dict[str, Any]) -> str:
    return " ".join(str(claim.get("text") or "") for claim in message["claims"])




SIX = ("IO Read", "IO Write", "Data Read", "Data Write", "Latency Read", "Latency Write")
#: The trace line of the code read, without its count.
CODE_READ = "code reads the measures it names over them, as one table"
UNREAD_SIX = ("I listed 16 E-series Volumes on SIM - eseries and 56 Dell Compellent Volumes, but did not read their "
              "read IOPS, write IOPS, read throughput, write throughput, read latency and write latency.")


def code_steps(message: dict[str, Any]) -> list[dict[str, Any]]:
    """The trace from the code read's own line on; empty when code read nothing."""
    trace = message["trace"]
    at = next((index for index, one in enumerate(trace) if CODE_READ in str(one.get("summary"))), None)
    return [] if at is None else trace[at:]


def table_read(message: dict[str, Any], store, ctx) -> Any:
    """The read the answer's one claim stands on, from the store."""
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "count", claim
    return store.get_result(ctx, claim["source"]["result_refs"][0])


def columns_of(message: dict[str, Any]) -> list[str]:
    table = table_of(message)
    assert table is not None, texts(message)
    return [one["label"] for one in table["config"]["columns"] if one["key"].startswith("column_")]


def put_right_typed(first: str, second: str) -> list[Any]:
    """The put-right round of the typed turns: two more look-ups and a draft resting on nothing."""
    return [step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "data"}),
            step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "read data"}),
            gave_up_table(second) if second else step("compose_answer", {"claims": [
                {"kind": "value", "result_refs": [], "unavailable_reason": None}], "language": "en"})]


@pytest.mark.parametrize("first, note, second", [
    ("other", "capabilities lookup not yet complete for all requested metrics", None),  # 1d12a922
    ("other", "placeholder", "placeholder_noop"),  # ed07de0c
])
def test_the_typed_turns_get_the_table_their_sentence_asks(fake_ng, chat, store, ctx, first, note, second):
    volumes_lab(fake_ng)
    message, model = chat(TYPED, listed_typed() + [gave_up_table(first, note)] + put_right_typed(first, second))
    read = table_read(message, store, ctx)
    args = read.recipe.args
    steps = code_steps(message)
    assert (message["claims"][0]["count"], columns_of(message), args["values"], args["period"]) == (
        72, [f"{one}, avg, the last 7 days, ending now" for one in SIX], "avg", {"kind": "rolling", "rolling": "lastWeek"})
    # 11 Oct: code reads no order from the sentence's words ("Sort by write latency"); ordering is the model's
    assert "order_by" not in args
    # no model call of its own: the scripted model answered all 11 and was never asked again
    assert len(model.requests) == 11
    assert steps[0]["summary"].startswith("Nothing read answers what the sentence asks of the 72 objects")
    assert [one["tool"] for one in steps if one["kind"] == "tool"] == ["read_table"] and all(
        one["ok"] for one in steps), steps
    assert GENERIC not in texts(message) and note not in json.dumps(message)


def test_the_rephrased_turn_reads_the_union_code_makes_of_the_listings_the_sentence_names(fake_ng, chat, store, ctx):
    # dd1295fc: the model also listed the volumes of SIM - compellent, a name the sentence never says
    volumes_lab(fake_ng)
    message, model = chat(REPHRASED, [
        step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
        step("search_objects", {"query": "SIM - eseries"}),
        step("search_objects", {"query": "Compellent", "scope": {"kind": "device"}}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                     "container_ref": found(seen, "SIM - eseries")}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
        step("search_objects", {"query": "SIM - compellent"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "platform": "compellent",
                                                     "container_ref": found(seen, "SIM - compellent")}}),
        gave_up_table("missing_scope", "The request mixes two devices and asks for a single sorted table; it requires "
                                       "more steps.", listings=(0, 1)),
        step("read_selection", lambda seen: {"selection_ref": made(seen, "list_objects", "selection_ref", 2),
                                             "paging": {"offset": 20, "page_size": 20}}),
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "IOPS latency"}),
        gave_up_table("missing_scope", listings=(0, 1))])
    read = table_read(message, store, ctx)
    assert (message["claims"][0]["count"], columns_of(message), "order_by" in read.recipe.args) == (
        72, [f"{one}, avg, the last 7 days, ending now" for one in
             ("IO Read", "IO Write", "Latency Read", "Latency Write")], False)
    assert [one["tool"] for one in code_steps(message) if one["kind"] == "tool"] == ["combine_selections",
                                                                                     "read_table"]
    assert len(model.requests) == 11 and "requires more steps" not in json.dumps(message)


@pytest.mark.parametrize("put_right", [
    # f3412fa8: a question naming the two arrays by name, which no check verifies
    step("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
        "text": "Which one should I use for the write latency ranking, or should I include both?",
        "options": [{"value": "SIM - compellent"}, {"value": "SIM - compellent - 2"}, {"value": "both"}],
        "why": "ambiguous_object", "allow_free_text": True}}], "language": "en"}),
    # 26638c77
    gave_up_table("malformed_request", "Compellent volumes exist under two devices with duplicate volume names"),
])
def test_which_volumes_had_the_highest_write_latency_is_read_by_code(fake_ng, chat, store, ctx, put_right):
    volumes_lab(fake_ng)
    message, model = chat(WHICH, [
        step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
        step("search_objects", {"query": "SIM - eseries"}),
        step("search_objects", {"query": "Compellent"}),
        step("relations", lambda seen: {"object_ref": found(seen, "SIM - eseries"), "direction": "children",
                                        "kind": "volume"}),
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "latency"}),
        step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"}, "query": "IOPS"}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
        gave_up_table("ambiguous_object", "two devices named SIM - compellent and SIM - compellent - 2"), put_right])
    read = table_read(message, store, ctx)
    # 'highest' is the period reader's reading of the peak (read_table refuses another statistic); no order is read
    # from the sentence's words (11 Oct)
    assert (message["claims"][0]["count"], columns_of(message), "order_by" in read.recipe.args) == (
        72, [f"{one}, max, the last 7 days, ending now" for one in
             ("Latency Write", "IO Read", "IO Write", "Latency Read")], False)
    assert len(model.requests) == 9 and "duplicate volume names" not in json.dumps(message)


def storage_lab(fake_ng) -> Lab:
    """Two more storage platforms with volumes under their arrays."""
    lab = Lab(fake_ng)
    for platform, label in (("3par", "3PAR"), ("netapp", "NetApp")):
        lab.kind(platform, label, "device", "Device", metrics={}, members=[(f"{platform}-array", f"{label} 1", None)])
        lab.kind(platform, label, "volume", "Volume", metrics=VOLUME_METRICS,
                 members=[(f"{platform}-v{at}", f"{platform}-vol-{at}", f"{platform}-array") for at in range(1, 6)])
    return lab.record()


def test_the_volumes_of_two_other_storage_platforms_are_read_by_code(fake_ng, chat, store, ctx):
    storage_lab(fake_ng)
    message, model = chat("Read and write IOPS of the volumes of 3PAR and NetApp over the last 24 hours, sorted by "
                          "write IOPS", [
        step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "netapp"}}),
        step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                 "b": made(seen, "list_objects", "selection_ref", 1)}),
        gave_up_table("other", "placeholder"), gave_up_table("scope_too_large_for_table")])
    read = table_read(message, store, ctx)
    assert (message["claims"][0]["count"], columns_of(message), read.recipe.args["period"],
            "order_by" in read.recipe.args) == (
        10, ["IO Read, avg, the last 24 hours, ending now", "IO Write, avg, the last 24 hours, ending now"],
        {"kind": "rolling", "rolling": "lastDay"}, False)
    # the model's own union is read: code makes none
    assert [one["tool"] for one in code_steps(message) if one["kind"] == "tool"] == ["read_table"]


def vm_lab(fake_ng, *, latency: bool = False) -> Lab:
    """VMs of two hypervisors; only Nutanix VMs keep a read latency."""
    lab = Lab(fake_ng, class_="virtualization", class_label="Server")
    lab.kind("vmware", "VMware", "esxi", "ESXi", metrics={}, members=[("esx-1", "esx-01", None)])
    lab.kind("vmware", "VMware", "vm", "VM", metrics={
        "cpu_utilization_percent": ("CPU %", "percent"), "memory_active": ("Memory active", "bytes"),
        "memory_granted": ("Memory granted", "bytes")},
        members=[(f"vm-{at}", f"vmware-vm-{at}", "esx-1") for at in range(1, 4)])
    lab.kind("nutanix", "Nutanix", "host", "Host", metrics={}, members=[("nx-1", "nx-01", None)])
    lab.kind("nutanix", "Nutanix", "vm", "VM", metrics={
        "cpu_utilization_percent": ("CPU %", "percent"), "memory_used": ("Memory used", "bytes"),
        **({"read_io_latency": ("Read latency", "millisecond")} if latency else {})},
        members=[(f"nx-vm-{at}", f"nutanix-vm-{at}", "nx-1") for at in range(1, 3)])
    return lab.record()


VMS = [step("list_objects", {"scope": {"kind": "vm", "platform": "vmware"}}),
       step("list_objects", {"scope": {"kind": "vm", "platform": "nutanix"}})]


def test_cpu_and_memory_of_the_vms_of_two_hypervisors_are_read_over_the_union_code_makes(fake_ng, chat, store, ctx):
    vm_lab(fake_ng)
    message, model = chat("Show a table of CPU usage and memory usage of the VMs of VMware and Nutanix yesterday",
                          VMS + [gave_up_table("other"), gave_up_table("other")])
    read = table_read(message, store, ctx)
    assert (message["claims"][0]["count"], [one.split(",")[0] for one in columns_of(message)],
            read.recipe.args["period"], "order_by" in read.recipe.args) == (
        5, ["CPU %", "Memory active / Memory used"], {"kind": "calendar", "calendar": "yesterday"}, False)
    assert [one["tool"] for one in code_steps(message) if one["kind"] == "tool"] == ["combine_selections",
                                                                                     "read_table"]


def test_a_set_of_one_listing_is_read_without_a_union(fake_ng, chat, store, ctx):
    volumes_lab(fake_ng)
    message, model = chat("IOPS and latency of each volume of SIM - eseries over the last 7 days", [
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        gave_up_table("other"), gave_up_table("other")])
    read = table_read(message, store, ctx)
    assert (message["claims"][0]["count"], [one.split(",")[0] for one in columns_of(message)],
            "order_by" in read.recipe.args) == (16, ["IO Read", "IO Write", "Latency Read", "Latency Write"], False)
    assert [one["tool"] for one in code_steps(message) if one["kind"] == "tool"] == ["read_table"]


def test_a_verified_question_stays_and_a_question_no_check_verifies_does_not(world):
    def turn(options: Callable[[list[dict[str, Any]]], list[dict[str, Any]]]) -> dict[str, Any]:
        chat, _lab = world(volumes_lab)
        message, _model = chat(WHICH, [
            step("search_objects", {"query": "SIM - eseries"}),
            step("relations", lambda seen: {"object_ref": found(seen, "SIM - eseries"), "direction": "children",
                                            "kind": "volume"}),
            step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
            step("search_objects", {"query": "SIM - compellent"}),
            step("search_objects", {"query": "SIM - compellent - 2"}),
            gave_up_table("ambiguous_object"),
            step("compose_answer", lambda seen: {"claims": [{"kind": "question", "result_refs": [], "question": {
                "text": "Which Compellent array do you mean?", "options": options(seen), "why": "ambiguous_object",
                "allow_free_text": True}}], "language": "en"})])
        return message

    asked = turn(lambda seen: [{"object_ref": found(seen, "SIM - compellent")},
                               {"object_ref": found(seen, "SIM - compellent - 2")}])
    named = turn(lambda seen: [{"value": "SIM - compellent"}, {"value": "SIM - compellent - 2"}])
    assert ([one["kind"] for one in asked["claims"]], code_steps(asked)) == (["question"], [])
    assert [one["kind"] for one in named["claims"]] == ["count"] and code_steps(named)


def read_one_column(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """The model's read of write latency over its union, before it gave up."""
    offer = [one for one in seen if one.get("tool") == "capabilities"][-1]
    ref = next(one["ref"] for one in offer["refs_out"]["measure_refs"] if one["label"] == "Latency Write")
    return {"subject": {"selection_ref": made(seen, "combine_selections", "selection_ref")}, "measure_ref": ref,
            "period": {"kind": "rolling", "rolling": "lastWeek"}, "values": "avg"}


def test_a_refusal_of_xormon_that_stands_keeps_its_words_and_code_reads_nothing(world):
    def turn(broken: set[str]) -> dict[str, Any]:
        chat, lab = world(volumes_lab)
        lab.broken = broken
        # the first round within the profile's 8 model calls: a search, both listings, their union, a look-up, a read
        message, _model = chat(TYPED, listed_typed()[1:2] + listed_typed()[3:6] + [
            step("capabilities", {"scope": {"kind": "volume", "platforms": ["eseries", "compellent"]},
                                  "query": "write latency"}),
            step("read_metrics", read_one_column), gave_up_table("other"), gave_up_table("other")])
        return message

    refused, answered = turn({"resp_t_w"}), turn(set())
    assert (code_steps(refused), "ran into an error of its own" in texts(refused), "I listed" in texts(refused)) == (
        [], True, False), texts(refused)
    assert [one["kind"] for one in answered["claims"]] == ["count"] and code_steps(answered)


def test_listings_of_different_kinds_are_not_read_and_the_answer_says_what_was_listed(fake_ng, chat):
    lab = volumes_lab(fake_ng, pools=True)
    message, _model = chat("Read IOPS of the volumes of SIM - eseries and of the pools of Compellent last week", [
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", lambda seen: {"scope": {"kind": "volume", "container_ref": found(seen, "SIM - eseries")}}),
        step("list_objects", {"scope": {"kind": "pool", "platform": "compellent"}}),
        gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert ("I listed 16 E-series Volumes on SIM - eseries and 2 Dell Compellent Pools, but did not read their read "
            "IOPS.") in texts(message), texts(message)


def test_a_concept_one_platform_keeps_no_key_of_reads_nothing_and_says_what_was_not_read(fake_ng, chat):
    lab = vm_lab(fake_ng, latency=True)
    message, _model = chat("CPU usage and read latency of the VMs of VMware and Nutanix yesterday",
                           VMS + [gave_up_table("other", "placeholder"), gave_up_table("other", "placeholder")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert ("I listed 3 VMware VMs and 2 Nutanix VMs, but did not read the CPU utilization of the VMware VMs and the "
            "CPU utilization and read latency of the Nutanix VMs.") in texts(message), texts(message)
    assert "placeholder" not in json.dumps(message["claims"])


def test_a_sentence_that_names_no_measure_reads_nothing(fake_ng, chat):
    lab = volumes_lab(fake_ng)
    message, _model = chat("Show me a table of all storage volumes from SIM - eseries and Compellent.",
                           listed_typed()[:-1] + [gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert ("this turn listed 16 E-series Volumes and 56 Dell Compellent Volumes and read none of their measures"
            in texts(message)), texts(message)


def test_a_measure_named_by_xormon_label_that_no_concept_covers_reads_nothing(fake_ng, chat):
    lab = volumes_lab(fake_ng)
    message, _model = chat("Read IOPS and queue depth of the volumes of SIM - eseries and Compellent last week",
                           listed_typed()[:-1] + [gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert ("I listed 16 E-series Volumes on SIM - eseries and 56 Dell Compellent Volumes, but did not read their "
            "read IOPS.") in texts(message), texts(message)


@pytest.mark.parametrize("build, sentence, steps, said", [
    # a threshold: a table of every volume would show the ones it leaves out
    (volumes_lab, "Read IOPS of the volumes of SIM - eseries and Compellent with write latency over 10 ms last week",
     "typed", "I listed 16 E-series Volumes on SIM - eseries and 56 Dell Compellent Volumes, but did not read their "
              "read IOPS and write latency."),
    # a state of the objects
    (vm_lab, "CPU usage of the running VMs of VMware and Nutanix yesterday", "vms",
     "I listed 3 VMware VMs and 2 Nutanix VMs, but did not read their CPU utilization."),
    # a unit the measures are not kept in
    (volumes_lab, "Read IOPS and write latency in microseconds of the volumes of SIM - eseries and Compellent last week",
     "typed", "I listed 16 E-series Volumes on SIM - eseries and 56 Dell Compellent Volumes, but did not read their "
              "read IOPS and write latency."),
])
def test_a_turn_whose_model_declared_no_ask_reads_nothing(world, build, sentence, steps, said):
    # 11 Oct: no word of the sentence says a table is asked; only the model's declaration does
    chat, lab = world(build)
    message, _model = chat(sentence, (listed_typed()[:-1] if steps == "typed" else VMS)
                           + [gave_up("other"), gave_up("other")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert said in texts(message), texts(message)


def test_a_set_larger_than_code_reads_is_left_to_the_model(fake_ng, chat):
    lab = volumes_lab(fake_ng, eseries=300, compellent=260)
    message, _model = chat(TYPED, listed_typed() + [gave_up_table("other"), gave_up_table("other")])
    assert (code_steps(message), lab.reads) == ([], [])
    assert ("I listed 300 E-series Volumes on SIM - eseries and 260 Dell Compellent Volumes, but did not read their"
            in texts(message)), texts(message)


def test_an_answer_with_verified_data_is_left_as_it_is(world):
    def turn(first: Callable[[list[dict[str, Any]]], dict[str, Any]], steps: list[Any] | None = None
             ) -> dict[str, Any]:
        chat, _lab = world(volumes_lab)
        message, _model = chat(TYPED, (listed_typed() if steps is None else steps)
                               + [step("compose_answer", first), gave_up_table("other")])
        return message

    # read IOPS of the 56 Compellent volumes beside the refusal: an answer with data is no answer code completes
    read = step("read_metrics", lambda seen: {
        "subject": {"selection_ref": made(seen, "list_objects", "selection_ref", 1)},
        "measure_ref": next(one["ref"] for one in made(seen, "capabilities", "measure_refs")
                            if one["label"] == "IO Read"),
        "period": {"kind": "rolling", "rolling": "lastWeek"}})
    partial = turn(lambda seen: {"claims": [{"kind": "count", "result_refs": [made(seen, "read_metrics",
                                                                                   "result_ref")]},
                                            {"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}],
                                 "language": "en"}, listed_typed()[:5] + listed_typed()[-1:] + [read])
    nothing = turn(lambda seen: {"claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}],
                                 "language": "en", "asked": [{**TABLE_ASK[0], "about": [
                                     made(seen, "combine_selections", "selection_ref")]}]})
    assert code_steps(partial) == [] and any(one["kind"] == "count" and one["verification"]["passed"]
                                             and one["count"] == 56 for one in partial["claims"]), texts(partial)
    assert [one["kind"] for one in nothing["claims"]] == ["count"] and code_steps(nothing)


def test_a_failure_inside_the_code_read_leaves_the_answer_as_it_stood(fake_ng, chat, monkeypatch, caplog):
    from pyxbotagent.agent import code_read

    def broken(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("broken on purpose")

    lab = volumes_lab(fake_ng)
    monkeypatch.setattr(code_read.Plan, "table_args", broken)
    message, _model = chat(TYPED, listed_typed() + [gave_up_table("other"), gave_up_table("other")])
    assert ([one["kind"] for one in message["claims"]], lab.reads) == (["unavailable"], [])
    assert UNREAD_SIX in texts(message) and "the code read failed" in caplog.text


def test_sort_it_by_read_iops_after_a_code_read(fake_ng, chat, store, ctx):
    volumes_lab(fake_ng)
    first, _model = chat(TYPED, listed_typed() + [gave_up_table("other"), gave_up_table("other")])
    args = table_read(first, store, ctx).recipe.args
    # what the model sees of the last answer: the set its claim is about, and the table's own reading of it
    again = {**{key: args[key] for key in ("columns", "period", "values")},
             "selection_ref": first["claims"][0]["subject"]["selection_ref"],
             "order_by": {"column": "column_1", "direction": "desc", "limit": 72}}
    message, model = chat("Sort it by read IOPS", [
        step("read_table", again),
        step("compose_answer", lambda seen: {"claims": [{"kind": "count", "result_refs": [
            made(seen, "read_table", "result_ref")]}], "language": "en"})])
    assert ([one["kind"] for one in message["claims"]], message["claims"][0]["verification"]["passed"],
            [one for one in message["trace"] if one["kind"] == "tool" and not one["ok"]]) == (["count"], True, [])
    assert "highest avg IO Read first" in json.dumps(table_of(message)["badges"]) and len(model.requests) == 2



ONE_3PAR = [step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}})]
BOTH = [step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "netapp"}}),
        step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                 "b": made(seen, "list_objects", "selection_ref", 1)})]
ESERIES = [step("search_objects", {"query": "SIM - eseries"}),
           step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                        "container_ref": found(seen, "SIM - eseries")}})]
UP = [gave_up_table("other"), gave_up_table("other")]


@pytest.mark.parametrize("build, sentence, steps", [
    (storage_lab, "Show a table of read IOPS of the thin volumes of 3PAR over the last 7 days", ONE_3PAR),
    (storage_lab, "Show a table of read IOPS of the 3PAR volumes in the DR site last week", ONE_3PAR),
    (volumes_lab, "Show a table of read IOPS of the volumes with snapshots of SIM - eseries last week", ESERIES),
])
def test_the_set_read_is_the_one_the_model_declared_whatever_words_the_sentence_has(world, build, sentence, steps):
    # 11 Oct: no word list reads the sentence; the model said what it asks about, and the table says what it holds
    chat, lab = world(build)
    message, _model = chat(sentence, steps + UP)
    listed = [one for one in lab.items if one["subsystem"] == "volume"
              and (build is storage_lab and one["hw_type"] == "3par" or one["parent_id"] == "es-device")]
    assert code_steps(message) and message["claims"][0]["count"] == len(listed), texts(message)


def test_counterexample_a_declaration_about_another_set_than_this_turn_listed_reads_nothing(world, caplog):
    chat, lab = world(storage_lab)
    message, _model = chat("Show a table of read IOPS of the thin volumes of 3PAR over the last 7 days",
                           ONE_3PAR + [gave_up_declaring("other", "which", about=["o_1"])] * 2)
    assert (code_steps(message), lab.reads) == ([], []) and "not about exactly the set this turn listed" in caplog.text


def test_a_member_of_the_set_named_by_the_sentence_reads_nothing(world, caplog):
    chat, lab = world(storage_lab)
    message, _model = chat("Show a table of read IOPS of the 3PAR volume 3par-vol-1 last week", ONE_3PAR + UP)
    assert (code_steps(message), lab.reads) == ([], []) and "names an object of the set itself" in caplog.text


def test_the_model_saying_xormon_keeps_no_such_thing_is_not_overridden(world):
    chat, lab = world(storage_lab)
    message, _model = chat("Show a table of read IOPS of the 3PAR volumes last week",
                           ONE_3PAR + [gave_up_table("other"), gave_up_table("unsupported", "XorMon keeps no thin flag")])
    assert (code_steps(message), lab.reads, [one["kind"] for one in message["claims"]]) == ([], [], ["unavailable"])
    # the same turn without that judgement is read
    chat, lab = world(storage_lab)
    message, _model = chat("Show a table of read IOPS of the 3PAR volumes last week", ONE_3PAR + UP)
    assert [one["kind"] for one in message["claims"]] == ["count"] and lab.reads


def test_the_lowest_is_no_statistic_read_table_reads(world, caplog):
    chat, lab = world(storage_lab)
    message, _model = chat("Which volumes of 3PAR and NetApp had the lowest read latency last week?", BOTH + UP)
    assert (code_steps(message), lab.reads) == ([], []) and "reads no such statistic" in caplog.text


def test_a_ranking_the_model_declared_is_never_ranked_by_code(world, caplog):
    # 11 Oct: what a top N ranks by is the model's to read; code orders nothing from the sentence's words
    chat, lab = world(storage_lab)
    message, _model = chat("Top 5 volumes of 3PAR and NetApp by read IOPS last week",
                           BOTH + [gave_up_declaring("other", "priority")] * 2)
    assert (code_steps(message), lab.reads) == ([], []) and "a ranking was declared" in caplog.text


def test_a_set_larger_than_read_table_orders_is_read_unordered(world):
    # 11 Oct: "Sort by write latency" is no order code reads; 120 volumes are read as listed
    chat, lab = world(lambda ng: volumes_lab(ng, eseries=60, compellent=60))
    message, _model = chat(TYPED, listed_typed() + UP)
    assert code_steps(message) and message["claims"][0]["count"] == 120, texts(message)
    assert lab.reads and not any(one.get("ordering") for one in lab.reads)


@pytest.mark.parametrize("sentence", [
    "What was the average read latency of the 3PAR volumes last week?",
    "Read latency of the 3PAR volumes last week",
])
def test_one_value_of_the_set_the_model_declared_is_not_read_as_a_table(world, caplog, sentence):
    chat, lab = world(storage_lab)
    message, _model = chat(sentence, ONE_3PAR + [gave_up_declaring("other", "value")] * 2)
    assert (code_steps(message), lab.reads) == ([], []) and "a table of every object does not answer" in caplog.text


def test_highest_read_as_the_peak_is_never_said_as_assumed(world):
    # the period reader reads "highest" as the peak: a statistic was read, so none is said as assumed (11 Oct: the old
    # note said "no statistic was named" of it)
    chat, lab = world(volumes_lab)
    message, _model = chat(WHICH, ESERIES + [step("list_objects", {"scope": {"kind": "volume",
                                                                            "platform": "compellent"}})] + UP)
    badges = json.dumps([one for block in message["blocks"] for one in block.get("badges") or []], ensure_ascii=False)
    assert "no statistic was read" not in badges, badges
    assert code_steps(message) and {one.get("values") for one in lab.reads} == {"max"}, lab.reads


def test_a_code_read_set_aside_is_said_so_in_the_trace_and_the_answer_says_what_was_not_read(world):
    chat, lab = world(storage_lab)
    lab.missing = {"3par-v2"}
    message, _model = chat("Show a table of read IOPS of the 3PAR volumes last week", ONE_3PAR + UP)
    trace = [one["summary"] for one in code_steps(message)]
    assert trace[-2:] == ["The table code read is set aside, and nothing this answer says rests on it: it came back "
                          "incomplete.", "composed 1 claim(s): 0 verified, 1 failed"], trace
    assert "I listed 5 3PAR Volumes, but did not read their read IOPS." in texts(message), texts(message)


def test_a_turn_the_model_ended_with_no_drafts_and_no_declaration_is_not_read_by_code(fake_ng, chat, store, ctx):
    # 3f29ab4f / a447213d: compose_answer with no claim, twice; the turn ended invalid with no put-right round
    volumes_lab(fake_ng)
    empty = step("compose_answer", {"claims": [], "language": "en"})
    message, model = chat(TYPED, listed_typed() + [empty, empty])
    # 11 Oct: no declaration, no code read: the answer says what was listed and not read
    assert code_steps(message) == [] and "I listed" in texts(message), texts(message)


# review 11 Oct: what code reads is said, and only a ranking the model made is followed

def test_every_table_code_reads_says_it_applied_no_condition_of_the_question(world):
    chat, _lab = world(storage_lab)
    message, _model = chat("Show a table of read IOPS of the thin volumes of 3PAR over the last 7 days", ONE_3PAR + UP)
    badges = json.dumps([one for block in message["blocks"] for one in block.get("badges") or []])
    assert code_steps(message) and "no condition, order or limit of the question was applied" in badges, badges
    # joined to a note already there as its own sentence (review 11 Oct: "... with a value This table ...")
    assert not re.search(r"[a-z0-9] This table was read by code", badges), badges


@pytest.mark.parametrize("about", ["part", "none"])
def test_counterexample_a_declaration_about_part_of_the_set_or_none_reads_nothing(world, caplog, about):
    chat, lab = world(storage_lab)

    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        first = made(seen, "list_objects", "selection_ref", 0)
        return {"claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}],
                "language": "en", "asked": [{**TABLE_ASK[0], "about": [first] if about == "part" else []}]}
    message, _model = chat("Read and write IOPS of the volumes of 3PAR and NetApp over the last 24 hours",
                           BOTH + [step("compose_answer", draft)] * 2)
    assert (code_steps(message), lab.reads) == ([], []) and "not about exactly the set" in caplog.text


def test_counterexample_a_ranking_beside_another_ask_reads_nothing(world, caplog):
    chat, lab = world(storage_lab)

    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        union = made(seen, "combine_selections", "selection_ref")
        return {"claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}],
                "language": "en", "asked": [{**TABLE_ASK[0], "about": [union]},
                                            {**TABLE_ASK[0], "form": "priority", "about": [union]}]}
    message, _model = chat("Top 5 volumes of 3PAR and NetApp by read IOPS last week",
                           BOTH + [step("compose_answer", draft)] * 2)
    assert (code_steps(message), lab.reads) == ([], []) and "a ranking was declared beside other asks" in caplog.text
