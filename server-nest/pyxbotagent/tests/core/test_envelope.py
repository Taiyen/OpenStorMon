"""The envelope's laws: one page never passes 24 000 bytes, a page says what it shows, a row too large for any
page is described, refusals live under the same bound, an empty answer carries its meaning."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.bounds import MAX_ANSWER_BYTES, MAX_MESSAGE_CHARS, holds_stored_marker, json_bytes
from pyxbotagent.core.envelope import COUNT_ONLY_SAYS, RefsOut, ToolAnswer, ToolError, empty_meaning, finish, paged
from pyxbotagent.core.errors import Refusal, bounded_refusal

ANSWER = "tool-envelope#/$defs/ToolAnswer"
RESULT = "tool-envelope#/$defs/ToolResult"


def _answer(tool: str = "list_objects") -> ToolAnswer:
    return ToolAnswer(tool=tool, refs_out=RefsOut(selection_ref="s_1", result_ref="r_1"))


def _rows(count: int, width: int = 400) -> list[dict]:
    return [{"item_id": f"id-{i}", "name": f"vm-{i:04d}", "note": "x" * width} for i in range(count)]


def test_a_page_holds_as_many_rows_as_fit_and_says_so():
    answer = paged(_answer(), _rows(300), page_size=100)
    page = answer.page
    assert answer.bytes <= MAX_ANSWER_BYTES
    assert answer.bytes == json_bytes(answer.to_json())
    assert 0 < page.rows_in_page < 100
    assert page.rows_in_selection == 300
    assert page.next_offset == page.rows_in_page
    assert not page.whole_selection_in_this_answer
    assert "one page, not the whole selection" in page.shows
    assert f"to stay under {MAX_ANSWER_BYTES} bytes" in page.shows
    schemas.validate(answer.to_json(), ANSWER)


def test_the_next_page_starts_where_the_last_ended():
    first = paged(_answer(), _rows(300), page_size=20)
    second = paged(_answer(), _rows(300), offset=first.page.next_offset, page_size=20)
    assert second.page.from_row == first.page.to_row + 1
    assert second.rows[0]["item_id"] == f"id-{first.page.to_row}"


def test_a_small_selection_is_whole():
    answer = paged(_answer(), _rows(3, width=10))
    assert answer.page.whole_selection_in_this_answer
    assert answer.page.shows == "rows 1-3 of 3: the whole selection"
    assert answer.page.next_offset is None


def test_a_row_too_large_for_any_page_is_described():
    rows = [{"item_id": "big", "name": "huge", "points": list(range(20_000))}, {"item_id": "small", "name": "s"}]
    answer = paged(_answer(), rows)
    assert answer.bytes <= MAX_ANSWER_BYTES
    assert answer.page.described_rows == 1
    assert answer.rows[0]["item_id"] == "big"
    assert holds_stored_marker(answer.rows[0])
    assert "described, too large for any answer" in answer.page.shows
    schemas.validate(answer.to_json(), ANSWER)


def test_a_list_inside_a_row_is_shown_in_part():
    rows = [{"item_id": "one", "points": [[1_790_000_000_000 + i, i * 1.5] for i in range(5_000)]}]
    answer = paged(_answer("read_result"), rows, inner="points")
    row = answer.rows[0]
    assert answer.bytes <= MAX_ANSWER_BYTES
    assert 0 < len(row["points"]) < 5_000
    assert row["points_next_offset"] == len(row["points"])
    rest = paged(_answer("read_result"), rows, inner="points", inner_offset=row["points_next_offset"])
    assert rest.rows[0]["points_from"] == row["points_to"] + 1


def test_an_offset_past_the_end_is_refused():
    with pytest.raises(Refusal) as refused:
        paged(_answer(), _rows(5), offset=5)
    assert refused.value.code == "malformed_request"


def test_a_count_only_page_says_no_rows_were_read():
    answer = paged(_answer(), [], count_only=True)
    assert answer.page.shows == COUNT_ONLY_SAYS
    assert answer.page.count_only is True
    assert answer.page.rows_in_page == 0


def test_oversized_extras_are_described_to_fit():
    answer = finish(ToolAnswer(tool="search_objects", extras={"candidates": ["c" * 50 for _ in range(1_000)],
                                                              "count": 1_000}))
    assert answer.bytes <= MAX_ANSWER_BYTES
    assert answer.extras["count"] == 1_000
    assert holds_stored_marker(answer.extras)


def test_a_refusal_is_bounded_like_an_answer():
    body = bounded_refusal("unknown_item", "m" * 10_000, {"asked_ids": [f"id-{i:06d}" for i in range(20_000)]},
                           tool="read_metrics")
    assert len(body.message) <= MAX_MESSAGE_CHARS
    assert "more characters cut" in body.message
    assert "shortened to fit one answer" in body.message
    sent = ToolError(tool="read_metrics", error=body).to_json()
    assert json_bytes(sent) <= MAX_ANSWER_BYTES
    assert body.detail["asked_ids"]["items"] == 20_000
    schemas.validate(sent, RESULT)


def test_a_small_refusal_keeps_its_detail():
    body = Refusal("wrong_ref_kind", "s_1 is a selection ref, not an object ref.", detail={"ref": "s_1"}).body()
    assert body.detail == {"ref": "s_1"}
    assert body.contract == "agent.tools/1"


def test_an_unknown_refusal_code_is_a_programming_error():
    with pytest.raises(ValueError):
        Refusal("nothing_there", "no")


def test_empty_meaning_says_what_it_does_not_mean():
    meaning = empty_meaning("read_metrics")
    assert meaning.does_not_mean == ["zero"]
    assert meaning.source == "tool" and meaning.reason is None
    kinds = empty_meaning("relations/available_kinds", kind="sanport", available_kinds=["volume", "host"])
    assert "sanport" in kinds.statement and "volume, host" in kinds.statement
    assert empty_meaning("tags/unknown_variant").statement == empty_meaning("tags").statement
