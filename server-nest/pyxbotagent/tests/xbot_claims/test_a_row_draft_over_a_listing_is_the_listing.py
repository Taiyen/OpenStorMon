"""A draft about one row that points at no row of a listing of several is answered by that listing."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Subject
from pyxbotagent.tools import identity, measure, relations
from pyxbotagent.testing.ng_rows import search_parents

SENTENCE = "Who is tagged LukasMorphs?"
TAGS = [{"tag_id": "t-1", "label": "LukasMorphs", "category": None},
        {"tag_id": "t-2", "label": "Test1CG", "category": None}]


def _tagged(world, fake_ng, made, count: int) -> None:
    world.registry.tool("search_objects")(identity.search_objects)
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "architecture/search", params={"search": "LukasMorphs", "limit": made.SEARCH_READ},
                response=made.search_answer())
    hosts = [made.host(f"h-{number}", f"host-{number}", f"cluster{number % 2}") for number in range(count)]
    fake_ng.add("GET", "tags", response=TAGS)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[0], "items": hosts})


def _steps(*drafts):
    reads = [tool_calls(("search_objects", {"query": "LukasMorphs"})),
             tool_calls(("tags", {"op": "items", "tag": "LukasMorphs"}))]
    compose = {"claims": list(drafts), "asked": [{"form": "which", "about": ["s_1"]}]}
    return reads + [tool_calls(("compose_answer", compose)), tool_calls(("compose_answer", compose))]


def test_an_existence_over_the_whole_tag_listing_is_its_count_and_table(turn, world, fake_ng, made):
    _tagged(world, fake_ng, made, 4)
    message, _ = turn(SENTENCE, _steps({"kind": "existence", "result_refs": ["r_2"], "entity_kind": "object"}))
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim["text"]
    assert claim["count"] == 4 and claim["source"]["result_refs"] == ["r_2"]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [row[0]["text"] if isinstance(row[0], dict) else row[0] for row in table["config"]["rows_inline"]] == \
        [f"host-{number}" for number in range(4)]


def test_the_calls_of_the_tag_turn_end_in_the_listing(turn, world, fake_ng, made):
    # the properties of the tagged hosts read, and an existence over that read before one over the listing
    _tagged(world, fake_ng, made, 4)
    world.registry.tool("read_properties")(measure.read_properties)
    hosts = [made.host(f"h-{number}", f"host-{number}", f"cluster{number % 2}") for number in range(4)]
    fake_ng.add("GET", "exporter/v1/props/morpheus/host", response=[{"property_name": "status", "label": "Status"}])
    fake_ng.add("POST", "exporter/configuration", body={"properties": ["status"], "typed": True,
                                                        "uuids": [one["item_id"] for one in hosts]},
                response=[{**one, "configuration": {"status": {"value": "running", "type": "string"}}}
                          for one in hosts])
    asked = [{"form": "which", "about": ["s_1"]}]

    def existence(ref: str):
        return tool_calls(("compose_answer", {"claims": [{"kind": "existence", "result_refs": [ref],
                                                          "entity_kind": "object"}], "asked": asked}))

    message, adapter = turn(SENTENCE, [tool_calls(("search_objects", {"query": "LukasMorphs"})),
                                       tool_calls(("tags", {"op": "items", "tag": "LukasMorphs"})),
                                       tool_calls(("read_properties", {"subject": {"selection_ref": "s_1"}})),
                                       existence("r_3"), existence("r_2")])
    assert not schemas.errors(message, "message")
    assert len(adapter.requests) == 5
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 4, claim["text"]
    assert "did not find in it the part" not in claim["text"]


def test_a_relation_over_the_whole_tag_listing_is_its_count_too(turn, world, fake_ng, made):
    _tagged(world, fake_ng, made, 3)
    message, _ = turn(SENTENCE, _steps({"kind": "relation", "result_refs": ["r_2"]}))
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 3


def test_a_draft_pointing_at_a_row_says_that_row(turn, world, fake_ng, made):
    _tagged(world, fake_ng, made, 4)
    message, _ = turn(SENTENCE, _steps({"kind": "existence", "result_refs": ["r_2"], "row": {"position": 2}}))
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"] and claim["name"] == "host-2"


@pytest.mark.parametrize("kind", ["existence", "relation"])
def test_a_listing_of_one_row_is_that_row(turn, world, fake_ng, made, kind):
    _tagged(world, fake_ng, made, 1)
    message, _ = turn(SENTENCE, _steps({"kind": kind, "result_refs": ["r_2"]}))
    [claim] = message["claims"]
    assert claim["kind"] == kind and claim["verification"]["passed"], claim["text"]
    assert "host-0" in claim["text"]


def test_a_member_named_is_checked_against_the_listing(turn, world, fake_ng, made):
    _tagged(world, fake_ng, made, 4)
    message, _ = turn("Is host-1 tagged LukasMorphs?", _steps(
        {"kind": "relation", "result_refs": ["r_2"], "subject": {"object_refs": ["o_2"], "selection_ref": None}}))
    [claim] = message["claims"]
    assert claim["kind"] == "relation" and claim["verification"]["passed"]
    assert claim["relation"] == "member_of" and claim["to_label"] == "LukasMorphs"


def test_a_draft_of_another_thing_than_the_listing_lists_still_fails_its_source(turn, world, fake_ng, made):
    _tagged(world, fake_ng, made, 4)
    message, _ = turn(SENTENCE, _steps({"kind": "existence", "result_refs": ["r_2"], "entity_kind": "report"}))
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-SOURCE", claim["text"]


def test_the_tags_one_object_carries_are_their_count_and_table(turn, world, fake_ng, made):
    world.registry.tool("search_objects")(identity.search_objects)
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "architecture/search", params={"search": "host-1", "limit": made.SEARCH_READ},
                response=made.search_answer(made.host("h-1", "host-1", "cluster1")))
    fake_ng.add("GET", "tags/items/h-1", response={"tags": TAGS})
    drafts = {"claims": [{"kind": "relation", "result_refs": ["r_2"],
                          "subject": {"object_refs": ["o_1"], "selection_ref": None}}]}
    message, _ = turn("which tags does host-1 carry?", [
        tool_calls(("search_objects", {"query": "host-1"})),
        tool_calls(("tags", {"op": "of_object", "object_ref": "o_1"})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim["text"]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert len(table["config"]["rows_inline"]) == 2


def _ancestry(bench):
    vm = bench.obj("vm01", "vm-1")
    above = [bench.obj(name, item_id, kind=kind, how="relation_of")
             for name, item_id, kind in (("cluster-a", "cl-1", "cluster"), ("vcenter-a", "vc-1", "vcenter"))]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": one.kind,
             "depth": depth} for depth, one in enumerate(above, start=1)]
    result = bench.result("relations", rows, args={"object_ref": vm.ref, "direction": "ancestry"},
                          subject=Subject(object_refs=[vm.ref]), shape="relations")
    return vm, result


def test_a_relation_that_means_one_row_of_the_listing_is_still_that_row(bench):
    vm, result = _ancestry(bench)
    message = bench.compose({"kind": "relation", "relation": "parent", "result_refs": [result.ref],
                             "subject": {"object_refs": [vm.ref], "selection_ref": None}})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-ROW-FOR-TARGET", claim["text"]
    # no answer passed, so what was read of vm01 is shown as it was read
    assert claim["text"].startswith("I could not answer this for vm01:"), claim["text"]
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert len(table["config"]["rows_inline"]) == 2


def test_a_relation_every_row_of_the_listing_has_is_the_listing(bench):
    host = bench.obj("esxi-01", "esx-1", kind="esxi")
    vms = [bench.obj(f"vm{number}", f"vm-{number}", how="relation_of") for number in range(3)]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": "vm"}
            for one in vms]
    result = bench.result("relations", rows, args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]), shape="relations")
    message = bench.compose({"kind": "relation", "relation": "child", "result_refs": [result.ref],
                             "subject": {"object_refs": [host.ref], "selection_ref": None}})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 3, claim["text"]


def test_a_listing_read_in_part_is_shown_as_read_not_counted(bench):
    vms = [bench.obj(f"vm{number}", f"vm-{number}", how="listed") for number in range(3)]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": "vm"}
            for one in vms]
    result = bench.result("list_objects", rows, args={"scope": {"platform": "vmware", "kind": "vm"}},
                          subject=Subject(), complete=False)
    message = bench.compose({"kind": "existence", "entity_kind": "object", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-ROW-FOR-TARGET", claim["text"]
    assert "This is what I read." in claim["text"]


@pytest.mark.parametrize("asked", [[{"form": "yes_no", "about": []}], None])
def test_objects_found_by_one_name_are_asked_about_not_counted(turn, world, fake_ng, made, asked):
    world.registry.tool("search_objects")(identity.search_objects)
    found = [{"item_id": f"esx-{one}", "label": "esxi01", "hw_type": "vmware", "subsystem": "esxi",
              "class": "virtualization", **search_parents(f"vc-{one}", f"p-vc-{one}")} for one in "abc"]
    fake_ng.add("GET", "architecture/search", params={"search": "esxi01", "limit": made.SEARCH_READ},
                response=made.search_answer(*found))
    drafts = {"claims": [{"kind": "existence", "result_refs": ["r_1"], "entity_kind": "object"}],
              **({"asked": asked} if asked else {})}
    message, adapter = turn("Is the ESXi host esxi01 in maintenance?", [
        tool_calls(("search_objects", {"query": "esxi01"})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    # the model is sent back to say which of them is meant
    assert len(adapter.requests) == 3
    retried = " ".join(str(one.get("content") or "") for one in adapter.requests[2]["messages"])
    assert "R-ROW-FOR-TARGET" in retried
    assert not any(claim["kind"] == "count" for claim in message["claims"]), \
        [claim["text"] for claim in message["claims"]]


def test_a_yes_or_no_over_a_whole_listing_is_not_its_count(turn, world, fake_ng):
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TAGS)
    drafts = {"claims": [{"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"}],
              "asked": [{"form": "yes_no", "about": []}]}
    message, adapter = turn("Is there a tag called Test1CG?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("compose_answer", drafts)),
        tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    assert len(adapter.requests) == 3
    assert not any(claim["kind"] == "count" for claim in message["claims"]), \
        [claim["text"] for claim in message["claims"]]


def _one_tag(world, fake_ng, made) -> tuple[list, str]:
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TAGS[1:])
    return [tool_calls(("tags", {"op": "list"}))], "tag"


def _one_web_vm(world, fake_ng, made) -> tuple[list, str]:
    world.registry.tool("search_objects")(identity.search_objects)
    fake_ng.add("GET", "architecture/search", params={"search": "web", "name_op": "contains",
                                                      "limit": made.SEARCH_READ},
                response=made.search_answer({"item_id": "vm-w1", "label": "web01", "hw_type": "vmware",
                                             "subsystem": "vm", "class": "virtualization"}))
    return [tool_calls(("search_objects", {"query": "web", "name_op": "contains"}))], "object"


@pytest.mark.parametrize("sentence,read", [("Is there a tag called gold?", _one_tag),
                                           ("Is there a VM called web02?", _one_web_vm)])
def test_a_yes_or_no_over_a_listing_of_one_row_is_not_that_row(turn, world, fake_ng, made, sentence, read):
    reads, entity = read(world, fake_ng, made)
    drafts = {"claims": [{"kind": "existence", "result_refs": ["r_1"], "entity_kind": entity}],
              "asked": [{"form": "yes_no", "about": []}]}
    message, adapter = turn(sentence, reads + [tool_calls(("compose_answer", drafts)),
                                               tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    # the model is sent back to say which row it means, and the one row listed is never the answer
    assert len(adapter.requests) == 3
    retried = " ".join(str(one.get("content") or "") for one in adapter.requests[2]["messages"])
    assert "R-ROW-FOR-TARGET" in retried
    assert not any(claim["verification"]["passed"] for claim in message["claims"]), \
        [claim["text"] for claim in message["claims"]]


def test_a_property_draft_over_one_listed_report_still_names_its_row(bench):
    result = bench.result("reports", [{"report_id": "rp-1", "name": "Weekly CPU", "format": "pdf"}],
                          args={"op": "list"}, subject=Subject())
    without = bench.compose({"kind": "property", "result_refs": [result.ref], "property": "format"})
    [claim] = without["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-ROW-FOR-TARGET", claim["text"]
    pointed = bench.compose({"kind": "property", "result_refs": [result.ref], "property": "format",
                             "row": {"position": 0}})
    [claim] = pointed["claims"]
    assert claim["kind"] == "property" and claim["verification"]["passed"], claim["text"]


def test_a_which_over_the_same_whole_listing_is_its_count(turn, world, fake_ng):
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TAGS)
    drafts = {"claims": [{"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"}],
              "asked": [{"form": "which", "about": []}]}
    message, _ = turn("Which tags are there?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("compose_answer", drafts)),
        tool_calls(("compose_answer", drafts))])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim["text"]
