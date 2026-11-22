"""Page context is a default, never an implicit scope for a separately named kind."""

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import PAGE_NOT_SUBJECT, page_object
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.ask import PageContext
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import WEEK_MS
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools import identity, measure
from pyxbotagent.testing.turn_world import looks_up
from pyxbotagent.tools.registry import Registry


def record_page(fake_ng):
    fake_ng.add("POST", CONFIGURATION_PATH,
                body={"uuids": ["array-1"], "typed": True, "properties": []},
                response=[{"item_id": "array-1", "label": "Array A", "hw_type": "oceanstor",
                           "subsystem": "device", "configuration": {}}])


@pytest.fixture
def ng_definitions(fake_ng, clock):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "storage", "label": "Storage", "active": True},
        {"class": "virtualization", "label": "Virtualization", "active": True}])
    fake_ng.add("GET", "architecture/class/storage/hw_types",
                response=[{"hw_type": "oceanstor", "label": "OceanStor"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "vmware", "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/storage/hw_type/oceanstor/subsystems", response=[
        {"subsystem": "device", "label": "Array"}, {"subsystem": "volume", "label": "Volume"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "datastore", "label": "Datastore"}])
    record_page(fake_ng)


@pytest.mark.parametrize("warm", [False, True])
def test_datastores_do_not_inherit_the_array_page(turn, world, fake_ng, ng_definitions, store, ctx, clock, warm):
    if warm:
        identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).all_kinds()
    world.registry.tool("list_objects")(identity.list_objects)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": "datastore"}, "count": True},
                response={"count": 16})
    message, model = turn("How many datastores are there?", [
        tool_calls(("list_objects", {"scope": {"kind": "datastore"}, "count_only": True})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}]})),
    ], page_context=PageContext(item_id="array-1", platform="untrusted", kind="untrusted"))
    assert store.list_object_refs(ctx) == []
    assert PAGE_NOT_SUBJECT in json.dumps(model.requests[0]["messages"])
    assert message["claims"][0]["verification"]["passed"]
    assert "16" in message["claims"][0]["text"]


@pytest.mark.parametrize("sentence", ["What is its latency?", "What is the latency of this array?",
                                      "Show datastores on Array A.", "Show its volumes."])
def test_a_reference_to_the_page_keeps_its_object(ng_definitions, fake_ng, store, ctx, clock, sentence):
    obj, said = page_object(tool_ctx(call=ctx, sentence=sentence, clock=clock), store, fake_ng,
                            PageContext(item_id="array-1"), turn_seq=1)
    assert obj is not None and obj.item_id == "array-1"
    assert obj.origin.how == "page" and said != PAGE_NOT_SUBJECT


def test_a_held_page_ref_is_not_promoted_for_an_unrelated_scope(ng_definitions, fake_ng, store, ctx, clock):
    ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(ref=ref, item_id="array-1", name="Array A", platform="oceanstor",
                                        kind="device", status="candidate", candidates_found=2,
                                        verified_by="listing", verified_at=1,
                                        origin=Origin(turn_seq=1, how="listed")))
    obj, said = page_object(tool_ctx(call=ctx, sentence="Find datastores with read latency over 20ms.", clock=clock),
                            store, fake_ng, PageContext(item_id="array-1"), turn_seq=2)
    assert obj is None and said == PAGE_NOT_SUBJECT
    assert store.get_object_ref(ctx, ref).status == "candidate"


def test_the_reported_latency_query_and_a_new_threshold_read_datastores(turn, world, fake_ng, ng_definitions,
                                                                     store, ctx, clock):
    world.registry = Registry()
    world.registry.tool("read_metrics")(measure.read_metrics)
    looks_up(world)
    ref = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=ref, measure_kind="metric", grain=Grain(platform="vmware",
                           kind="datastore"), key="latency_read", label="Read latency", unit="ms",
                           source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    start, end = clock() - WEEK_MS, clock()
    for threshold, count in ((20, 0), (10, 6)):
        fake_ng.add("POST", "exporter/timeseries/aggregate", body={
            "values": "max", "metric": ["latency_read"],
            "scope": {"class": "virtualization", "kind": "datastore", "platforms": ["vmware"]},
            "start": start, "end": end,
            "metricFilter": {"metric": "latency_read", "operator": "gt", "value": threshold, "statistic": "max"}},
            response={"metadata": {"total": count, "returned": count, "interval": 5, "metric": ["latency_read"],
                "coverage": [{"platform": "vmware", "key": "latency_read", "items_count": 16}],
                "windows": [{"label": "custom", "start": start // 1000, "end": end // 1000}],
                "filter": {"statistic": "max", "operator": "gt", "value": threshold, "evaluated": 16,
                           "passed": count, "no_data": 0, "resolution_minutes": 5}},
                "items": [{"item_id": f"ds-{n}", "label": f"datastore-{n}", "hw_type": "vmware",
                           "subsystem": "datastore", "contributed_key": "latency_read", "value": 10.5,
                           "unit": "ms", "unit_shortcut": "ms"} for n in range(count)]})
        result = "r_1" if threshold == 20 else "r_2"
        # each question names its measure: the second looks it up again, as the first one's offer did
        message, _ = turn(f"Find datastores with read latency over {threshold}ms over the past week.", [
            *([tool_calls(("capabilities", {"scope": {"platform": "vmware", "kind": "datastore"},
                                            "query": "read latency"}))] if result == "r_2" else []),
            tool_calls(("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "datastore"}},
                                        "measure_ref": ref, "period": {"kind": "rolling", "rolling": "lastWeek"},
                                        "filter": {"op": "gt", "value": threshold}})),
            tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [result]}]})),
        ], page_context=PageContext(item_id="array-1"))
        assert not [badge for block in message["blocks"] for badge in block["badges"] if "Assumed" in badge["text"]]
        assert all(one["verification"]["passed"] for one in message["claims"])
        assert message["claims"][0]["kind"] == ("none_passed" if count == 0 else "count")
        if count:
            assert message["claims"][0]["count"] == 6
    assert store.list_object_refs(ctx) == []
    assert not any("ambiguous_subject" in str(one) for one in message["trace"])
    # Metadata is fetched only on the first query, then reused for this user's second one.
    assert sum(path.endswith("/subsystems") for _method, path, _body in fake_ng.requests) == 2


def test_review_pronoun_page(ng_definitions, fake_ng, store, ctx, clock):
    obj, said = page_object(tool_ctx(call=ctx, sentence="Show its volumes.", clock=clock), store, fake_ng,
                            PageContext(item_id="array-1"), turn_seq=1)
    assert obj is not None, "The explicit pronoun must retain the current array as parent."
    assert obj.item_id == "array-1"
    assert said != PAGE_NOT_SUBJECT


@pytest.mark.parametrize("warm", [False, True])
@pytest.mark.parametrize("sentence", ["Show datastore ds01 and its free capacity.",
                                      "Show datastore ds01 and the VMs on it."], ids=["its", "on-it"])
def test_review_second_pass_its_belongs_to_the_explicit_datastore(
        ng_definitions, fake_ng, store, ctx, clock, warm, sentence):
    if warm:
        page_object(tool_ctx(call=ctx, sentence="Show its volumes.", clock=clock), store, fake_ng,
                    PageContext(item_id="array-1"), turn_seq=1)
    obj, said = page_object(
        tool_ctx(call=ctx, sentence=sentence, clock=clock),
        store, fake_ng, PageContext(item_id="array-1"), turn_seq=2)
    assert obj is None, "A pronoun referring to the datastore must not retain the unrelated array page."
    assert said == PAGE_NOT_SUBJECT


@pytest.mark.parametrize("warm", [False, True])
def test_review_second_pass_on_it_keeps_the_page_as_parent(
        ng_definitions, fake_ng, store, ctx, clock, warm):
    if warm:
        page_object(tool_ctx(call=ctx, sentence="Show its volumes.", clock=clock), store, fake_ng,
                    PageContext(item_id="array-1"), turn_seq=1)
    obj, said = page_object(tool_ctx(call=ctx, sentence="Show volumes on it.", clock=clock), store, fake_ng,
                            PageContext(item_id="array-1"), turn_seq=2)
    assert obj is not None and obj.item_id == "array-1"
    assert said != PAGE_NOT_SUBJECT
