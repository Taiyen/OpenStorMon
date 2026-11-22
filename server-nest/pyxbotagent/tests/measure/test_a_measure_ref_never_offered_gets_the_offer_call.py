"""A measure ref the thread does not hold (m_1 sent before any offer made one) is refused with the capabilities call
that offers the measures of what the call reads; a measure ref an earlier turn of the thread was offered stays held
and is read as it is."""

from __future__ import annotations

from tests.measure.test_measure import PROPS, call, put_object

LATEST = {"kind": "latest"}
VMS = {"kind": "vm", "platform": "vmware"}


def test_a_metric_ref_nothing_offered_is_answered_with_the_offer_for_the_scope(store, fake_ng, tctx):
    refused = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": VMS}, "measure_ref": "m_1",
                                                          "period": LATEST})
    assert refused.refusal_code == "unknown_ref"
    assert refused.refusal.detail["next_reads"] == [{"tool": "capabilities", "arguments": {"scope": VMS}}]
    assert "never offered" in refused.refusal.detail["next_step"]


def test_a_property_ref_nothing_offered_is_answered_with_the_offer_for_the_object(store, ctx, fake_ng, tctx):
    obj = put_object(store, ctx, "vm-1", "app01")
    refused = call("read_properties", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "property_refs": ["p_7"]})
    assert refused.refusal_code == "unknown_ref"
    assert refused.refusal.detail["next_reads"] == [{"tool": "capabilities", "arguments": {"object_ref": obj}}]


def test_counterexample_a_property_ref_an_earlier_turn_was_offered_is_read(store, ctx, fake_ng, tctx):
    from pyxbotagent.core.model import Grain
    from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

    obj = put_object(store, ctx, "vm-1", "app01")
    held = MeasureRef(ref=store.allocate_ref(ctx, "p"), measure_kind="property", grain=Grain(platform="vmware",
                      kind="vm"), key="os", label="Guest OS", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, held)
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=PROPS)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-1"], "typed": True, "properties": ["os"]},
                response=[{"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm",
                           "parent": None, "configuration": {"os": {"value": "Linux", "raw": "Linux",
                                                                    "type": "text", "label": "Guest OS"}}}])
    outcome = call("read_properties", tctx, store, fake_ng, {"subject": {"object_ref": obj},
                                                             "property_refs": [held.ref]})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.rows[0]["properties"] == {"os": "Linux"}


def test_counterexample_an_object_ref_nothing_made_keeps_its_plain_refusal(store, fake_ng, tctx):
    refused = call("read_properties", tctx, store, fake_ng, {"subject": {"object_ref": "o_9"}})
    assert refused.refusal_code == "unknown_ref" and "next_reads" not in (refused.refusal.detail or {})
