""""show more" never re-shows a row the person already has in front of them."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import Column
from pyxbotagent.core.threads import MessageRecord, working_state
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

ROWS = 25
COLUMNS = [Column(key="name", label="Volume", kind="text"), Column(key="size", label="Size", unit="GiB", kind="number")]


def _listing(world):
    rows = [{"item_id": f"vol-{n:02d}", "name": f"vol-{n:02d}", "size": float(n)} for n in range(1, ROWS + 1)]
    return world.result("list_objects", {"rows": rows}, args={"scope": {"platform": "3par", "kind": "volume"}},
                        columns=COLUMNS, summary={"count": ROWS}, rows=ROWS)


def _show_more(world, result, page: dict[str, Any] | None) -> dict[str, Any]:
    answered = [("read_result", {"page_read": {"result_ref": result.ref, **page}})] if page is not None else []
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=2,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), answered=answered)
    message = build_message(compose_answer([{"kind": "count", "result_refs": [result.ref]}], env),
                            thread_id=world.ctx.thread_id, turn_seq=2, created_at=world.clock(), trace=[], usage=None,
                            turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_show_more_over_a_list_the_window_read_whole_says_so_and_draws_nothing_again(world):
    result = _listing(world)
    message = _show_more(world, result, {"offset": 20, "size": 20, "shown": ROWS})
    assert [block["type"] for block in message["blocks"]] == ["text"]
    assert message["blocks"][0]["config"]["markdown"] == f"All {ROWS} rows are already shown above."
    [claim] = message["claims"]
    assert (claim["kind"], claim["count"], claim["counted"]) == ("count", ROWS, "rows")
    assert claim["verification"]["passed"] and not schemas.errors(claim, "claim#/$defs/Claim")


def test_a_page_asked_past_the_end_is_answered_the_same_way(world):
    result = _listing(world)
    message = _show_more(world, result, {"offset": ROWS, "size": 20})
    assert [block["type"] for block in message["blocks"]] == ["text"]
    assert "already shown above" in message["blocks"][0]["config"]["markdown"]


def test_counterexample_a_list_not_shown_whole_goes_on_from_the_first_row_not_shown(world):
    result = _listing(world)
    # person has seen through row 22 already, so the table resumes at row 23
    message = _show_more(world, result, {"offset": 20, "size": 20, "shown": 22})
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    assert block["config"]["offset"] == 22 and block["config"]["rows_inline"][0][0]["text"] == "vol-23"
    assert block["title"].endswith("rows 23-25 of 25")


def test_counterexample_without_the_count_the_page_read_is_the_page_drawn(world):
    result = _listing(world)
    message = _show_more(world, result, {"offset": 20, "size": 20})
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    assert block["config"]["offset"] == 20 and block["config"]["rows_inline"][0][0]["text"] == "vol-21"
    first = _show_more(world, result, None)
    [block] = [one for one in first["blocks"] if one["type"] == "table"]
    assert "offset" not in block["config"] and block["config"]["rows_inline"][0][0]["text"] == "vol-01"


def _record(seq: int, blocks: list[dict[str, Any]]) -> list[MessageRecord]:
    thread = "7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f"
    return [MessageRecord(message_id=new_uuid(), thread_id=thread, seq=seq, role="user", text="show more",
                          created_at=SAMPLE_NOW_MS),
            MessageRecord(message_id=new_uuid(), thread_id=thread, seq=seq, role="assistant",
                          created_at=SAMPLE_NOW_MS, message={"claims": [], "blocks": blocks, "trace": []})]


def _table(ref: str, rows: int, total: int, offset: int | None = None) -> dict[str, Any]:
    config: dict[str, Any] = {"rows_inline": [[f"row {n}"] for n in range(rows)],
                              "data_ref": {"ref": ref, "kind": "rows", "total": total}}
    if offset is not None:
        config["offset"] = offset
    return {"type": "table", "title": "Volumes", "claim_ids": [], "config": config}


def test_a_later_page_counts_the_rows_shown_before_it():
    state = working_state(_record(1, [_table("r_1", 20, 80, offset=20)]), turn_seq=2)
    [shown] = state.shown
    assert (shown.shown, shown.total, shown.more) == (40, 80, True)


def test_rows_the_window_read_on_its_own_are_shown_and_a_list_read_to_its_end_has_nothing_more():
    records = _record(1, [_table("r_1", 20, 80), _table("r_2", 20, 60)])
    state = working_state(records, turn_seq=2, loaded={"r_1": 80, "r_2": 45})
    shown = {one.result_ref: one for one in state.shown}
    assert (shown["r_1"].shown, shown["r_1"].more) == (80, False)
    assert (shown["r_2"].shown, shown["r_2"].more) == (45, True)
    assert [one.result_ref for one in state.more_to_show()] == ["r_2"]


def test_counterexample_a_window_read_shorter_than_the_answer_and_past_the_end_changes_nothing_wrong():
    records = _record(1, [_table("r_1", 20, 80)])
    assert working_state(records, turn_seq=2, loaded={"r_1": 5}).shown[0].shown == 20
    assert working_state(records, turn_seq=2, loaded={"r_1": 500}).shown[0].shown == 80
    assert working_state(records, turn_seq=2).shown[0].shown == 20
