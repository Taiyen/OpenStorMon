"""The series door reads one platform's objects: a bare kind kept on others under their own metric says so."""

from __future__ import annotations

from tests.xbot_v6_allgrains.conftest import answers, call, ref_of, stop

WEEK = {"kind": "rolling", "rolling": "lastDay", "count": 7}


def _series(turn, scope: dict) -> dict:
    steps = [call("capabilities", {"scope": scope, "query": "used"}),
             lambda request: call("read_series", {"subject": {"scope": scope},
                                                  "measure_ref": ref_of(request, "capacity_used"), "period": WEEK})
             ] + [stop()] * 4
    _message, model = turn("how did datastore usage develop over the last 7 days?", steps)
    return [one for one in answers(model.requests[-1]) if one.get("tool") == "read_series"][-1]


def test_the_platforms_keeping_the_measure_under_their_own_metric_are_said(turn, lab):
    read = _series(turn, {"kind": "datastore"})
    said = " ".join(read["notes"])
    assert "Only morpheus was read" in said and "vmware keeps" in said


def test_counterexample_a_platform_said_reads_its_series_as_before(turn, lab):
    read = _series(turn, {"kind": "datastore", "platform": "morpheus"})
    assert not any("Only morpheus was read" in one for one in read["notes"])
