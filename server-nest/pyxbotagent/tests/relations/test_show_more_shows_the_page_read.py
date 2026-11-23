""""show more" after a map re-shows the rows last read, not the first page again."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)
from pyxbotagent.tools import sets  # noqa: F401  (registers the set tools)

PATHS = 25


def _map(run, estate):
    ids = [f"x-{n:02d}" for n in range(1, PATHS + 1)]
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True},
                  response=[{"Volume": f"vol-{n:02d}", "Volume ID": one} for n, one in enumerate(ids, start=1)])
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                  error={"status": 404, "body": "no items found"})
    return run("topology", {"type": "vmware-vm-topology"}).answer


def _message(ctx, store, fake_ng, clock, ref: str, answered: list[tuple[str, dict[str, Any]]]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=2, catalog=StaticCatalog(),
                     fresh_results={ref}, answered=answered)
    message = build_message(compose_answer([{"kind": "count", "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=2, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_the_page_read_is_the_page_shown(run, estate, store, ctx, fake_ng, clock):
    ref = _map(run, estate).refs_out.result_ref
    page = run("read_result", {"result_ref": ref, "paging": {"offset": 20, "page_size": 20}}).answer
    assert page.summary["page_read"] == {"result_ref": ref, "offset": 20, "size": 20}
    message = _message(ctx, store, fake_ng, clock, ref, [("read_result", page.summary)])
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    config = block["config"]
    assert config["offset"] == 20 and "vol-21" in str(config["rows_inline"][0][0])
    assert len(config["rows_inline"]) == PATHS - 20 and block["title"].endswith("rows 21-25 of 25")


def test_counterpart_without_a_page_read_the_table_starts_at_its_first_row(run, estate, store, ctx, fake_ng, clock):
    ref = _map(run, estate).refs_out.result_ref
    message = _message(ctx, store, fake_ng, clock, ref, [])
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    assert "offset" not in block["config"] and "vol-01" in str(block["config"]["rows_inline"][0][0])
