"""A read over one platform of a family (veeambr without veeam) keeps the sibling it left out with its stored result,
and every answer resting on that result names the sibling unless another read of the same answer covers it."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import DisplayNames
import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import sets  # noqa: F401 - registers read_result
from pyxbotagent.testing.ng_rows import root_parent

VEEAM_LEFT_OUT = "Jobs on Veeam (another platform of the same family) are not in this answer."


def _jobs(estate, platform: str, count: int) -> None:
    rows = [{"item_id": f"id-{platform}-{n}", "label": f"{platform}-job-{n}", "hw_type": platform,
             "subsystem": "job", "parent": "vbr01"} for n in range(1, count + 1)]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "job", "hw_type": platform}, "page": 1, "limit": 1000},
                  response={"count": count, "page": 1, "limit": 1000, "items": rows})


def _counted(estate, platform: str, count: int, *, kind: str | None = "job", container: str | None = None) -> None:
    """NG's count of a family sibling's objects, which decides whether an answer names the sibling."""
    subject: dict[str, Any] = {"hw_type": platform}
    if kind:
        subject["subsystem"] = kind
    if container:
        subject["container"] = {"item_id": container}
    estate.ng.add("POST", "architecture/items", body={"subject": subject, "count": True}, response={"count": count})


def _stored(store, ctx, answer):
    result = store.get_result(ctx, answer.refs_out.result_ref)
    schemas.validate(result.to_json(), "result#/$defs/Result")
    return result


def _message(store, ctx, clock, fake_ng, *drafts: dict[str, Any], names: DisplayNames | None = None):
    refs = {ref for draft in drafts for ref in draft["result_refs"]}
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=refs)
    if names is not None:
        env.names = names
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    return message


def _notes(message) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]


def _checks(message) -> list[str]:
    return [check for claim in message["claims"] for check in claim["verification"]["checks"]
            if check.startswith("R-ALSO-PLATFORMS")]


def test_a_listing_keeps_the_sibling_it_left_out_with_its_stored_result(run, estate, store, ctx):
    _jobs(estate.architecture(), "veeambr", 4)
    _counted(estate, "veeam", 2)
    answer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}}).answer
    assert [(one.platform, one.name) for one in _stored(store, ctx, answer).also_platforms] == [("veeam", "Veeam")]


def test_a_later_page_of_the_listing_still_carries_the_sibling(run, estate, store, ctx):
    _jobs(estate.architecture(), "veeambr", 4)
    _counted(estate, "veeam", 2)
    ref = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}}).answer.refs_out.result_ref
    ids = [f"id-veeambr-{n}" for n in range(1, 5)]
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                  response=[{"item_id": one} for one in ids])
    page = run("read_result", {"result_ref": ref})
    assert page.ok, page.to_json()
    assert [one.platform for one in page.answer.also_platforms] == ["veeam"]


def test_a_count_and_the_devices_of_one_platform_keep_the_sibling_too(run, estate, store, ctx):
    estate.architecture().ng.add("POST", "architecture/items",
                                 body={"subject": {"subsystem": "job", "hw_type": "veeam"}, "count": True},
                                 response={"count": 3})
    _counted(estate, "veeambr", 4)
    counted = run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}, "count_only": True}).answer
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"devices": True, "hw_type": "veeam"}, "page": 1, "limit": 1000},
                  response={"count": 1, "items": [
        {"item_id": "id-vbr", "label": "vbr01", "hw_type": "veeam", "class": "backup", "subsystem": "server"}]})
    _counted(estate, "veeambr", 5, kind=None)
    devices = run("devices", {"platform": "veeam"}).answer
    for answer in (counted, devices):
        assert [one.platform for one in _stored(store, ctx, answer).also_platforms] == ["veeambr"]


def test_the_answer_over_one_platform_of_a_family_names_the_sibling_it_did_not_read(run, estate, store, ctx, clock,
                                                                                       fake_ng):
    _jobs(estate.architecture(), "veeambr", 4)
    _counted(estate, "veeam", 2)
    answer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}},
                 sentence="List Veeam VM backup jobs.").answer
    ref = answer.refs_out.result_ref
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [ref]},
                       names=DisplayNames(platforms={"veeam": "Veeam", "veeambr": "Veeam B&R"},
                                          kinds={("veeambr", "job"): "Job"}))
    assert _notes(message).count(VEEAM_LEFT_OUT) == 1
    assert _checks(message) == [f"R-ALSO-PLATFORMS: veeam of the same family not read by {ref}; said beside the "
                                "answer"]


def test_two_drafts_over_the_same_read_name_the_sibling_once(run, estate, store, ctx, clock, fake_ng):
    _jobs(estate.architecture(), "veeambr", 2)
    _counted(estate, "veeam", 2)
    answer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}}).answer
    ref = answer.refs_out.result_ref
    first = answer.rows[0]["ref"]
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [ref]},
                       {"kind": "existence", "result_refs": [ref], "subject": {"object_refs": [first],
                                                                               "selection_ref": None}})
    assert sum("of the same family" in note for note in _notes(message)) == 1


def test_counterpart_an_answer_that_also_reads_the_sibling_names_nothing_left_out(run, estate, store, ctx, clock,
                                                                                    fake_ng):
    _jobs(estate.architecture(), "veeambr", 4)
    _jobs(estate, "veeam", 2)
    _counted(estate, "veeam", 2)
    _counted(estate, "veeambr", 4)
    newer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}}).answer.refs_out.result_ref
    older = run("list_objects", {"scope": {"platform": "veeam", "kind": "job"}}).answer.refs_out.result_ref
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [newer]},
                       {"kind": "count", "result_refs": [older]})
    assert not any("of the same family" in note for note in _notes(message))
    assert sorted(_checks(message)) == ["R-ALSO-PLATFORMS: veeam of the same family read by another result of this "
                                        "answer",
                                        "R-ALSO-PLATFORMS: veeambr of the same family read by another result of this "
                                        "answer"]


def test_counterpart_a_listing_over_the_whole_family_leaves_no_sibling_out(run, estate, store, ctx, clock, fake_ng):
    _jobs(estate.architecture(), "veeam", 2)
    _jobs(estate, "veeambr", 3)
    answer = run("list_objects", {"scope": {"platforms": ["veeam", "veeambr"], "kind": "job"}}).answer
    assert _stored(store, ctx, answer).also_platforms == []
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert not any("of the same family" in note for note in _notes(message)) and _checks(message) == []


NAMES = DisplayNames(platforms={"veeam": "Veeam", "veeambr": "Veeam B&R"},
                     kinds={("veeambr", "job"): "Job", ("veeam", "job"): "Job"})


def _listed(run, platforms: list[str]):
    scope = {"platform": platforms[0]} if len(platforms) == 1 else {"platforms": platforms}
    outcome = run("list_objects", {"scope": {**scope, "kind": "job"}})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _members_read(store, ctx, fake_ng, answer) -> list[str]:
    """NG's configuration read of a listed set's members, as a narrowing or a set operation checks them."""
    ids = store.get_selection(ctx, answer.refs_out.selection_ref).item_ids
    platform_of = {row["item_id"]: row["platform"] for row in store.read_result_data(ctx, answer.refs_out.result_ref)}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"job {one}", "hw_type": platform_of[one], "subsystem": "job"}
                          for one in ids])
    return ids


def test_a_narrowing_of_a_one_platform_listing_keeps_and_says_the_sibling(run, estate, store, ctx, clock, fake_ng):
    _jobs(estate.architecture(), "veeambr", 4)
    _counted(estate, "veeam", 2)
    listed = _listed(run, ["veeambr"])
    _members_read(store, ctx, fake_ng, listed)
    outcome = run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                       "object_refs": [row["ref"] for row in listed.rows[:2]]})
    assert outcome.ok, outcome.to_json()
    narrowed = outcome.answer
    assert [one.platform for one in narrowed.also_platforms] == ["veeam"]
    assert [one.platform for one in _stored(store, ctx, narrowed).also_platforms] == ["veeam"]
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [narrowed.refs_out.result_ref]},
                       names=NAMES)
    assert _notes(message).count(VEEAM_LEFT_OUT) == 1


def test_narrowing_a_whole_family_to_one_platform_names_the_sibling_it_dropped(run, estate, store, ctx, fake_ng):
    _jobs(estate.architecture(), "veeam", 2)
    _jobs(estate, "veeambr", 3)
    listed = _listed(run, ["veeam", "veeambr"])
    _members_read(store, ctx, fake_ng, listed)
    one_platform = run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                            "platforms": ["veeambr"]}).answer
    assert [(one.platform, one.name) for one in one_platform.also_platforms] == [("veeam", "Veeam")]
    assert [one.platform for one in _stored(store, ctx, one_platform).also_platforms] == ["veeam"]
    # counterpart: a narrowing that keeps members of both platforms leaves no sibling out
    both = run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                    "platforms": ["veeam", "veeambr"]}).answer
    assert both.also_platforms == [] and _stored(store, ctx, both).also_platforms == []


def test_a_set_operation_keeps_the_sibling_only_where_no_side_read_it(run, estate, store, ctx, fake_ng):
    _jobs(estate.architecture(), "veeambr", 2)
    _jobs(estate, "veeam", 1)  # veeam is read too
    _counted(estate, "veeam", 1)
    _counted(estate, "veeambr", 2)
    newer, older = _listed(run, ["veeambr"]), _listed(run, ["veeam"])
    _members_read(store, ctx, fake_ng, newer)
    both = ["id-veeambr-1", "id-veeambr-2", "id-veeam-1"]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": both, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"job {one}", "hw_type": one.split("-")[1], "subsystem": "job"}
                          for one in both])
    args = {"a": newer.refs_out.selection_ref, "b": older.refs_out.selection_ref}
    union = run("combine_selections", {"op": "union", **args}).answer
    assert union.also_platforms == [] and _stored(store, ctx, union).also_platforms == []
    rest = run("combine_selections", {"op": "subtract", **args}).answer
    assert [one.platform for one in rest.also_platforms] == ["veeam"]
    assert [one.platform for one in _stored(store, ctx, rest).also_platforms] == ["veeam"]


def test_counterpart_narrowings_of_both_platforms_in_one_answer_name_nothing_left_out(run, estate, store, ctx, clock,
                                                                                         fake_ng):
    _jobs(estate.architecture(), "veeambr", 2)
    _jobs(estate, "veeam", 2)
    _counted(estate, "veeam", 2)
    _counted(estate, "veeambr", 2)
    refs = []
    for platform in ("veeambr", "veeam"):
        listed = _listed(run, [platform])
        _members_read(store, ctx, fake_ng, listed)
        narrowed = run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                            "object_refs": [listed.rows[0]["ref"]]}).answer
        assert [one.platform for one in narrowed.also_platforms] == [{"veeam": "veeambr"}.get(platform, "veeam")]
        refs.append(narrowed.refs_out.result_ref)
    message = _message(store, ctx, clock, fake_ng, *({"kind": "count", "result_refs": [ref]} for ref in refs),
                       names=NAMES)
    assert not any("of the same family" in note for note in _notes(message))
    assert all(check.endswith("read by another result of this answer") for check in _checks(message))


# ----------------------------------------------------------------------------- a sibling holding objects


def _server(store, ctx) -> ObjectRef:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="vbr-1", class_="backup", platform="veeambr",
                    kind="server", name="vbr01", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="vbr01"))
    store.put_object_ref(ctx, ref)
    return ref


def _jobs_under(estate, platform: str, count: int) -> None:
    rows = [{"item_id": f"id-{platform}-{n}", "label": f"{platform}-job-{n}", "hw_type": platform,
             "subsystem": "job", **root_parent("vbr01", "vbr-1")} for n in range(1, count + 1)]
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "job", "container": {"item_id": "vbr-1"}, "hw_type": platform},
                        "page": 1, "limit": 1000},
                  response={"count": count, "page": 1, "limit": 1000, "items": rows})


@pytest.mark.parametrize("platform, sibling", [("veeambr", "veeam"), ("veeam", "veeambr")])
def test_a_sibling_that_holds_no_object_of_the_kind_is_not_named(run, estate, store, ctx, clock, fake_ng, platform,
                                                                  sibling):
    _jobs(estate.architecture(), platform, 3)
    _counted(estate, sibling, 0)
    answer = run("list_objects", {"scope": {"platform": platform, "kind": "job"}}).answer
    assert answer.also_platforms == [] and _stored(store, ctx, answer).also_platforms == []
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                       names=NAMES)
    assert not any("of the same family" in note for note in _notes(message)) and _checks(message) == []


def test_the_devices_of_one_platform_name_no_sibling_that_holds_nothing(run, estate, store, ctx):
    estate.architecture()
    _counted(estate, "veeambr", 0, kind=None)
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"devices": True, "hw_type": "veeam"}, "page": 1, "limit": 1000},
                  response={"count": 1, "items": [
        {"item_id": "id-vbr", "label": "vbr01", "hw_type": "veeam", "class": "backup", "subsystem": "server"}]})
    devices = run("devices", {"platform": "veeam"}).answer
    assert _stored(store, ctx, devices).also_platforms == []


@pytest.mark.parametrize("under, named", [(0, []), (2, ["veeam"])])
def test_a_listing_under_one_object_names_a_sibling_only_when_it_holds_objects_there(run, estate, store, ctx, clock,
                                                                                    fake_ng, under, named):
    estate.architecture()
    server = _server(store, ctx)
    _jobs_under(estate, "veeambr", 3)
    # veeam holds jobs elsewhere; only the count under the one object decides
    _counted(estate, "veeam", 7)
    _counted(estate, "veeam", under, container="vbr-1")
    answer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job", "container_ref": server.ref}}).answer
    assert [one.platform for one in _stored(store, ctx, answer).also_platforms] == named
    message = _message(store, ctx, clock, fake_ng, {"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                       names=NAMES)
    assert _notes(message).count(VEEAM_LEFT_OUT) == len(named)


def test_a_sibling_ng_cannot_count_is_still_named(run, estate, store, ctx):
    _jobs(estate.architecture(), "veeambr", 3)
    estate.ng.add("POST", "architecture/items", body={"subject": {"hw_type": "veeam", "subsystem": "job"},
                                                      "count": True},
                  error={"status": 400, "kind": "status", "body": {"message": "Unknown property"}})
    answer = run("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}}).answer
    assert [one.platform for one in _stored(store, ctx, answer).also_platforms] == ["veeam"]
