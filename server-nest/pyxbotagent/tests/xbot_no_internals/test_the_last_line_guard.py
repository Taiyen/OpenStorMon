"""The last gate: a ref anywhere is not shown, a key of NG is said by its label, NG's own names and data pass."""

from __future__ import annotations

import copy
import logging

from pyxbotagent.compose import page_of
from pyxbotagent.compose.plain import UNSAID, plain_message
from pyxbotagent.core.refs import Column, Order

from .conftest import USED, refs_seen, seen_texts, table_of

KEY = "capacity_used_percent"


def _message(**config) -> dict:
    """An answer with one block of each kind that says labels, every said field planted with the given text."""
    said = config.pop("said")
    table = {"columns": [{"key": "name", "label": "Name", "unit": None, "kind": "text", "unit_key": None},
                         {"key": "used", "label": said, "unit": "%", "kind": "number", "unit_key": "percent",
                          "empty_text": said}],
             "rows_inline": [[{"text": "array_total", "item_id": "nimble-0"}, 61.41],
                             [{"text": "p_1", "item_id": "pool-p1"}, 70.5]],
             "data_ref": None, "total_rows": 2, "order": said, "status_palette": None, "collapsed": False,
             "window": {"label": said, "from": 1, "to": 2, "timezone": "UTC"}}
    series = {"series": [{"label": said, "subject": {"ref": "o_1", "label": "DP_Pool_00", "item_id": "vspg-0"},
                          "measure": {"ref": "m_1", "label": "Capacity Used", "key": KEY, "unit": "%",
                                      "unit_key": "percent"},
                          "points_inline": [], "data_ref": None}],
              "window": {"label": "today", "from": 1, "to": 2, "timezone": "UTC"}}
    question = {"question_id": "q_1", "question": "Which pool?",
                "options": [{"id": "a", "label": "DP_Pool_00", "hint": said}], "allow_free_text": False}
    blocks = [{"id": "b_1", "type": "table", "title": config.get("title", "Pools"), "fallback_text": "Two pools.",
               "badges": [], "config": table},
              {"id": "b_2", "type": "timeseries", "title": None, "fallback_text": "", "badges": [], "config": series},
              {"id": "b_3", "type": "question", "title": None, "fallback_text": "", "badges": [], "config": question}]
    return {"claims": [{"id": "c_1", "kind": "count", "text": config.get("text", "Two pools.")}], "blocks": blocks}


def _config(message: dict, kind: str) -> dict:
    return next(block["config"] for block in message["blocks"] if block["type"] == kind)


def test_a_ref_planted_in_any_said_field_is_not_shown_and_is_logged(caplog):
    message = _message(said="Capacity Used of s_1", title="The pools of s_1")

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message)

    table = _config(message, "table")
    assert refs_seen(message) == [], seen_texts(message)
    assert table["order"] is None and "empty_text" not in table["columns"][1]
    assert table["columns"][1]["label"] == "Value" and table["window"]["label"] == UNSAID
    assert message["blocks"][0]["title"] is None
    assert _config(message, "timeseries")["series"][0]["label"] == UNSAID
    assert _config(message, "question")["options"][0]["hint"] is None
    assert len([one for one in caplog.records if "s_1" in one.getMessage()]) >= 6


def test_a_key_the_answer_carries_a_label_for_is_said_by_that_label(caplog):
    message = _message(said=f"{KEY}, the latest", text=f"Two pools have {KEY} above 70.")

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message)

    table = _config(message, "table")
    assert message["claims"][0]["text"] == "Two pools have Capacity Used above 70."
    assert table["order"] == table["window"]["label"] == "Capacity Used, the latest"
    assert table["columns"][1]["label"] == "Capacity Used, the latest"
    assert not [text for text in seen_texts(message) if KEY in text], seen_texts(message)
    assert any(KEY in one.getMessage() for one in caplog.records)


def test_a_header_that_is_its_own_key_says_the_keys_words():
    message = _message(said="Latest")
    message["blocks"][0]["config"]["columns"][1].update(key=KEY, label=KEY)
    message["blocks"][1]["config"]["series"][0]["measure"]["key"] = "used"  # no label of the key elsewhere

    plain_message(message)

    assert _config(message, "table")["columns"][1]["label"] == "Capacity used percent"


def test_counterexample_ngs_names_and_cells_pass_as_they_are(caplog):
    message = _message(said="Latest", title="array_total and p_1 are above 70 %")
    cells = copy.deepcopy(message["blocks"][0]["config"]["rows_inline"])

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message)

    assert message["blocks"][0]["title"] == "array_total and p_1 are above 70 %"
    assert message["blocks"][0]["config"]["rows_inline"] == cells
    assert _config(message, "table")["order"] == "Latest"
    assert _config(message, "timeseries")["series"][0]["measure"]["label"] == "Capacity Used"
    assert not caplog.records


def test_counterexample_an_id_only_an_export_column_holds_is_still_caught(caplog):
    item_id = "0b6a3c1e-5f2d-4a8b-9c7e-1d2f3a4b5c6d"
    message = _message(said="Latest", text=f"DP_Pool_00 is {item_id}.")
    table = _config(message, "table")
    table["columns"].append({"key": "uuid", "label": "Id", "unit": None, "kind": "id", "unit_key": None,
                             "show": "export"})
    for row in table["rows_inline"]:
        row.append(item_id)

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message)

    assert message["claims"][0]["text"] == UNSAID
    assert any("an item id" in one.getMessage() for one in caplog.records)
    assert table["rows_inline"][0][-1] == item_id


def test_a_ref_planted_in_a_sets_order_is_caught_where_the_answer_is_built(bench, store, ctx, caplog):
    bench.capabilities()
    listed = bench.list_pools()
    bench.configuration()
    narrowed = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                              "conditions": [{"key": USED, "op": "in", "value": [75.45, 74.24]}]})
    held = store.get_selection(ctx, narrowed.refs_out.selection_ref)
    planted = Order(label=f"as in {listed.refs_out.selection_ref}: in the order NG listed them")
    store.put_selection(ctx, held.model_copy(update={"order": planted}))

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        message = bench.compose({"kind": "count", "result_refs": [narrowed.refs_out.result_ref]})

    assert table_of(message)["config"]["order"] is None
    assert refs_seen(message) == [], seen_texts(message)
    assert any(listed.refs_out.selection_ref in one.getMessage() for one in caplog.records)


def test_a_later_page_never_heads_a_column_by_its_key(bench, store, ctx):
    bench.capabilities()
    listed = bench.list_pools()
    result = store.get_result(ctx, listed.refs_out.result_ref)
    keyed = result.model_copy(update={"columns": list(result.columns) + [Column(key=KEY, label=KEY, kind="number")]})

    page = page_of(keyed, store.read_result_data(ctx, result.ref), access_checked_at=0)

    assert [one["label"] for one in page["columns"] if one["key"] == KEY] == ["Capacity used percent"]


def test_counterexample_a_value_ng_gave_is_said_as_ng_gave_it(caplog):
    value = f"pool of {KEY}"
    sentence = f"DP_Pool_00 Capacity Used: {value}."
    card = {"subject": {"ref": "o_1", "label": "DP_Pool_00", "item_id": "vspg-0"},
            "measure": {"ref": "p_1", "label": "Capacity Used", "key": KEY, "unit": None, "unit_key": None},
            "window": None, "value": {"number": None, "unit": None, "text": value}, "at": None, "delta": None,
            "status": None, "status_palette": None}
    message = {"claims": [{"id": "c_1", "kind": "property", "text": sentence}],
               "blocks": [{"id": "b_1", "type": "value", "title": None, "fallback_text": sentence, "badges": [],
                           "config": card}]}

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message)

    assert message["claims"][0]["text"] == message["blocks"][0]["fallback_text"] == sentence
    assert message["blocks"][0]["config"]["value"]["text"] == value
    assert not caplog.records


def test_keys_the_conversation_holds_are_said_by_their_labels_but_a_plain_word_never_is(caplog):
    message = _message(said="Latest", text="Two pools have cpu_util above 70 % and cpu above 50 %.")

    with caplog.at_level(logging.ERROR, logger="pyxbotagent.compose"):
        plain_message(message, keys={"cpu_util": "CPU %", "cpu": "CPU %"})

    assert message["claims"][0]["text"] == "Two pools have CPU % above 70 % and cpu above 50 %."
    leaks = [one.getMessage() for one in caplog.records]
    assert len(leaks) == 1 and "(cpu_util)" in leaks[0], leaks
