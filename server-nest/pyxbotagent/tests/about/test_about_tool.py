"""The about tool tells what the caller sees and what can be asked about it, from NG's answers alone."""

from __future__ import annotations

import pytest
from jsonschema import Draft202012Validator

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import about as about_tool

from .conftest import devices_body



def _extras_validator() -> Draft202012Validator:
    return Draft202012Validator(about_tool.SIGNATURE["properties"]["output_extras"], registry=schemas.registry())


def _check_extras(extras: dict) -> None:
    problems = [error.message for error in _extras_validator().iter_errors(extras)]
    assert not problems, problems


def _hold(store, ctx, item_id: str, name: str, platform: str, kind: str) -> ObjectRef:
    """An object the conversation holds, as a search of an earlier turn made it."""
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                    verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, obj)
    return obj


def test_areas_come_only_from_what_ng_listed(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({})
    assert outcome.ok, outcome.refusal
    extras = outcome.answer.extras
    _check_extras(extras)
    assert extras["view"] == "installation" and extras["seen_by"] == "your account"
    # backup has a platform NG knows but no device the key sees; database is not in use: neither is an area
    assert [area["class"] for area in extras["areas"]] == ["storage", "virtualization"]
    storage, server = extras["areas"]
    assert storage["class_label"] == "Storage" and server["class_label"] == "Server"
    assert [(one["label"], one["devices"]) for one in storage["platforms"]] == [
        ("3PAR", 3), ("NetApp", 2), ("EMC Unity", 1), ("IBM DS8k", 1), ("Isilon", 1), ("Pure Storage", 1)]
    assert [(one["label"], one["devices"]) for one in server["platforms"]] == [("VMware", 2), ("IBM Power Systems", 1)]
    # the row NG sent without an id is no device
    assert extras["devices_seen"] == 12 and storage["devices"] == 9
    assert outcome.answer.summary["counts_are"] == about_tool.AREAS_COUNT


def test_examples_are_built_from_real_names_only(estate, run):
    # examples come only from NG's labels; an object is named only when the conversation holds one
    estate.architecture().devices(*estate.DEVICES)
    extras = run({}).answer.extras
    examples = extras["examples"]
    assert "list all 3PAR Storage systems" in examples
    for example in examples:
        spoken = {word for word in estate.ng_words() if word in example}
        assert spoken, f"an example names nothing NG gave: {example!r}"
    # no device name stands in an example or as a platform's example
    assert not [one for one in examples for row in estate.DEVICES if row["label"] and row["label"] in one]
    assert all(row.get("example") is None for area in extras["areas"] for row in area["platforms"])


def test_the_installation_view_reads_no_object_counts(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    run({})
    # the one listing read is NG's device listing; no kind is listed to count its objects
    assert estate.paths("POST") == ["architecture/items"] and estate.device_reads() == 1


def test_a_name_that_would_read_as_a_program_word_is_never_an_example(estate, run, store, ctx):
    # the names an example may use are the objects the conversation holds; one that reads as an id is never said
    uuid_like = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"
    estate.architecture().devices(estate.device("d-1", uuid_like, "3par"), estate.device("d-2", "3par-z", "3par"))
    _hold(store, ctx, "d-1", uuid_like, "3par", "device")
    extras = run({}).answer.extras
    assert all(uuid_like not in one for one in extras["examples"])
    assert not [one for one in extras["examples"] if one.startswith("find ")]
    # counter-case: a held object with a name a sentence can say is the example's name
    _hold(store, ctx, "d-2", "3par-z", "3par", "device")
    assert "find 3par-z" in run({}).answer.extras["examples"]


def test_nothing_seen_is_said_as_that(estate, run):
    estate.architecture().devices()
    outcome = run({})
    extras = outcome.answer.extras
    assert extras["areas"] == [] and extras["devices_seen"] == 0 and extras["examples"] == []
    assert outcome.answer.empty is not None
    assert outcome.answer.empty.statement == "Your account sees no monitored devices in this installation."
    assert "nothing is monitored" in outcome.answer.empty.does_not_mean
    # what can be asked stays true without anything to ask about; only the examples are gone
    assert extras["capabilities"] and all(one["example"] is None for one in extras["capabilities"])


def test_a_shared_key_is_said_as_that(estate, run, fake_ng):
    # the service reading another installation with one key every user shares: the numbers are that key's
    fake_ng.source = "remote"
    estate.architecture().devices()
    outcome = run({})
    extras = outcome.answer.extras
    assert extras["seen_by"] == about_tool.SEEN_BY_SHARED
    assert outcome.answer.empty.statement == ("The shared key I read NG with sees no monitored devices in this "
                                              "installation.")
    assert "I see only what your account may see in NG." not in extras["limits"]
    assert any("not what your own access rights allow" in one for one in extras["limits"])


def test_the_answer_is_kept_under_a_result_ref(estate, run, store, ctx):
    estate.architecture().devices(*estate.DEVICES)
    answer = run({}).answer
    ref = answer.refs_out.result_ref
    assert ref and ref.startswith("r_")
    result = store.get_result(ctx, ref)
    assert result.tool == "about" and result.complete
    data = store.read_result_data(ctx, ref)
    assert data["about"] == answer.extras
    assert len(data["rows"]) == result.row_count == 8


def test_a_class_lists_its_platforms_only(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    extras = run({"class": "storage"}).answer.extras
    _check_extras(extras)
    assert extras["view"] == "class" and extras["class_label"] == "Storage"
    assert [area["class"] for area in extras["areas"]] == ["storage"]
    assert extras["devices_seen"] == 9
    assert "list all 3PAR Storage systems" in extras["examples"]


def test_a_class_with_nothing_seen(estate, run):
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({"class": "backup"})
    assert outcome.ok
    assert outcome.answer.extras["areas"] == []
    assert outcome.answer.empty.statement == "Your account sees no devices in the Backup area."


@pytest.mark.parametrize("word", ["storge", "database"])
def test_an_unknown_or_unused_class_is_refused(estate, run, word):
    estate.architecture()
    outcome = run({"class": word})
    assert outcome.refusal_code == "unknown_scope_value"


def test_a_platform_lists_the_kinds_the_key_sees(estate, run):
    # kinds NG records for a platform are not counted by listing each kind's objects
    estate.architecture().devices(*estate.DEVICES)
    outcome = run({"platform": "vmware"})
    assert outcome.ok, outcome.refusal
    extras = outcome.answer.extras
    _check_extras(extras)
    assert extras["view"] == "platform" and extras["platform_label"] == "VMware" and extras["class"] == "virtualization"
    assert [one["label"] for one in extras["kinds"]] == ["VM", "ESXI VM", "ESXi", "vCenter", "VM Folder"]
    assert all(set(one) == {"kind", "label"} for one in extras["kinds"])
    assert extras["devices_seen"] == 2
    # the examples speak of the VM itself, not of the view its host keeps of it, by the name every answer uses
    assert "list all VMware VMs" in extras["examples"]
    assert "top 5 VMware VMs by CPU usage this week" in extras["examples"]
    # no object of any kind is listed to count it
    assert estate.paths("POST") == ["architecture/items"] and estate.device_reads() == 1


def test_a_platform_the_key_sees_nothing_of(estate, run):
    estate.architecture().devices(estate.device("d-3par-1", "3par-a", "3par"))
    outcome = run({"platform": "VMware"})
    extras = outcome.answer.extras
    assert extras["devices_seen"] == 0
    assert outcome.answer.empty.statement == "Your account sees no VMware devices."
    # what NG records for the platform stays true when the key sees none of its devices
    assert [one["label"] for one in extras["kinds"]] == ["VM", "ESXI VM", "ESXi", "vCenter", "VM Folder"]


def test_an_unknown_platform_is_refused_with_what_exists(estate, run, fake_ng):
    estate.architecture()
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": "vmwre"}, "count": True},
                error={"status": 400, "kind": "status", "body": "subject.hw_type 'vmwre' is unknown"})
    outcome = run({"platform": "vmwre"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert "vmware" in outcome.refusal.detail["platforms"]


def test_a_platform_of_another_class_is_refused(estate, run):
    estate.architecture()
    outcome = run({"platform": "vmware", "class": "storage"})
    assert outcome.refusal_code == "unknown_scope_value"


def test_without_ng_nothing_is_read(run):
    outcome = run({}, ng=None)
    assert outcome.refusal_code == "ng_not_configured"


def test_arguments_outside_the_signature_are_refused(estate, run):
    outcome = run({"platform": "vmware", "kind": "vm"})
    assert outcome.refusal_code == "malformed_request"


def test_a_kind_ng_answers_404_for_is_left_unsaid(estate, run, fake_ng):
    # no kind is listed any more, so a listing NG would refuse is never asked: the kinds are NG's own records
    estate.architecture().devices(*estate.DEVICES)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"hw_type": "vmware", "subsystem": "vm_folder", "class": "virtualization"},
                      "limit": 1, "page": 1},
                error={"status": 404, "kind": "status", "body": "not found"})
    outcome = run({"platform": "vmware"})
    assert outcome.ok, outcome.refusal
    assert estate.paths("POST") == ["architecture/items"] and estate.device_reads() == 1
    assert "vm_folder" in [one["kind"] for one in outcome.answer.extras["kinds"]]


def test_a_failed_read_elsewhere_is_a_refusal_not_an_empty_answer(estate, run, fake_ng):
    estate.architecture()
    fake_ng.add("POST", "architecture/items", body=devices_body(),
                error={"status": 500, "kind": "status", "body": "boom"})
    outcome = run({})
    assert outcome.refusal_code == "ng_error"


@pytest.mark.parametrize(("label", "said"), [("VM", "VMs"), ("Library", "Libraries"), ("Switch", "Switches"),
                                             ("Hosts", "Hosts"), ("Host (IBM i)", "Host (IBM i) objects"),
                                             ("Gateway", "Gateways")])
def test_a_kind_label_in_the_plural(label, said):
    assert about_tool.plural(label) == said
