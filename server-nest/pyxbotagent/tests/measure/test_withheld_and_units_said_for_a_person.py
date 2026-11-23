"""Withheld metrics and unconfirmed units are said in NG's own sentence for a person; raw evidence stays in the data."""

from __future__ import annotations

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import FakeNg
from pyxbotagent.tools.identity import NgMetadata, unit_evidence, unit_not_confirmed, withheld_matching

EVIDENCE = ("Not measured. The collector sets it from the drive's operation state by fixed numbers (loading 90, "
            "ready 70, unloading 80, unloaded 10, anything else 0).")
SAID = "An estimate set from the drive's state, not a measurement, so it is not offered as a metric."


def _tape(ctx, clock, withheld_row) -> NgMetadata:
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": "tape", "label": "Tape", "active": True}])
    ng.add("GET", "architecture/class/tape/hw_types", response=[{"hw_type": "ibmts4500", "label": "TS4500"}])
    ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    ng.add("GET", grain_path("tape", "ibmts4500", "drive", "metrics/withheld"), response=[withheld_row])
    ng.add("GET", grain_path("tape", "ibmts4500", "drive", "metrics"), response=[
        {"metric": "read_max", "label": "Read", "shortcut": "TB/h", "unit": "terabytes_per_hour",
         "unit_state": "needs_evidence", "unit_note": "The collector divides by 1024*1024.",
         "unit_said": "The unit of this value is not confirmed yet."}])
    return NgMetadata(NgMetadataCache(clock=clock, revision_every_s=60).view(ctx, ng))


def _read(key: str) -> MeasureRef:
    return MeasureRef(ref="m_1", measure_kind="metric", grain=Grain(platform="ibmts4500", kind="drive"), key=key,
                      unit="TB/h", label="Read", source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))


def test_a_withheld_column_is_named_by_ngs_label_and_said_in_ngs_sentence_for_a_person(ctx, clock):
    meta = _tape(ctx, clock, {"metric": "utilization_percent", "reason": EVIDENCE, "label": "Drive utilization",
                              "said": SAID})
    [found] = withheld_matching(meta, Grain(class_="tape", platform="ibmts4500", kind="drive"), "utilization")
    assert found == {"metric": "utilization_percent", "reason": EVIDENCE, "label": "Drive utilization", "said": SAID}


def test_counterexample_an_older_ng_gives_only_the_evidence(ctx, clock):
    meta = _tape(ctx, clock, {"metric": "utilization_percent", "reason": EVIDENCE})
    [found] = withheld_matching(meta, Grain(class_="tape", platform="ibmts4500", kind="drive"), "utilization")
    assert found == {"metric": "utilization_percent", "reason": EVIDENCE}


def test_an_unconfirmed_unit_is_said_in_ngs_sentence_and_its_evidence_kept_apart(ctx, clock):
    meta = _tape(ctx, clock, {"metric": "utilization_percent", "reason": EVIDENCE})
    meta.view.metrics("ibmts4500", "drive")
    said = unit_not_confirmed(meta, _read("read_max"))
    assert said == "XorMon notes on Read (TB/h): The unit of this value is not confirmed yet."
    assert "collector" not in said and "1024" not in said
    assert unit_evidence(meta, _read("read_max")) == "The collector divides by 1024*1024."

