"""A word is read as class, platform, kind or property (in that order) before it's looked up as a name - e.g.
"Tape" is the class, not a device that happens to be named Tape, and "slots" is a property, not a kind."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog.catalog import ScopeWord
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents


class WordsCatalog(StaticCatalog):
    """A test catalog that also answers its scope rows, as the service's catalog does."""

    def __init__(self, *, scope_rows: tuple[ScopeWord, ...] = (), **words: Any) -> None:
        super().__init__(**words)
        self._rows: dict[str, list[ScopeWord]] = {}
        for row in scope_rows:
            self._rows.setdefault(" ".join(row.phrase.casefold().split()), []).append(row)

    def scope_words(self, word: str) -> list[ScopeWord]:
        return list(self._rows.get(" ".join(word.casefold().split()), []))

    def kind_words_anywhere(self, word: str) -> list[ScopeWord]:
        return [row for row in self.scope_words(word) if row.names_kind_anywhere]


def _class_word(phrase: str, class_: str) -> ScopeWord:
    return ScopeWord(phrase=phrase, class_=class_, subsystem=None, platform=None, source="test")


CATALOG = WordsCatalog(
    scope_rows=(_class_word("Tape", "tape"), _class_word("Server", "virtualization"),
                ScopeWord(phrase="server", class_="virtualization", subsystem="server", platform=None,
                          source="test")),
    platform_words={"vmware": ["vmware"]})

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "tape", "label": "Tape", "active": True},
           {"class": "database", "label": "Database", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "power", "label": "IBM Power"}],
             "tape": [{"hw_type": "ibmts4500", "label": "TS4500 Tape Library"},
                      {"hw_type": "quantumscalar", "label": "Quantum Scalar Tape Library"}],
             "database": [{"hw_type": "timescaledb", "label": "TimescaleDB"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "vcenter", "label": "vCenter"}],
         "power": [{"subsystem": "server", "label": "Server"}],
         "ibmts4500": [{"subsystem": "device", "label": "Device"}, {"subsystem": "frame", "label": "Frame"}],
         "quantumscalar": [{"subsystem": "device", "label": "Device"}],
         "timescaledb": [{"subsystem": "subsystem", "label": "Subsystem"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
FRAME_PROPERTIES = [{"property_name": "slots", "label": "Slots", "type": None, "unit": None},
                    {"property_name": "totalSlots", "label": "Total Slots", "type": None, "unit": None},
                    {"property_name": "state", "label": "State", "type": None, "unit": None}]


def _architecture(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    fake_ng.add("GET", "architecture/class/tape/hw_type/ibmts4500/subsystem/frame/properties",
                params={"typed": "true"}, response=FRAME_PROPERTIES)
    fake_ng.add("GET", "architecture/class/tape/hw_type/ibmts4500/subsystem/device/properties",
                params={"typed": "true"}, response=[{"property_name": "serialNumber", "label": "Serial Number"}])


def _row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
         parent_id: str | None = None, parent_kind: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            **search_parents(parent, parent_id, kind=parent_kind)}


def _search(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": list(rows)})


def _tape_search(fake_ng) -> None:
    # an object named "Tape", one whose name merely contains it, and NG's bookkeeping row labelled "Tape" (no object)
    _search(fake_ng, "Tape",
            _row("vm-tape", "Tape", "vmware", "vm"),
            _row("ts-1", "Tape", "timescaledb", "subsystem", parent="NetBackup", parent_id="ts-0",
                 parent_kind="hw_type"),
            _row("qs-b1", "Windows Blade VEEAM-TAPE-01", "quantumscalar", "device"))


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None, catalog: Any = CATALOG):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock), store, fake_ng,
                            args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def _paths(fake_ng) -> list[str]:
    return [path for _method, path, _payload in fake_ng.requests]


@pytest.mark.parametrize("sentence", [
    "show all devices under Tape",
    "show all devices belonging to Tape",
    "show all devices undr Tape",
])
def test_a_class_word_is_read_as_the_class_before_any_name(run, fake_ng, store, ctx, sentence):
    _tape_search(fake_ng)
    outcome = run("search_objects", {"query": "Tape"}, sentence=sentence)
    answer = outcome.answer
    assert answer.extras["candidates"] == [] and answer.extras["same_name_groups"] == []
    assert answer.summary["read_as"] == [{"read_as": "class", "word": "Tape", "label": "Tape", "class": "tape"}]
    assert answer.summary["candidates_found"] == 0
    # nothing was looked for as a name, so "no object has this name" is not what was found
    assert answer.empty is None and answer.refs_out.result_ref is None
    # the object that merely wears the word is no candidate and gets no ref
    assert store.list_object_refs(ctx) == []
    [note] = answer.notes
    assert "'Tape' is what NG calls the class tape (Tape)" in note
    assert "devices (class tape)" in note
    assert "1 object(s) also wear the name 'Tape' (vmware vm: 1)" in note and "timescaledb" not in note
    # a plain search stays one read of NG: the catalog's words need no metadata
    assert _paths(fake_ng) == ["architecture/search"]


def test_ngs_own_class_label_is_read_when_the_call_already_read_ngs_metadata(ctx, fake_ng, clock):
    # no catalog word for Tape: NG's metadata says it
    _architecture(fake_ng)
    tctx = tool_ctx(call=ctx, sentence="show all devices under Tape", catalog=StaticCatalog(), clock=clock)
    meta = identity.ng_metadata(tctx, fake_ng)
    [reading] = identity.read_as_vocabulary(tctx, meta, "Tape")
    assert reading.to_json() == {"read_as": "class", "word": "Tape", "label": "Tape", "class": "tape",
                                 "platforms": ["ibmts4500", "quantumscalar"]}
    assert identity.read_as_vocabulary(tctx, meta, "Production") == []


def test_the_order_is_class_then_platform_then_kind(ctx, fake_ng, clock):
    _architecture(fake_ng)
    tctx = tool_ctx(call=ctx, sentence="show all devices under server", catalog=CATALOG, clock=clock)
    meta = identity.ng_metadata(tctx, fake_ng)
    # 'server' is both a class label and an IBM Power kind: both are read, never one chosen for the person
    assert [one.as_ for one in identity.read_as_vocabulary(tctx, meta, "server")] == ["class", "kind"]
    assert identity.READING_ORDER == ("class", "platform", "kind", "property", "name")
    # a kind word is a kind where no class or platform has that word; its platforms are the ones the call named
    [frames] = identity.read_as_vocabulary(tctx, meta, "frames", platforms=["ibmts4500"])
    assert (frames.as_, frames.kind, frames.platforms, frames.label) == ("kind", "frame", ("ibmts4500",), "Frame")
    [platform] = identity.read_as_vocabulary(tctx, meta, "VMware")
    assert (platform.as_, platform.platforms, platform.class_) == ("platform", ("vmware",), "virtualization")
    # counterexample: a platform word alone reads as the platform, never one of its kinds
    assert [one.as_ for one in identity.read_as_vocabulary(tctx, meta, "VMware")] == ["platform"]


def test_a_vocabulary_word_inside_a_longer_name_the_sentence_says_is_part_of_that_name(run, fake_ng):
    # 'vmware' is a platform word of the catalog; the person wrote the whole name 'SIM - vmware'
    _search(fake_ng, "SIM - vmware", _row("vc-1", "SIM - vmware", "vmware", "vcenter"))
    answer = run("search_objects", {"query": "SIM - vmware"}, sentence="Show topology of SIM - vmware.").answer
    [candidate] = answer.extras["candidates"]
    assert (candidate["name"], candidate["status"]) == ("SIM - vmware", "determined")
    assert "read_as" not in answer.summary


def test_without_a_sentence_a_search_is_the_name_search_it_was_asked_for(run, fake_ng):
    # MCP: a caller that asks for a name search gets one; there are no person's words to read
    _tape_search(fake_ng)
    answer = run("search_objects", {"query": "Tape"}).answer
    [candidate] = [one for one in answer.extras["candidates"] if one["name"] == "Tape"]
    assert candidate["status"] == "determined"
    assert "read_as" not in answer.summary


def test_a_word_the_person_did_not_write_is_not_read_for_them(run, fake_ng):
    # the model mended 'tpae' to 'Tape': the person's own words say nothing a class could be read from
    _tape_search(fake_ng)
    answer = run("search_objects", {"query": "Tape"}, sentence="show all devices under tpae").answer
    assert "read_as" not in answer.summary
    assert [one["name"] for one in answer.extras["candidates"]] == ["Tape"]


def test_a_name_no_catalog_word_spells_is_searched_as_a_name(run, fake_ng):
    _search(fake_ng, "Production", _row("c-1", "Production", "vmware", "vm"))
    answer = run("search_objects", {"query": "Production"}, sentence="CPU of Production?").answer
    assert [one["status"] for one in answer.extras["candidates"]] == ["determined"]
    assert "read_as" not in answer.summary


@pytest.mark.parametrize("word", ["slot", "slots"])
def test_a_word_that_is_a_property_of_a_kind_is_said_as_that_property(run, fake_ng, word):
    _architecture(fake_ng)
    outcome = run("list_objects", {"scope": {"platform": "ibmts4500", "kind": word}},
                  sentence="list slots under frames")
    refusal = outcome.refusal
    assert refusal.code == "unknown_scope_value"
    assert refusal.detail["property_of"] == [{"read_as": "property", "word": word, "label": "Slots",
                                              "class": "tape", "platforms": ["ibmts4500"], "kind": "frame",
                                              "property": "slots"}]
    assert "Slots is a property NG records for the Frame (frame) objects of TS4500 Tape Library" in refusal.message
    assert "read_properties" in refusal.detail["next_step"]


def test_a_word_that_is_no_kind_and_no_property_is_refused_as_before(run, fake_ng):
    _architecture(fake_ng)
    refusal = run("list_objects", {"scope": {"platform": "ibmts4500", "kind": "robot"}}).refusal
    assert refusal.code == "unknown_scope_value"
    assert "property_of" not in refusal.detail
    assert refusal.detail["platform_kinds"] == ["device", "frame"]


def test_a_kind_of_another_platform_is_read_as_that_kind_not_as_a_property(run, fake_ng):
    # 'vm' is a kind VMware records: the kind reading comes before any property, and no property is read for it
    _architecture(fake_ng)
    refusal = run("list_objects", {"scope": {"platform": "ibmts4500", "kind": "vm"}}).refusal
    assert refusal.detail["kind_platforms"] == ["vmware"]
    assert "property_of" not in refusal.detail
    assert not any(path.endswith("/properties") for path in _paths(fake_ng))
