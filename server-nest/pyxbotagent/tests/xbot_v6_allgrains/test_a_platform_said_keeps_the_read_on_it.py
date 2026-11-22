"""A platform the person names narrows the read and is never widened, whether the call carries it or not."""

from __future__ import annotations

from tests.xbot_v6_allgrains.conftest import stop, call, names, ref_of, table_rows
from tests.xbot_v6_allgrains.test_a_kind_asked_without_a_platform_is_read_on_every_platform import _lab_turn

MORPHEUS = {"kind": "datastore", "platform": "morpheus"}
MORPHEUS_NAMES = {"ds-iscsi-bronze-03", "ds-vsan-01", "ds-nfs-gold-02"}


def test_the_same_question_on_one_platform_reads_that_platform_only(turn, lab):
    message, _model = _lab_turn(turn, "which morpheus datastores grew the most in the last 7 days?", MORPHEUS)
    assert set(names(table_rows(message))) == MORPHEUS_NAMES
    assert [body["metric"] for body in lab.bodies()] == [["capacity_used"]]
    assert all(body["scope"]["platforms"] == ["morpheus"] for body in lab.bodies())


def test_a_platform_said_but_left_out_of_the_call_is_not_widened(turn, lab):
    steps = [call("capabilities", {"scope": {"kind": "datastore"}, "query": "used"}),
             lambda request: call("read_metrics", {"subject": {"scope": {"kind": "datastore"}},
                                                   "measure_ref": ref_of(request, "disk_used"),
                                                   "period": {"kind": "latest"},
                                                   "ordering": {"direction": "desc", "limit": 5}}),
             call("compose_answer", {"language": "en", "claims": []})] + [stop()] * 4
    turn("which VMware datastores use the most space?", steps)
    assert [body["metric"] for body in lab.bodies()] == [["disk_used"]]


def test_a_platform_said_is_not_widened_to_the_platform_of_the_measure_sent(turn, lab):
    message, _model = _lab_turn(turn, "which VMware datastores grew the most in the last 7 days?")
    assert all("disk_used" not in body.get("metric", []) for body in lab.bodies())
