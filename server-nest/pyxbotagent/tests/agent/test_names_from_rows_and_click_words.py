"""turn_names labels rows from held metadata without asking NG, and a click reads the sentence of the question it answers."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import turn_names, with_row_labels
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity

TODAY = {"kind": "calendar", "calendar": "today"}
ROW = {"item_id": "vm-1", "name": "app01", "class": "virtualization", "class_label": "Virtualization",
       "platform": "vmware", "platform_label": "VMware", "kind": "vm", "kind_label": "VM"}


def test_the_labels_ng_rows_carried_name_what_a_cold_cache_does_not():
    names = with_row_labels(DisplayNames(), [ROW])
    assert (names.class_label("virtualization"), names.platform_label("vmware"), names.kind_label("vmware", "vm")) \
        == ("Virtualization", "VMware", "VM")
    assert names.class_of("vmware") == "virtualization"


def test_a_label_the_metadata_gives_is_never_replaced_by_a_row():
    held = DisplayNames(platforms={"vmware": "VMware vSphere"}, kinds={("vmware", "vm"): "Virtual machines"})
    names = with_row_labels(held, [ROW])
    assert names.platform_label("vmware") == "VMware vSphere" and names.kind_label("vmware", "vm") == \
        "Virtual machines"
    assert with_row_labels(held, [{"platform": "vmware", "kind": "vm"}]) is held  # rows without labels change nothing


def test_the_objects_held_name_their_kinds():
    obj = ObjectRef(ref="o_1", item_id="h-1", platform="vmware", kind="esxi", name="esxi-04", kind_label="ESXi host",
                    verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="esxi-04"))
    assert with_row_labels(DisplayNames(), [], [obj]).kind_label("vmware", "esxi") == "ESXi host"


def test_a_turn_with_a_cold_cache_names_what_its_rows_carry_and_asks_ng_nothing(store, ctx, clock, fake_ng):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    try:
        ref = store.allocate_ref(ctx, "r")
        store.put_result(ctx, Result(ref=ref, tool="relations", recipe=Recipe(tool="relations", args={}),
                                     subject=Subject(), shape="relations", row_count=1, complete=True,
                                     freshness=Freshness(read_at=clock()), data=pending_data(clock()),
                                     created_at=clock()), {"rows": [ROW]})
        tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
        names = turn_names(tctx, store, {ref})
        assert names.kind_label("vmware", "vm") == "VM" and names.platform_label("vmware") == "VMware"
        assert fake_ng.requests == []
    finally:
        identity.use_metadata_cache(None)


def test_a_click_reads_the_words_of_the_question_it_answers(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    first, _model = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "subject": {"object_refs": ["o_1"],
                                                                                 "selection_ref": None},
                                                   "result_refs": ["r_9"], "measure_ref": measure,
                                                   "row": {"object_ref": "o_1"}}]})),
    ])
    question = first["claims"][0]
    assert question["kind"] == "question"
    turn("", [
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "subject": {"object_refs": ["o_1"],
                                                                                 "selection_ref": None},
                                                   "result_refs": ["r_1"], "measure_ref": measure,
                                                   "row": {"object_ref": "o_1"}}]})),
    ], answer_to={"question_id": question["question_id"], "option_id": "1"})
    assert ("read_metrics", "CPU of db01 today?") in world.sentences


def test_a_turn_with_words_of_its_own_reads_its_own(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("What is the average CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}]})),
    ])
    assert ("read_metrics", "What is the average CPU of app01 today?") in world.sentences
