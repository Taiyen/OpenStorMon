"""Related name-search variants share a sentence only inside the same read scope, source, filters and time."""

from __future__ import annotations

import pytest

from pyxbotagent.core.envelope import empty_meaning
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.refs import Subject


def _search(world, op="eq", *, query="archive-node", subject=None, window=None, source=None, filters=None):
    words = {"eq": "is", "prefix": "starts with", "contains": "contains", "suffix": "ends with"}
    return world.result("search_objects", {"rows": []},
                        args={"query": query, "name_op": op, **(filters or {})}, subject=subject, window=window,
                        summary={"name_filter": {"asked": op, "applied": op, "confirmed": True}, "source": source},
                        empty=empty_meaning("search_objects") if op == "eq" else EmptyMeaning(
                            statement=f"No object visible to you has a name that {words[op]} '{query}'.",
                            does_not_mean=["the object does not exist"]))


def _absence(result):
    return {"kind": "absence", "result_refs": [result.ref]}


def _text(message):
    return "\n\n".join(block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text")


def test_same_search_preserves_each_tried_variant_in_one_sentence(world):
    results = [_search(world, op) for op in ("eq", "prefix", "contains")]
    message = world.compose(*[_absence(result) for result in results])
    assert len(message["claims"]) == 3 and all(claim["verification"]["passed"] for claim in message["claims"])
    assert [claim["source"]["result_refs"] for claim in message["claims"]] == [[result.ref] for result in results]
    text = _text(message)
    assert text == ('No object with a name that is, starts with or contains "archive-node" was found '
                    'in this installation.')
    assert "does not exist" not in text


@pytest.mark.parametrize("difference", ["object", "scope", "filter", "source", "time", "query"])
def test_different_read_contexts_keep_both_unsuccessful_searches(world, difference):
    first, second = {}, {}
    if difference == "object":
        a, b = world.obj("first-node", "a"), world.obj("second-node", "b")
        first["subject"], second["subject"] = Subject(object_refs=[a.ref]), Subject(object_refs=[b.ref])
    elif difference == "scope":
        first["subject"] = Subject(scope={"platform": "vmware", "kind": "vm"})
        second["subject"] = Subject(scope={"platform": "nutanix", "kind": "vm"})
    elif difference == "filter":
        first["filters"], second["filters"] = {"platforms": ["vmware"]}, {"platforms": ["nutanix"]}
    elif difference == "source":
        first["source"], second["source"] = "current inventory", "archived inventory"
    elif difference == "time":
        first["window"] = world.window({"kind": "calendar", "calendar": "yesterday"})
        second["window"] = world.window({"kind": "calendar", "calendar": "today"})
    else:
        first["query"], second["query"] = "archive-node", "archive_node"
    a, b = _search(world, "eq", **first), _search(world, "contains", **second)
    message = world.compose(_absence(a), _absence(b))
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    text = _text(message)
    assert all(claim["text"] in text for claim in message["claims"])
    assert "\n\n" in text


def test_equal_display_labels_do_not_hide_different_actual_windows(world):
    first_window = world.window({"kind": "rolling", "rolling": "lastHour"})
    second_window = first_window.model_copy(update={"from_": first_window.from_ + 5000, "to": first_window.to + 5000})
    a = _search(world, "eq", window=first_window)
    b = _search(world, "contains", window=second_window)
    message = world.compose(_absence(a), _absence(b))
    assert "\n\n" in _text(message)
    assert message["claims"][0]["window"] != message["claims"][1]["window"]


def test_a_positive_result_stays_visible_beside_a_failed_variant(world):
    obj = world.obj("archive-node-2", "node-2")
    nothing = _search(world)
    found = world.result("search_objects", {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref,
                                                      "name": obj.name}]}, rows=1,
                         subject=Subject(object_refs=[obj.ref]), args={"query": "archive-node", "name_op": "contains"})
    message = world.compose(_absence(nothing), {"kind": "existence", "result_refs": [found.ref],
                             "entity_kind": "object", "subject": {"object_refs": [obj.ref]}, "row": {"position": 0}})
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    assert [claim["kind"] for claim in message["claims"]] == ["absence", "existence"]
    assert all(claim["text"] in "\n".join(block["fallback_text"] for block in message["blocks"])
               for claim in message["claims"])


def test_identical_name_searches_repeat_no_words(world):
    results = [_search(world) for _ in range(2)]
    message = world.compose(*[_absence(result) for result in results])
    assert len(message["claims"]) == 2
    assert _text(message) == message["claims"][0]["text"]


def test_equal_visible_sentences_from_different_sources_are_not_deduplicated(world):
    results = [_search(world, source=source) for source in ("current inventory", "archived inventory")]
    message = world.compose(*[_absence(result) for result in results])
    assert _text(message) == "\n\n".join(claim["text"] for claim in message["claims"])


def test_matching_uses_the_reported_operation_even_when_another_was_requested(world):
    first, retried = _search(world), _search(world, "contains")
    retried.recipe.args["name_op"] = "prefix"
    retried.summary["name_filter"] = {"asked": "prefix", "applied": "contains", "confirmed": False}
    world.store.put_result(world.ctx, retried, world.store.read_result_data(world.ctx, retried.ref))
    message = world.compose(_absence(first), _absence(retried))
    text = _text(message)
    assert "is or contains" in text and "starts with" not in text


def test_extra_source_qualification_is_never_discarded_to_merge_a_search(world):
    first, retried = _search(world), _search(world, "contains")
    retried.empty.statement = "Only the selected partition was read; no object matched there."
    world.store.put_result(world.ctx, retried, world.store.read_result_data(world.ctx, retried.ref))
    message = world.compose(_absence(first), _absence(retried))
    assert all(claim["text"] in _text(message) for claim in message["claims"])
    assert "Only the selected partition was read" in _text(message)
