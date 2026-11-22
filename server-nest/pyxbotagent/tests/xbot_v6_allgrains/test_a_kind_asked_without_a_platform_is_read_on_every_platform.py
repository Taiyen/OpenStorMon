"""A kind asked without a platform is read on every platform that keeps the measure, each by its own key (q21a-1)."""

from __future__ import annotations

from tests.xbot_v6_allgrains.conftest import answers, badges, call, names, ref_of, stop, table_rows

SENTENCE = "which datastores grew the most in the last 7 days?"
WEEK = {"kind": "rolling", "rolling": "lastDay", "count": 7}


def _grew(measure: str, scope: dict | None = None) -> dict:
    return {"subject": {"scope": scope or {"kind": "datastore"}}, "measure_ref": measure, "period": WEEK,
            "compare_period": {"kind": "previous"}, "ordering": {"direction": "desc", "limit": 10, "by": "change"}}


def _lab_turn(turn, sentence: str = SENTENCE, scope: dict | None = None):
    """The .40 turn 58a55be5 as Haiku sent it: an unheld ref, capabilities, the ranking by change, the draft."""
    steps = [
        call("read_metrics", _grew("m_1", scope)),
        call("capabilities", {"scope": scope or {"kind": "datastore"}, "query": "used"}),
        lambda request: call("read_metrics", _grew(ref_of(request, "capacity_used"), scope)),
        lambda request: call("compose_answer", {
            "language": "en", "claims": [{"kind": "ranking", "result_refs": [answers(request)[-1]["refs_out"][
                "result_ref"]], "top_n": 3}],
            "asked": [{"form": "ranking", "about": [], "quantity": "datastore growth", "evidence": "metric"}]}),
        call("compose_answer", {"language": "en", "claims": []}),
    ] + [stop()] * 4
    return turn(sentence, steps)


def test_the_datastores_of_both_platforms_are_ranked_together(turn, lab):
    message, _model = _lab_turn(turn)
    shown = names(table_rows(message))
    assert shown[:3] == ["datastore-a", "datastore-b", "ds-iscsi-bronze-03"]
    read = lab.bodies()[-1]
    assert read["metric"] == ["capacity_used", "disk_used"] and read["scope"] == {"kind": "datastore"}
    said = badges(message)
    assert not any("VMware were not measured" in one for one in said)
    read_as = [one for one in said if one.startswith("Read as")]
    assert len(read_as) == 1 and "on VMware" in read_as[0] and "on HPE Morpheus VME" in read_as[0]


def test_a_platform_that_keeps_no_such_measure_is_said_as_left_out(turn, lab):
    message, model = _lab_turn(turn)
    read = [one for one in answers(model.requests[-1]) if one.get("tool") == "read_metrics"][-1]
    covered = {one["platform"]: one["status"] for one in read["coverage"]["platforms"]}
    assert covered == {"morpheus": "covered", "vmware": "covered", "proxmox": "skipped"}
    assert any("Proxmox" in one and "not measured" in one for one in badges(message))
