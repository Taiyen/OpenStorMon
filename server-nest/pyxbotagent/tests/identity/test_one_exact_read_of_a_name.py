"""When a search reads only part of what NG matched, one exact read of the name (NG's listing by name) decides
whether an unread twin exists: only the objects the search saw means the name is decided, several means it stays a
question."""

from __future__ import annotations

from pyxbotagent.core.errors import Refusal
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.identity import settled_container
from pyxbotagent.testing.ng_rows import search_parents

ROWS = [{"item_id": "cl-dr", "label": "DR", "hw_type": "vmware", "class": "virtualization", "subsystem": "cluster",
         **search_parents("DC-1", "dc-1", kind="datacenter")},
        {"item_id": "vm-1", "label": "DR-app-01", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
         **search_parents()}]


def _tctx(ctx):
    return tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog())


def _search(estate) -> None:
    estate.ng.add("GET", "architecture/search", params={"search": "DR", "limit": 200},
                  response={"metadata": {"start": 0, "end": 199, "max": 976, "page": 0}, "items": ROWS})


def test_an_exact_read_that_answers_only_the_object_read_decides_the_name(run, estate, store, ctx):
    _search(estate)
    estate.ng.add("POST", "architecture/items", body={"subject": {"names": ["DR"]}, "page": 1, "limit": 50},
                  response={"count": 1, "items": [ROWS[0]]})
    outcome = run("search_objects", {"query": "DR"},
                  sentence="Show datastores in cluster DR with less than 10 percent free space.")
    [candidate] = outcome.answer.extras["candidates"]
    assert candidate["status"] == "determined"
    assert settled_container(_tctx(ctx), store, candidate["ref"]).item_id == "cl-dr"


def test_counterpart_an_exact_read_that_answers_several_keeps_the_question(run, estate, store, ctx):
    _search(estate)
    estate.ng.add("POST", "architecture/items", body={"subject": {"names": ["DR"]}, "page": 1, "limit": 50},
                  error={"status": 409, "body": "several items"})
    outcome = run("search_objects", {"query": "DR"}, sentence="Show datastores in cluster DR.")
    [candidate] = outcome.answer.extras["candidates"]
    assert candidate["status"] == "candidate"
    try:
        settled_container(_tctx(ctx), store, candidate["ref"])
    except Refusal as refused:
        # the words found one object; the refusal does not say that several wear the name
        assert refused.code == "ambiguous_subject" and "More than one" not in refused.message
        assert refused.message.startswith("It is not known that DR is the only object of that name")
    else:
        raise AssertionError("a candidate container was read under")
