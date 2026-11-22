from __future__ import annotations

from pyxbotagent.compose.facts import _details
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data

COLUMNS = [Column(key="ref", label="Ref", kind="id"), Column(key="name", label="Name", kind="text"),
           Column(key="class", label="Class", kind="text"), Column(key="parent", label="Parent", kind="text")]


def _result() -> Result:
    return Result(ref="r_1", tool="search_objects", recipe=Recipe(tool="search_objects", args={}),
                  subject=Subject(), shape="rows", columns=COLUMNS, row_count=1, summary={}, complete=True,
                  freshness=Freshness(read_at=0), data=pending_data(0), created_at=0)


def test_a_key_is_said_by_the_label_the_row_holds_beside_it():
    row = {"ref": "o_1", "name": "hvehost7", "class": "virtualization", "parent": "esx-a",
           "class_label": "Server", "platform_label": "VMware", "kind_label": "VM", "ui_path": "/virtualization/x"}
    said = dict(_details(_result(), row, "Europe/Prague"))
    assert said == {"Class": "Server", "Parent": "esx-a"}


def test_counterexample_without_a_label_the_key_is_said():
    row = {"ref": "o_1", "name": "hvehost7", "class": "virtualization", "parent": "esx-a", "class_label": None}
    assert dict(_details(_result(), row, "Europe/Prague")) == {"Class": "virtualization", "Parent": "esx-a"}


from pyxbotagent.compose import ComposeEnv, compose_answer, partial_badges  # noqa: E402
from pyxbotagent.compose.display import DisplayNames  # noqa: E402
from pyxbotagent.testing import StaticCatalog  # noqa: E402
from pyxbotagent.tools.identity import LISTING_COLUMNS, rows_are  # noqa: E402


def _composed(world, *drafts, names=None):
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh),
                     names=world.names() if names is None else names)
    composed = compose_answer(list(drafts), env)
    return composed, partial_badges(composed, world.store, world.ctx, 1)


def _found(world, *objs):
    """What search_objects keeps of the objects its words found (identity.keep_found)."""
    rows = [{"ref": obj.ref, "item_id": obj.item_id, "name": obj.name, "class": "virtualization",
             "platform": obj.platform, "kind": obj.kind, "parent": None} for obj in objs]
    return world.result("search_objects", {"rows": rows}, columns=LISTING_COLUMNS,
                        summary={"count": len(rows), **rows_are("object")},
                        subject=Subject(object_refs=[obj.ref for obj in objs]), rows=len(rows))


def test_find_x_is_answered_by_the_existence_of_x_and_nothing_is_marked_partial(world):
    host = world.obj("esxi-04.dr.lab.local", "esx-4", kind="esxi")
    found = _found(world, host)
    composed, badges = _composed(world, {"kind": "existence", "result_refs": [found.ref], "row": {"position": 0}})
    [part] = composed.parts
    assert part.claim["verification"]["passed"] and part.claim["kind"] == "existence"
    assert part.claim["subject"]["object_refs"] == [host.ref]
    assert part.claim["subject"]["subject_count_found"] == host.candidates_found
    assert badges == []


def test_counterexample_a_named_object_no_claim_is_about_keeps_its_badge(world):
    # the only verified part is about "other", so "asked" (named in the sentence) is still unanswered
    asked = world.obj("esxi-04.dr.lab.local", "esx-4", kind="esxi")
    other = world.obj("esxi-05.dr.lab.local", "esx-5", kind="esxi")
    cpu = world.metric(kind="esxi")
    window = world.window()
    read = world.result("read_metrics", {"rows": [{"item_id": other.item_id, "object_ref": other.ref,
                                                   "name": other.name, "value": 34.0, "unit": "%"}]},
                        window=window, values_mode="avg", rows=1,
                        subject=Subject(object_refs=[other.ref], measure_refs=[cpu.ref]))
    composed, badges = _composed(world, {"kind": "value", "subject": {"object_refs": [other.ref]},
                                         "result_refs": [read.ref], "measure_ref": cpu.ref,
                                         "row": {"object_ref": other.ref}})
    assert [part.claim["verification"]["passed"] for part in composed.parts] == [True]
    assert badges == [{"kind": "partial", "text": f"{asked.name} was found but not answered"}]


def test_counterexample_a_claim_that_failed_answers_nothing(world):
    host = world.obj("esxi-04.dr.lab.local", "esx-4", kind="esxi")
    found = _found(world, host)
    # position 5 is past the read's one row, so the draft fails and answers nothing
    composed, badges = _composed(world, {"kind": "existence", "result_refs": [found.ref], "row": {"position": 5}})
    assert [part.claim["verification"]["passed"] for part in composed.parts] == [False]
    assert badges == [{"kind": "partial", "text": f"{host.name} was found but not answered"}]


def test_counterexample_a_report_that_exists_names_no_object(world):
    report = world.result("reports", {"rows": [{"report_id": 7, "name": "Weekly capacity"}]},
                          args={"operation": "list"},
                          columns=[Column(key="report_id", label="Id", kind="id"),
                                   Column(key="name", label="Report", kind="text")],
                          summary={"count": 1}, rows=1)
    composed, badges = _composed(world, {"kind": "existence", "result_refs": [report.ref], "row": {"position": 0}})
    [part] = composed.parts
    assert part.claim["verification"]["passed"] and part.claim["subject"]["object_refs"] == []
    assert badges == []


def test_the_class_said_is_ngs_label_of_the_class_the_row_carries():
    # two classes are labeled here; the row is virtualization, to check the right one is picked
    names = DisplayNames(classes={"virtualization": "Virtualization", "server": "Server"})
    row = {"ref": "o_1", "name": "esxi-04.dr.lab.local", "class": "virtualization", "parent": None}
    assert dict(_details(_result(), row, "Europe/Prague", names))["Class"] == "Virtualization"
