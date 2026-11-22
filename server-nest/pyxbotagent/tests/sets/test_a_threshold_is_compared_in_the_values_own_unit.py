"""Live 11 Oct: "datastores with less than 2 TB free" narrowed ds_freeSpace (NG's unit "bytes") by a threshold in
"B" and left all 16 undecided. A threshold is put into the values' own unit by the one unit table; a unit that
converts to none of them is refused, never left as members without a value."""

from __future__ import annotations

import pytest

TIB = 2 ** 40
IDS = ["ds-1", "ds-2", "ds-3"]
FREE = {"ds-1": 6 * TIB, "ds-2": 1.5 * TIB, "ds-3": 12 * TIB}


def _datastores(fake_ng, values=FREE, unit="bytes"):
    rows = [{"item_id": one, "label": f"vmfs-{one}", "hw_type": "vmware", "subsystem": "datastore",
             "configuration": {"ds_freeSpace": {"raw": str(values[one]), "value": values[one], "unit": unit,
                                                "type": "number", "label": "Free"}}} for one in IDS]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["ds_freeSpace"]},
                response=rows)


@pytest.mark.parametrize("threshold", [{"value": 2, "unit": "TB"}, {"value": 2 * TIB, "unit": "B"},
                                       {"value": 2 * TIB, "unit": "bytes"}, {"value": 2 * TIB}])
def test_a_threshold_in_a_unit_of_the_same_kind_is_compared(call, make_set, fake_ng, threshold):
    sel, _ = make_set(IDS)
    _datastores(fake_ng)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "lt", **threshold}]}).answer
    assert [row["name"] for row in answer.rows] == ["vmfs-ds-2"]
    assert answer.extras["undecided"] == 0 and answer.extras["dropped"] == 2


def test_none_below_the_threshold_is_none_passed_not_undecided(call, make_set, fake_ng):
    sel, _ = make_set(IDS)
    _datastores(fake_ng, values={one: 5 * TIB for one in IDS})
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "lt", "value": 2, "unit": "TB"}]}).answer
    assert answer.rows == [] and answer.extras["undecided"] == 0 and answer.narrowed.outside == 3


def test_a_unit_of_another_kind_is_refused_with_the_values_own_unit(call, make_set, fake_ng):
    sel, _ = make_set(IDS)
    _datastores(fake_ng)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "lt", "value": 20, "unit": "%"}]})
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    said = outcome.refusal.message
    assert "'%'" in said and "converts to B, the unit NG keeps Free in" in said, said


def test_megabytes_against_gigabytes_are_compared_not_left_undecided(call, make_set, fake_ng):
    sel, _ = make_set(IDS)
    _datastores(fake_ng, values={one: 4096 for one in IDS}, unit="megabytes")
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "gt", "value": 8, "unit": "GB"}]}).answer
    assert answer.rows == [] and answer.extras["undecided"] == 0 and answer.narrowed.outside == 3


@pytest.mark.parametrize("stored,asked", [("GB", "gb"), ("cores", "Cores")])
def test_a_unit_spelled_otherwise_only_in_its_case_is_ngs_own(call, make_set, fake_ng, stored, asked):
    sel, _ = make_set(IDS)
    _datastores(fake_ng, values={"ds-1": 4, "ds-2": 9, "ds-3": 1}, unit=stored)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "gt", "value": 3, "unit": asked}]}).answer
    assert [row["name"] for row in answer.rows] == ["vmfs-ds-1", "vmfs-ds-2"] and answer.extras["undecided"] == 0


def test_a_count_of_a_narrowing_every_member_passed_says_what_they_were_judged_by(call, make_set, fake_ng, ctx, store,
                                                                                    clock):
    # live 11 Oct: the model sent 2147483648 GiB for "2 TB"; all 16 passed and the answer said "16 VMware Datastores."
    from pyxbotagent.compose.base import ComposeEnv
    from pyxbotagent.compose.claims import compose_answer
    from pyxbotagent.testing import StaticCatalog

    sel, _ = make_set(IDS)
    _datastores(fake_ng)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "ds_freeSpace", "op": "lt", "value": 2147483648, "unit": "GiB"}]}).answer
    ref = answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    [part] = compose_answer([{"kind": "count", "result_refs": [ref]}], env).parts
    assert 'matching "Free below 2147483648 GiB"' in part.claim["text"], part.claim["text"]
