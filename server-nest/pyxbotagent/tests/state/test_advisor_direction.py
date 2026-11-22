"""The advisor keeps only the advice in the asked direction (undersized: more resources, oversized: fewer), reads
NG's whole list for it and says how many of how many passed; a partial read says "X of Y"."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import DEFAULT_PAGE_SIZE
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import state

SCOPE = {"scope": {"platform": "vmware", "kind": "vm"}}
BODY = {"hw_type": "vmware", "kind": "vm", "window": "week"}
GIB = 1_073_741_824


def cpu(current: int, advice: Any, diff: Any, status: str | None) -> dict[str, Any]:
    return {"current": current, "advice": advice, "diff": diff, "status": status, "reason": None}


def memory(current_gib: int, advice_gib: int | None) -> dict[str, Any]:
    if advice_gib is None:
        return {"current": current_gib * GIB, "advice": "ok", "diff": 0, "status": None, "reason": None}
    return {"current": current_gib * GIB, "advice": advice_gib * GIB, "diff": (advice_gib - current_gib) * GIB,
            "status": "critical" if advice_gib > current_gib else "noted", "reason": None}


GROW_CPU = cpu(4, 5, 1, "critical")
SHRINK_CPU = cpu(8, 4, -4, "noted")
KEEP_CPU = cpu(4, "ok", 0, None)


def item(number: int, cpu_advice: dict[str, Any], memory_advice: dict[str, Any] | None) -> dict[str, Any]:
    return {"item_id": f"i-{number}", "label": f"vm-{number:02d}", "parent": "cluster-a", "score": 100 - number,
            "cpu": cpu_advice, "memory": memory_advice}


def mixed_estate() -> list[dict[str, Any]]:
    """30 VMs: 6 need more CPU, 3 more memory, 1 more CPU but less memory, 15 less CPU, 5 nothing."""
    items = [item(n, GROW_CPU, memory(8, None)) for n in range(1, 7)]
    items += [item(n, KEEP_CPU, memory(8, 16)) for n in range(7, 10)]
    items += [item(10, GROW_CPU, memory(64, 16))]
    items += [item(n, SHRINK_CPU, memory(8, None)) for n in range(11, 26)]
    items += [item(n, KEEP_CPU, None) for n in range(26, 31)]
    return items


UNDERSIZED = [f"vm-{n:02d}" for n in range(1, 11)]
OVERSIZED = [f"vm-{n:02d}" for n in range(10, 26)]


def advise(run, estate, fake_ng, items, **args):
    estate.architecture()
    fake_ng.add("POST", "advisor", body=BODY,
                response={"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None, "items": items})
    outcome = run("advisor", {"subject": SCOPE, **args}, sentence="Which VMware VMs are undersized?")
    assert outcome.ok, outcome.refusal
    return outcome.answer


def names(rows):
    return [row["name"] for row in rows]


def test_undersized_keeps_every_object_advised_more_and_counts_them_all(run, estate, fake_ng, stored):
    answer = advise(run, estate, fake_ng, mixed_estate(), direction="undersized")
    _result, data = stored(answer.refs_out.result_ref)
    assert names(data["rows"]) == UNDERSIZED
    assert names(answer.rows) == UNDERSIZED
    assert answer.page.rows_in_selection == 10 and answer.page.whole_selection_in_this_answer
    assert answer.narrowed.asked == 30 and answer.narrowed.outside == 20
    assert "undersized" in answer.narrowed.by
    assert answer.summary["judged"] == {"set_size": 30, "passed": 10, "not_passed": 20}
    assert answer.summary["filters_applied"][0]["value"] == "undersized"
    assert answer.extras["advised"] == 10 and answer.extras["read"] == 30
    # a VM advised more CPU and less memory is undersized on CPU, and each resource says which way it goes
    both = next(row for row in data["rows"] if row["name"] == "vm-10")
    assert both["cpu"]["direction"] == "undersized" and both["memory"]["direction"] == "oversized"


def test_oversized_keeps_the_objects_advised_fewer_resources(run, estate, fake_ng):
    answer = advise(run, estate, fake_ng, mixed_estate(), direction="oversized")
    assert answer.page.rows_in_selection == len(OVERSIZED)
    assert names(answer.rows) == OVERSIZED
    assert all("oversized" in (row["cpu"]["direction"], (row["memory"] or {}).get("direction"))
               for row in answer.rows)


def test_a_resource_judges_the_direction_on_that_resource_only(run, estate, fake_ng):
    more_memory = advise(run, estate, fake_ng, mixed_estate(), direction="undersized", resource="memory")
    assert names(more_memory.rows) == ["vm-07", "vm-08", "vm-09"]
    assert "memory" in more_memory.narrowed.by and "CPU" not in more_memory.narrowed.by


def test_a_resource_alone_keeps_any_advised_change_of_it(run, estate, fake_ng):
    answer = advise(run, estate, fake_ng, mixed_estate(), resource="memory")
    assert names(answer.rows) == ["vm-07", "vm-08", "vm-09", "vm-10"]


def test_without_a_direction_every_object_is_kept_and_says_its_direction(run, estate, fake_ng):
    answer = advise(run, estate, fake_ng, mixed_estate())
    assert answer.page.rows_in_selection == 30 and answer.narrowed is None
    assert "filters_applied" not in answer.summary
    assert answer.summary["by_cpu_direction"] == {"undersized": 7, "oversized": 15, "(none)": 8}
    assert answer.rows[0]["cpu"]["direction"] == "undersized"


def test_the_filter_is_applied_before_the_page_so_no_page_mixes_directions(run, estate, fake_ng):
    items = [item(n, SHRINK_CPU, None) for n in range(1, 41)] + [item(n, GROW_CPU, None) for n in range(41, 66)]
    answer = advise(run, estate, fake_ng, items, direction="undersized")
    assert answer.page.rows_in_selection == 25
    assert len(answer.rows) == DEFAULT_PAGE_SIZE and answer.page.next_offset == DEFAULT_PAGE_SIZE
    assert all(row["cpu"]["direction"] == "undersized" for row in answer.rows)


def test_an_object_ng_lists_twice_is_one_row(run, estate, fake_ng):
    items = mixed_estate()
    answer = advise(run, estate, fake_ng, items + [items[0], dict(items[1])], direction="undersized")
    assert names(answer.rows) == UNDERSIZED


def test_the_direction_is_read_from_current_and_advice_when_ng_gives_no_diff(run, estate, fake_ng):
    answer = advise(run, estate, fake_ng, [item(1, cpu(4, 6, None, "critical"), None),
                                           item(2, cpu(8, 2, None, "noted"), None)], direction="oversized")
    assert names(answer.rows) == ["vm-02"]


def test_more_passing_objects_than_one_answer_keeps_says_read_x_of_y(run, estate, fake_ng, monkeypatch):
    monkeypatch.setattr(state, "MAX_ADVISED_ROWS", 4)
    answer = advise(run, estate, fake_ng, mixed_estate(), direction="undersized")
    assert names(answer.rows) == UNDERSIZED[:4]
    assert any("read 4 of 10" in note for note in answer.notes)
    assert "read 4 of 10" in (answer.page.note or "")
    assert "not all there is" in answer.page.shows


def test_nothing_in_the_direction_is_an_empty_answer_that_names_the_filter(run, estate, fake_ng):
    answer = advise(run, estate, fake_ng, [item(n, SHRINK_CPU, None) for n in range(1, 4)], direction="undersized")
    assert answer.rows == [] and answer.empty is not None
    assert "none of the 3" in answer.empty.statement.lower() and "right-sized" in answer.empty.does_not_mean
    assert answer.narrowed.asked == 3 and answer.narrowed.outside == 3


def test_an_unknown_direction_is_refused_by_the_signature(run, estate, fake_ng):
    estate.architecture()
    outcome = run("advisor", {"subject": SCOPE, "direction": "bigger"})
    assert outcome.refusal_code == "malformed_request"
    assert not [one for one in fake_ng.requests if one[1] == "advisor"]


def test_the_signature_tells_the_model_what_each_direction_means():
    signature = schemas.tool_signatures()["advisor"]
    direction = signature["properties"]["input"]["properties"]["direction"]
    assert direction["enum"] == ["undersized", "oversized"]
    assert "add" in direction["description"] and "remove" in direction["description"]
    assert signature["properties"]["input"]["properties"]["resource"]["enum"] == ["cpu", "memory"]
    assert "none_passed" in signature["x-claims"]


@pytest.fixture
def compose(ctx, store, clock):
    def message_of(*drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']}: {claim['text']}")  # shown when a test fails
        return message

    return message_of


def test_a_count_over_the_undersized_says_how_many_of_how_many(run, estate, fake_ng, compose):
    answer = advise(run, estate, fake_ng, mixed_estate(), direction="undersized")
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim["text"]
    assert claim["count"] == 10
    assert claim["text"] == '10 of the 30 objects with advice match "undersized, advised more CPU or memory".'
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert len(table["config"]["rows_inline"]) == 10
    assert {"CPU sizing", "Memory sizing"} <= {column["label"] for column in table["config"]["columns"]}


def test_a_count_over_nothing_undersized_is_said_as_none_passed(run, estate, fake_ng, compose):
    answer = advise(run, estate, fake_ng, [item(n, SHRINK_CPU, None) for n in range(1, 4)], direction="undersized")
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim["text"]
    assert "None of the 3" in claim["text"] and "undersized" in claim["text"]
