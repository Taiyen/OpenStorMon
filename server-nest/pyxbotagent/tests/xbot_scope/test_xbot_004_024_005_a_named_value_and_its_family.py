"""XBOT-004 and XBOT-024: 'VMs with OS Oracle Linux', 'VMs with CentOS 8'. A text the person names without its
version or architecture names the values that begin with it ('Oracle Linux 9 (64-bit)'), never a longer number
('CentOS 80') nor a value that only shares a word ('Oracle Solaris'); a missing value is never a failing one. NG's
listing door reads eq the same way and reads each platform's own key of the property (property-filter.spec.ts);
here the narrowing and the check of a listing that kept nothing. XBOT-005: a state is judged per member, a member
without it is undecided. Every name is a placeholder."""

from __future__ import annotations

import pytest

from pyxbotagent.core.refs import Freshness, Order, Recipe, Result, Selection, SelectionOrigin, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.tools.sets import _passes, names_family

OS = {"vm-a": "Oracle Linux 9 (64-bit)", "vm-b": "Oracle Linux 8 (64-bit)", "vm-c": "oracle linux 9 (64-bit)",
      "vm-d": "Oracle Solaris 11 (64-bit)", "vm-e": "Ubuntu Linux (64-bit)", "vm-f": "Oracle Linux 90",
      "vm-g": None}


@pytest.mark.parametrize("value, wanted, met", [
    ("Oracle Linux 9 (64-bit)", "Oracle Linux", True),
    ("oracle linux 9 (64-bit)", "Oracle Linux", True),
    ("Oracle Linux 9 (64-bit)", "Oracle Linux 9", True),
    ("Oracle Linux 90", "Oracle Linux 9", False),
    ("Oracle Solaris 11 (64-bit)", "Oracle Linux", False),
    ("Ubuntu Linux (64-bit)", "Linux", False),
    ("CentOS 8 (64-bit)", "CentOS 8", True),
    ("CentOS 80", "CentOS 8", False),
    ("8 GB", "8", False),
    ("Oracle Linux", "Oracle Linux", False),  # the value itself is equality, not a family
])
def test_a_family_is_the_value_followed_by_more_words(value, wanted, met):
    assert names_family(value, wanted) is met


@pytest.mark.parametrize("wanted, passed", [
    ("Oracle Linux", {"vm-a", "vm-b", "vm-c", "vm-f"}),
    ("Oracle Linux 9", {"vm-a", "vm-c"}),
    ("Oracle Linux 9 (64-bit)", {"vm-a", "vm-c"}),
])
def test_equality_passes_the_value_and_its_family_and_a_missing_value_is_undecided(wanted, passed):
    verdicts = {item: _passes({"key": "OS", "op": "eq", "value": wanted}, value) for item, value in OS.items()}
    assert {item for item, verdict in verdicts.items() if verdict} == passed
    assert verdicts["vm-g"] is None
    others = {item for item, value in OS.items()
              if _passes({"key": "OS", "op": "neq", "value": wanted}, value)}
    assert others == set(OS) - passed - {"vm-g"}


def _set(store, ctx, ids: list[str]) -> Selection:
    result_ref, selection_ref = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "s")
    recipe = Recipe(tool="list_objects", args={"scope": {"kind": "vm"}})
    store.put_result(ctx, Result(ref=result_ref, tool="list_objects", recipe=recipe,
                                 subject=Subject(selection_ref=selection_ref), shape="rows", columns=[],
                                 row_count=len(ids), summary={}, complete=True,
                                 freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
                                 created_at=SAMPLE_NOW_MS),
                     {"rows": [{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm"} for one in ids]})
    selection = Selection(ref=selection_ref, recipe=recipe, item_ids=ids, complete=True, total_count=len(ids),
                          order=Order(by="name", direction="asc", label="by name"),
                          origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result_ref,
                          created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, selection)
    return selection


def _values(fake_ng, key: str, values: dict[str, str | None], platform: str = "vmware") -> None:
    rows = [{"item_id": one, "label": one, "hw_type": platform, "subsystem": "vm", "parent": "p",
             "configuration": ({key: {"value": value, "raw": value, "type": "string", "label": "OS"}}
                               if value is not None else {})} for one, value in values.items()]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": list(values), "typed": True, "properties": [key]},
                response=rows)


def test_a_narrowing_by_a_named_os_keeps_its_family_and_says_so(store, ctx, fake_ng, at):
    selection = _set(store, ctx, list(OS))
    _values(fake_ng, "OS", OS)
    outcome = call_tool("narrow_selection", at("show me all VM with OS Oracle Linux"), store, fake_ng,
                        {"selection_ref": selection.ref, "conditions": [{"key": "OS", "op": "eq",
                                                                         "value": "Oracle Linux"}]})
    answer = outcome.answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-a", "vm-b", "vm-c", "vm-f"]
    assert answer.summary["undecided"] == 1 and answer.summary["dropped"] == 2
    assert answer.summary["set_note"].startswith("OS 'Oracle Linux' was read as every value that begins with it")
    assert "values_not_carried" not in answer.summary


def test_a_listing_ng_kept_nothing_of_is_no_none_passed_while_the_family_is_there(run, meta, estate, fake_ng):
    # the .40 call of XBOT-004 against an NG that still reads eq whole: nothing listed, the family is there
    body = {"subject": {"subsystem": "vm", "hw_type": "vmware"},
            "conditions": [{"key": "OS", "op": "eq", "value": "Oracle Linux"}], "page": 1, "limit": 1000}
    fake_ng.add("POST", "architecture/items", body=body, response={"count": 0, "page": 1, "limit": 1000, "items": []})
    fake_ng.add("POST", "exporter/configuration",
                body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "typed": True, "properties": ["OS"]},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm",
                           "configuration": {"OS": {"value": value, "raw": value, "type": "string", "label": "OS"}}}
                          for one, value in OS.items() if value is not None])
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"},
                                  "conditions": [{"key": "OS", "op": "eq", "value": "Oracle Linux"}]},
                 sentence="show me all VM with OS Oracle Linux").answer
    assert "judged" not in answer.summary
    assert any("the two reads disagree" in note for note in answer.notes)


@pytest.mark.parametrize("key, platform, off, on", [("powerState", "vmware", "poweredOff", "poweredOn"),
                                                     ("power_state", "xenserver", "halted", "running")])
def test_a_state_is_judged_per_member_and_a_member_without_it_is_undecided(store, ctx, fake_ng, at, key, platform,
                                                                           off, on):
    states = {"vm-1": off, "vm-2": on, "vm-3": "suspended", "vm-4": None}
    selection = _set(store, ctx, list(states))
    _values(fake_ng, key, states, platform)
    answer = call_tool("narrow_selection", at("show me all powered off vms"), store, fake_ng,
                       {"selection_ref": selection.ref,
                        "conditions": [{"key": key, "op": "eq", "value": off}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-1"]
    assert answer.summary["undecided"] == 1 and answer.summary["dropped"] == 2


def _row(item_id: str, platform: str = "vmware", **config: tuple[str, str]) -> dict:
    return {"item_id": item_id, "label": item_id, "hw_type": platform, "subsystem": "vm",
            "configuration": {key: {"value": value, "raw": value, "type": "string", "label": label}
                              for key, (label, value) in config.items()}}


def _listed_nothing(fake_ng, ctx, store, clock, cond: dict, rows: list[dict], platform: str = "vmware"):
    """A listing NG kept nothing of, with the values of the condition's key for the objects of its scope."""
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.testing import tool_ctx

    subject = {"subsystem": "vm", "hw_type": platform}
    fake_ng.add("POST", "architecture/items", body={"subject": subject, "conditions": [cond], "page": 1,
                                                    "limit": 1000},
                response={"count": 0, "page": 1, "limit": 1000, "items": []})
    fake_ng.add("POST", "exporter/configuration", body={"subject": subject, "typed": True,
                                                        "properties": [cond["key"]]}, response=rows)
    return call_tool("list_objects", tool_ctx(call=ctx, sentence="show mee all powered off vms",
                                              catalog=load_catalog(None), clock=clock), store, fake_ng,
                     {"scope": {"platform": platform, "kind": "vm"}, "conditions": [cond]})


POWER = {"vm-0": "poweredOff", "vm-1": "poweredOn", "vm-2": "poweredOn"}


def test_xbot_005_a_state_most_vms_keep_under_another_key_is_refused_with_what_ng_keeps_there(meta, fake_ng, ctx,
                                                                                            store, clock):
    # live 11 Oct: "show mee all powered off vms" listed with key 'state', which 41 of 319 VMs keep; the other 278
    # keep power_state and were said "could not be checked", while 24 of them are powered off
    cond = {"key": "state", "op": "eq", "value": "powered off"}
    # as on .40, VMware keeps the power state under two keys, one of them unlabelled: said once, by its label
    fake_ng.add("POST", "exporter/configuration", body={"uuids": list(POWER), "typed": True,
                                                        "properties": ["powerState", "power_state"]},
                response=[_row(one, power_state=("", value), powerState=("Power State", value))
                          for one, value in POWER.items()])
    outcome = _listed_nothing(fake_ng, ctx, store, clock, cond, [_row(one) for one in POWER])
    assert not outcome.ok and outcome.refusal_code == "malformed_request", outcome.to_json()
    assert outcome.refusal.message == ("3 of the 3 objects keep no state; NG keeps for them Power State on VMware VM: "
                                       "poweredOn (2), poweredOff (1)."), outcome.refusal.message
    detail = outcome.refusal.detail
    assert sorted(one["key"] for one in detail["state_kept_elsewhere"]) == ["powerState", "power_state"]
    assert all(one["values"] == {"poweredOn": 2, "poweredOff": 1} and (one["platform"], one["kind"]) == ("vmware", "vm")
               for one in detail["state_kept_elsewhere"])
    # NG's keys and values are the facts; which of them holds what the person asked is the model's to send
    assert "narrow_selection" in detail["next_step"] and "power_state" not in detail["next_step"]


def test_a_state_a_few_objects_keep_under_another_key_is_a_note_beside_the_judgement(meta, fake_ng, ctx, store,
                                                                                    clock):
    # a right key one template lacks: the objects that keep it are judged, the others' own key is only said
    cond = {"key": "power_state", "op": "eq", "value": "poweredOff"}
    rows = [_row("vm-0", power_state=("Power State", "poweredOn")),
            _row("vm-1", power_state=("Power State", "poweredOn")), _row("vm-2")]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-2"], "typed": True,
                                                        "properties": ["powerState"]},
                response=[_row("vm-2", powerState=("Power State", "poweredOff"))])
    outcome = _listed_nothing(fake_ng, ctx, store, clock, cond, rows)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["judged"]["asked"] == 3
    # the other key NG labels alike is said with its key, so the two are told apart
    assert ("1 of the 3 objects keeps no Power State; NG keeps for them Power State (powerState) on VMware VM: "
            "poweredOff (1)." in outcome.answer.notes), outcome.answer.notes


def test_a_key_most_objects_keep_is_judged_as_sent_whatever_the_others_keep(meta, fake_ng, ctx, store, clock):
    # tools status over VMs that mostly keep it: a word that is also a power state of the others never trades keys
    cond = {"key": "toolsStatus", "op": "eq", "value": "stopped"}
    rows = [_row("vm-0", toolsStatus=("Tools Status", "guestToolsRunning")),
            _row("vm-1", toolsStatus=("Tools Status", "guestToolsRunning")), _row("vm-2")]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-2"], "typed": True,
                                                        "properties": ["powerState", "power_state"]},
                response=[_row("vm-2", power_state=("Power State", "poweredOff"))])
    outcome = _listed_nothing(fake_ng, ctx, store, clock, cond, rows)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["judged"] == {"asked": 3, "not_passed": 2, "undecided": 1, "set_size": 3}
    assert ("1 of the 3 objects keeps no Tools Status; NG keeps for them Power State on VMware VM: poweredOff (1)."
            in outcome.answer.notes), outcome.answer.notes


def test_a_word_written_otherwise_is_put_right_before_any_other_key_is_read(meta, fake_ng, ctx, store, clock):
    # 'powered off' on power_state is NG's poweredOff: the call is put right, no other key is looked at
    cond = {"key": "power_state", "op": "eq", "value": "powered off"}
    rows = [_row(one, power_state=("Power State", value)) for one, value in POWER.items()] + [_row("vm-3")]
    outcome = _listed_nothing(fake_ng, ctx, store, clock, cond, rows)
    assert not outcome.ok and outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    assert "state_kept_elsewhere" not in outcome.refusal.detail
    assert outcome.refusal.detail["retry_with"]["conditions"][0]["value"] == "poweredOff", outcome.refusal.detail


def test_a_platform_whose_objects_keep_the_state_under_another_key_is_said_beside_those_that_passed(meta, fake_ng,
                                                                                                  ctx, clock):
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.testing import tool_ctx
    from pyxbotagent.tools.identity import _none_passed_on

    cond = {"key": "state", "op": "eq", "value": "powered off"}
    fake_ng.add("POST", "exporter/configuration", body={"subject": {"subsystem": "vm", "hw_type": "vmware"},
                                                        "typed": True, "properties": ["state"]},
                response=[_row(one) for one in POWER])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": list(POWER), "typed": True,
                                                        "properties": ["powerState", "power_state"]},
                response=[_row(one, power_state=("Power State", value)) for one, value in POWER.items()])
    notes: list[str] = []
    said = _none_passed_on(tool_ctx(call=ctx, catalog=load_catalog(None), clock=clock), fake_ng, meta,
                           {"subsystem": "vm"}, ["vmware"], [cond], notes)
    assert said == ("On VMware: 3 of the 3 objects keep no state; NG keeps for them Power State on VMware VM: "
                    "poweredOn (2), poweredOff (1)."), said


def test_the_objects_that_keep_the_key_sent_are_said_beside_the_others_keys(meta, fake_ng, ctx, clock):
    # review 11 Oct: 'toolsStatus is running' over VMs most of which keep no tools status - what the VMware VMs hold
    # stays said, so "NG keeps no such value" is never told of them; a VM NG keeps no state of at all is not counted
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.core.errors import Refusal
    from pyxbotagent.testing import tool_ctx
    from pyxbotagent.tools.identity import _nothing_passed

    cond = {"key": "toolsStatus", "op": "eq", "value": "running"}
    vms = [_row("vm-0", toolsStatus=("Tools Status", "guestToolsRunning")),
           _row("vm-1", toolsStatus=("Tools Status", "guestToolsRunning"))]
    nutanix = [{**_row(one, "nutanix")} for one in ("nx-0", "nx-1", "nx-2")]
    fake_ng.add("POST", "exporter/configuration", body={"subject": {"subsystem": "vm"}, "typed": True,
                                                        "properties": ["toolsStatus"]}, response=vms + nutanix)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["nx-0", "nx-1", "nx-2"], "typed": True,
                                                        "properties": ["power_state"]},
                response=[_row("nx-0", "nutanix", power_state=("Power State", "on")),
                          _row("nx-1", "nutanix", power_state=("Power State", "off")), _row("nx-2", "nutanix")])
    with pytest.raises(Refusal) as refused:
        _nothing_passed(tool_ctx(call=ctx, catalog=load_catalog(None), clock=clock), fake_ng, [{"subsystem": "vm"}],
                        [cond], [])
    assert refused.value.code == "malformed_request"
    assert refused.value.message == (
        "No object has Tools Status 'running'; the values they have are guestToolsRunning (2). 3 of the 5 objects "
        "keep no Tools Status; NG keeps for 2 of them Power State on Nutanix VM: on (1), off (1)."
    ), refused.value.message
    assert refused.value.detail["values_recorded"] == [{"value": "guestToolsRunning", "members": 2}]
    # the value sent again is the one of values_recorded the person's words name, never any value held there
    assert "values_recorded that the person's own words name" in refused.value.detail["next_step"]


def _judged(fake_ng, ctx, clock, conds: list[dict], rows: list[dict]):
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.testing import tool_ctx
    from pyxbotagent.tools.identity import _nothing_passed

    fake_ng.add("POST", "exporter/configuration", body={"subject": {"subsystem": "vm", "hw_type": "vmware"},
                                                        "typed": True, "properties": [one["key"] for one in conds]},
                response=rows)
    return _nothing_passed(tool_ctx(call=ctx, catalog=load_catalog(None), clock=clock), fake_ng,
                           [{"subsystem": "vm", "hw_type": "vmware"}], conds, [])


def test_objects_another_condition_fails_are_none_passed_whatever_state_key_they_keep(meta, fake_ng, ctx, clock):
    # review 11 Oct: 'powered off Windows VMs' where no VM runs Windows is a whole "none passed"; their power state
    # is never looked up (no read of it is recorded) nor offered as the key to narrow by
    conds = [{"key": "state", "op": "eq", "value": "powered off"}, {"key": "OS", "op": "eq", "value": "Windows"}]
    rows = [_row(one, OS=("OS", "Ubuntu Linux (64-bit)")) for one in POWER]
    judged = _judged(fake_ng, ctx, clock, conds, rows)
    assert (judged.asked, judged.failed) == (3, 3)


def test_only_the_objects_no_other_condition_rules_out_are_said_beside_their_state_key(meta, fake_ng, ctx, clock):
    from pyxbotagent.core.errors import Refusal

    conds = [{"key": "state", "op": "eq", "value": "powered off"}, {"key": "OS", "op": "eq", "value": "Windows"}]
    rows = [_row("vm-0", OS=("OS", "Windows Server 2019")), _row("vm-1", OS=("OS", "Windows Server 2022")),
            _row("vm-2", OS=("OS", "Ubuntu Linux (64-bit)"))]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-0", "vm-1"], "typed": True,
                                                        "properties": ["powerState", "power_state"]},
                response=[_row("vm-0", power_state=("Power State", "poweredOff")),
                          _row("vm-1", power_state=("Power State", "poweredOn"))])
    with pytest.raises(Refusal) as refused:
        _judged(fake_ng, ctx, clock, conds, rows)
    assert refused.value.message.endswith(
        "2 of the 2 objects no other condition rules out keep no state; NG keeps for them Power State on VMware VM: "
        "poweredOff (1), poweredOn (1)."), refused.value.message


def _platform_rows(fake_ng, platform: str, rows: list[dict]) -> None:
    """NG's configuration of one platform's VMs for the key 'os', as NG answers it: a row per object, 200."""
    fake_ng.add("POST", "exporter/configuration", body={"subject": {"subsystem": "vm", "hw_type": platform},
                                                        "typed": True, "properties": ["os"]}, response=rows)


def _judged_elsewhere(fake_ng, ctx, clock, meta, platforms: list[str], notes: list[str]) -> str | None:
    from pyxbotagent.catalog import load_catalog
    from pyxbotagent.testing import tool_ctx
    from pyxbotagent.tools.identity import _none_passed_on

    cond = {"key": "os", "op": "contains", "value": "Oracle Linux"}
    return _none_passed_on(tool_ctx(call=ctx, catalog=load_catalog(None), clock=clock), fake_ng, meta,
                           {"subsystem": "vm"}, platforms, [cond], notes)


def test_a_platform_whose_objects_keep_no_condition_key_is_said_and_its_properties_told(meta, fake_ng, ctx, clock):
    # live 11 Oct: "VMs with OS Oracle Linux" listed 23 VMware VMs; OracleVM keeps the OS as os_type, NG answered
    # its VMs with no 'os' at all and they were left out unsaid. They are said, and the model is told what NG
    # lists for those VMs.
    _platform_rows(fake_ng, "xenserver", [_row(one, "xenserver") for one in ("x-1", "x-2")])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/xenserver/subsystem/vm/properties",
                params={"typed": True}, response=[{"property_name": "os_type", "label": "Operating system",
                                                   "type": "string"}])
    notes: list[str] = []
    said = _judged_elsewhere(fake_ng, ctx, clock, meta, ["xenserver"], notes)
    assert said == "NG keeps no os for the VMs of XenServer, so they were not checked.", said
    assert any(note.startswith("On XenServer: NG lists these properties for its vm objects: Operating system "
                               "(os_type).") for note in notes), notes


def test_a_platform_some_of_whose_objects_keep_no_value_says_both(meta, fake_ng, ctx, clock):
    _platform_rows(fake_ng, "xenserver", [_row("x-1", "xenserver", os=("OS", "Ubuntu 22.04")),
                                          _row("x-2", "xenserver")])
    said = _judged_elsewhere(fake_ng, ctx, clock, meta, ["xenserver"], [])
    assert said == ('On XenServer, none of the 1 objects compared matched "OS contains Oracle Linux"; 1 more could '
                    "not be compared."), said


def test_the_platforms_past_the_ones_judged_one_by_one_are_named(meta, fake_ng, ctx, clock):
    from pyxbotagent.tools.identity import MAX_OTHER_PLATFORMS

    judged = [f"p-{n}" for n in range(MAX_OTHER_PLATFORMS)]
    for one in judged:
        _platform_rows(fake_ng, one, [_row(f"{one}-1", one, os=("OS", "Ubuntu 22.04"))])
    said = _judged_elsewhere(fake_ng, ctx, clock, meta, [*judged, "nutanix"], [])
    assert said.endswith("On Nutanix, NG's listing kept none; whether any passes was not checked."), said


def test_counterexample_a_platform_ng_does_not_answer_is_no_key_not_kept(meta, fake_ng, ctx, clock):
    fake_ng.add("POST", "exporter/configuration", body={"subject": {"subsystem": "vm", "hw_type": "xenserver"},
                                                        "typed": True, "properties": ["os"]},
                error={"status": 500, "body": {"statusCode": 500, "error": "Internal server error"}})
    notes: list[str] = []
    said = _judged_elsewhere(fake_ng, ctx, clock, meta, ["xenserver"], notes)
    assert said is None and any("could not be read" in note for note in notes), (said, notes)


def test_counterexample_a_platform_with_no_object_is_no_key_not_kept(meta, fake_ng, ctx, clock):
    # no row and no member: nothing there to be said as not checked
    _platform_rows(fake_ng, "xenserver", [])
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm", "hw_type": "xenserver"},
                                                    "count": True}, response={"count": 0})
    assert _judged_elsewhere(fake_ng, ctx, clock, meta, ["xenserver"], []) is None
