"""A connection NG lists as switched off is said so, with its last data; when that data came after the window read
began (SIM - cohesity on the lab, 5 Oct: switched off and ignored in NG, data every minute), the switch is never said
as the reason the window holds nothing."""

from __future__ import annotations

from pyxbotagent.compose.collection import why_sentence
from pyxbotagent.compose.sentences import moment
from pyxbotagent.tools.collection import _collection_of

NOW = 1_791_159_256_668
MINUTE, HOUR, DAY = 60_000, 3_600_000, 86_400_000


def _row(last_success: int | None, *, connection: str = "SIM - cohesity") -> dict:
    state = {"status": "ok", "updated_at": NOW - 34 * DAY, "reason": None}
    return {"asked_item_ids": ["coh-1"],
            "connection": {"hostcfg_id": "coh-1", "label": connection, "hw_type": "cohesity",
                           "hw_type_label": "Cohesity", "enabled": False, "ignored": True, "ignore_reason": None},
            "recorded_for": None, "devices": [{"item_id": "coh-1", "label": "SIM - cohesity"}],
            "state": {"connection": state, "data": state}, "last_success_at": last_success, "runs": None,
            "events": [], "events_total": 0}


def _said(one, name: str = "SIM - cohesity") -> str | None:
    return why_sentence({"item_id": "coh-1", "name": name, **one.to_json()}, "UTC", "Capacity logical Usage")


def test_data_that_came_after_the_window_began_is_said_beside_the_switch_never_as_its_reason():
    last = NOW - 9 * MINUTE
    one = _collection_of(_row(last), NOW - HOUR, NOW)
    assert (one.situation, one.came_since_start) == ("switched_off", True)
    assert _said(one) == (f"NG lists the connection SIM - cohesity as switched off, and its last data came on "
                          f"{moment(last, 'UTC')}.")
    # review of 5 Oct: a window long past and a connection switched off since; still both facts, both true
    assert _collection_of(_row(NOW - 3 * DAY), NOW - 31 * DAY, NOW - 30 * DAY).came_since_start


def test_an_object_collected_by_the_connection_keeps_the_connection_and_the_object_named():
    one = _collection_of(_row(NOW - 2 * MINUTE, connection="SIM - cohesity"), NOW - HOUR, NOW)
    assert _said(one, "cohesity-cluster-01").startswith(
        "NG lists the connection SIM - cohesity that collects cohesity-cluster-01 as switched off, and its last data ")


def test_counterexample_data_that_stopped_before_the_window_keeps_the_switch_as_said():
    for last in (NOW - HOUR - MINUTE, NOW - 62 * DAY, None):
        one = _collection_of(_row(last), NOW - HOUR, NOW)
        assert (one.situation, one.came_since_start) == ("switched_off", False), last
        assert _said(one).startswith("The connection SIM - cohesity is switched off in NG.")
    assert "The last data came on " + moment(NOW - 62 * DAY, "UTC") in _said(
        _collection_of(_row(NOW - 62 * DAY), NOW - HOUR, NOW))


def test_counterexample_without_a_window_nothing_is_weighed():
    assert not _collection_of(_row(NOW - MINUTE)).came_since_start


def test_the_measures_own_samples_are_said_beside_a_switched_off_connection_whose_data_came():
    # live 5 Oct: with the state alone the model went to read the collection state and answered only that
    last = NOW - 9 * MINUTE
    fact = {"item_id": "coh-1", "name": "SIM - cohesity", **_collection_of(_row(last), NOW - HOUR, NOW).to_json(),
            "looked_back_days": 31, "looked_back_to": NOW, "newest_sample_at": None}
    said = why_sentence(fact, "UTC", "Capacity logical Usage")
    assert said.endswith(f"NG holds no sample of Capacity logical Usage for SIM - cohesity in the 31 days up to "
                         f"{moment(NOW, 'UTC')}."), said
    fact["newest_sample_at"] = NOW - 3 * DAY
    assert why_sentence(fact, "UTC", "Capacity logical Usage").endswith(
        f"The newest sample of Capacity logical Usage for SIM - cohesity is from {moment(NOW - 3 * DAY, 'UTC')}.")
