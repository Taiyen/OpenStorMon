"""When NG counts more objects than a read kept, the table title says both numbers; a set read whole says its count
alone."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog


def _search(estate, params: dict[str, Any], rows: list[dict[str, Any]], total: int) -> None:
    estate.ng.add("GET", "architecture/search", params=params,
                  response={"metadata": {"start": 0, "end": len(rows) - 1, "max": 0, "page": 0, "total": total,
                                         "limit": params["limit"]}, "items": rows})


def _hosts(estate, count: int) -> list[dict[str, Any]]:
    return [dict(estate.found(f"id-{n}", f"db{n:02d}", "vmware", "vm"), matched_ips=[f"10.22.111.{n}"])
            for n in range(count)]


def _count_table(store, ctx, clock, fake_ng, result_ref: str) -> tuple[dict[str, Any], dict[str, Any]]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result_ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [result_ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    block = next(one for one in message["blocks"] if one["type"] == "table")
    return claim, block


def test_a_count_larger_than_the_rows_kept_says_how_many_are_listed(run, estate, store, ctx, clock, fake_ng):
    _search(estate, {"ip_op": "prefix", "limit": 200, "ip": "10.22"}, _hosts(estate, 30), total=34)
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    claim, block = _count_table(store, ctx, clock, fake_ng, answer.refs_out.result_ref)
    assert claim["count"] == 34
    assert block["title"] == "34 objects with a matching address, 30 listed"
    assert block["config"]["data_ref"]["total"] == 30 == block["config"]["total_rows"]


def test_counterexample_a_set_read_whole_says_its_count_alone(run, estate, store, ctx, clock, fake_ng):
    _search(estate, {"ip_op": "prefix", "limit": 200, "ip": "10.22"}, _hosts(estate, 6), total=6)
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    claim, block = _count_table(store, ctx, clock, fake_ng, answer.refs_out.result_ref)
    assert claim["count"] == 6 and "listed" not in block["title"]
