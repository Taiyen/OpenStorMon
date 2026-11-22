"""When NG's advisor itself refuses a platform and kind, the person reads NG's labels in plain words; NG's own reply
goes to the assistant and the log, and the assistant is told what else answers."""

from __future__ import annotations

from pyxbotagent.compose.plain import program_words
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, state

STORAGE = [{"class": "storage", "label": "Storage", "active": True}]
NG_SAID = "hw_type compellent is not supported by the advisor for subsystem pool"


def _labels(fake_ng, ctx, clock, platform: str, platform_label: str, kind: str, kind_label: str) -> None:
    fake_ng.add("GET", "architecture/classes", response=STORAGE)
    fake_ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": platform, "label": platform_label}])
    fake_ng.add("GET", f"architecture/class/storage/hw_type/{platform}/subsystems",
                response=[{"subsystem": kind, "label": kind_label}])
    # an earlier read of this turn already holds NG's labels (the advisor itself never asks for them)
    meta = identity.ng_metadata(tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), fake_ng)
    assert meta.view.kind_label(platform, kind) == kind_label


def _refused(run, fake_ng, put_object, platform: str, kind: str, item_id: str):
    ref = put_object(item_id, "array_total", platform=platform, kind=kind)
    fake_ng.add("POST", "advisor", body={"hw_type": platform, "kind": kind, "window": "week", "item_ids": [item_id]},
                error={"status": 400, "body": NG_SAID})
    outcome = run("advisor", {"subject": {"object_ref": ref}})
    assert outcome.refusal_code == "unsupported"
    return outcome.refusal


def test_ngs_advisor_refusing_compellent_pools_is_said_in_ngs_labels(run, fake_ng, put_object, ctx, clock):
    _labels(fake_ng, ctx, clock, "compellent", "Dell Compellent", "pool", "Pool")
    refusal = _refused(run, fake_ng, put_object, "compellent", "pool", "cp-1")
    assert refusal.message == "NG gives no sizing advice for Dell Compellent Pools."
    assert refusal.detail["ng_said"] == NG_SAID
    assert "hw_type" not in refusal.message and "compellent pool" not in refusal.message
    assert not program_words(refusal.message)
    # what else answers is told to the assistant, never to the person
    step = refusal.detail["next_step"]
    assert "capacity_forecast" in step and "capacity_forecast" not in refusal.message
    assert step.startswith(state.ADVISOR_NEXT_STEP)


def test_a_kind_whose_label_names_its_platform_is_not_said_twice(run, fake_ng, put_object, ctx, clock):
    _labels(fake_ng, ctx, clock, "netapp", "NetApp", "pool", "NetApp Aggregate")
    refusal = _refused(run, fake_ng, put_object, "netapp", "pool", "na-1")
    assert refusal.message == "NG gives no sizing advice for NetApp Aggregates."


def test_without_ngs_labels_no_key_is_said(run, fake_ng, put_object):
    refusal = _refused(run, fake_ng, put_object, "compellent", "pool", "cp-1")
    assert refusal.message == "NG gives no sizing advice for these objects."
    assert refusal.detail["ng_said"] == NG_SAID and refusal.detail["platform"] == "compellent"
