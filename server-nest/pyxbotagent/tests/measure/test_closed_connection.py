"""A read NG closes without answering (worker crash, dropped keep-alive) is retried once, unchanged; closed twice, it
is refused as that, not as an unreachable address or empty answer. Every other error stands as it came."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.deadline import NgCallNotSent
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.core.model import Grain
from pyxbotagent.ngclient.errors import NgHttpError
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.identity import NgClosedWithoutAnswer, ReadingNg, reading
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

HOUR_MS = 3_600_000
AGGREGATE = "exporter/timeseries/aggregate"
CLOSED = {"kind": "connection", "body": "RemoteProtocolError"}


class ScriptedNg:
    """An NG double that answers each call with the next outcome of a script: a value, or an error to raise."""

    def __init__(self, *outcomes):
        self.outcomes = list(outcomes)
        self.sent = []

    def get(self, path, params=None, *, timeout_s=None):
        return self._next("GET", path, params)

    def post(self, path, body=None, *, timeout_s=None):
        return self._next("POST", path, body)

    def take_calls(self):
        return []

    def _next(self, method, path, payload):
        self.sent.append((method, path, payload))
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome


def closed(path=AGGREGATE):
    return NgHttpError(None, path, "connection", "RemoteProtocolError", ms=100)


def test_a_read_closed_without_answer_is_asked_once_more_unchanged():
    inner = ScriptedNg(closed(), {"items": []})
    body = {"scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2", "vm-3"]}}

    assert ReadingNg(inner).post(AGGREGATE, body) == {"items": []}
    assert inner.sent == [("POST", AGGREGATE, body), ("POST", AGGREGATE, body)]


def test_closed_twice_is_refused_as_ng_closing_the_connection_not_as_an_unreachable_address():
    inner = ScriptedNg(closed(), closed())

    with pytest.raises(NgClosedWithoutAnswer) as failed:
        ReadingNg(inner).post(AGGREGATE, {})

    refusal = failed.value.refusal(asked_ids=["vm-1"])
    assert len(inner.sent) == 2
    assert refusal.code == "ng_error"
    assert refusal.message.startswith(f"NG closed the connection without answering on {AGGREGATE}, also when asked "
                                      "a second time.")
    assert "not an empty answer" in refusal.message and "(connection)" not in refusal.message
    assert refusal.detail == {"status": None, "path": AGGREGATE, "kind": "connection", "closed_without_answer": True,
                              "tries": 2}


@pytest.mark.parametrize("error", [
    NgHttpError(502, AGGREGATE, "status", "Bad Gateway"),
    NgHttpError(403, AGGREGATE, "status", "Item not visible"),
    NgHttpError(None, AGGREGATE, "timeout", "no whole answer within 40 s"),
    NgHttpError(201, AGGREGATE, "incomplete", "RemoteProtocolError"),
    # the connection never opened: the HTTP client already tried it once more, and it is an address problem
    NgHttpError(None, AGGREGATE, "connection", "ConnectError", not_sent=True),
    NgCallNotSent(AGGREGATE, 0.5),
], ids=["gateway", "no-access", "timeout", "broke-after-status", "never-opened", "no-time-left"])
def test_every_other_failure_stands_as_it_came_and_is_not_asked_again(error):
    inner = ScriptedNg(error, {"items": []})

    with pytest.raises(NgError) as failed:
        ReadingNg(inner).post(AGGREGATE, {})

    assert failed.value is error and len(inner.sent) == 1


def test_closed_with_no_time_left_to_ask_again_says_so():
    inner = ScriptedNg(closed(), NgCallNotSent(AGGREGATE, 0.5))

    with pytest.raises(NgClosedWithoutAnswer) as failed:
        ReadingNg(inner).get(AGGREGATE)

    refusal = failed.value.refusal()
    assert "and the turn had no time left to ask again" in refusal.message and refusal.detail["tries"] == 1


def test_closed_and_then_another_failure_answers_the_later_failure():
    later = NgHttpError(503, AGGREGATE, "status", "Service Unavailable")
    inner = ScriptedNg(closed(), later)

    with pytest.raises(NgError) as failed:
        ReadingNg(inner).post(AGGREGATE, {})

    assert failed.value is later and len(inner.sent) == 2


def test_a_tool_that_runs_another_tool_never_asks_a_third_time():
    inner = ScriptedNg()
    once = reading(inner)
    assert reading(once) is once and reading(None) is None
    assert once.inner is inner


def test_every_tool_of_identity_measurement_and_sets_reads_through_the_rule():
    load_tool_modules()
    modules = {"pyxbotagent.tools.identity", "pyxbotagent.tools.measure", "pyxbotagent.tools.sets"}
    ours = {name: REGISTRY.get(name).fn for name in REGISTRY.names()
            if REGISTRY.get(name).fn.__module__ in modules}
    assert {"search_objects", "list_objects", "read_metrics", "distribution", "read_properties",
            "narrow_selection", "reload_result"} <= set(ours)
    assert [name for name, fn in ours.items() if not getattr(fn, "reads_ng", False)] == []


def put_measure(store, ctx):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform="vmware", kind="vm"), key="cpu_percent", unit="%", label="CPU",
                     direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def call(name, tctx, store, ng, args):
    outcome = REGISTRY.call(name, tctx, store, ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_a_ranking_over_a_whole_kind_answers_when_the_second_try_is_answered(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}}
    answer = {"metadata": {"total": 2, "returned": 2, "interval": 1, "metric": ["cpu_percent"],
                           "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": 5}],
                           "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
              "items": [{"item_id": f"vm-{n}", "label": f"app0{n}", "hw_type": "vmware", "subsystem": "vm",
                         "parent": "cluster-a", "contributed_key": "cpu_percent", "unit": "percent",
                         "unit_shortcut": "%", "value": value} for n, value in ((4, 91.0), (2, 77.0))]}
    fake_ng.add("POST", AGGREGATE, body=body, error=CLOSED)
    fake_ng.add("POST", AGGREGATE, body=body, response=answer)

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 2}})

    assert outcome.ok and [one["value"] for one in outcome.answer.rows] == [91.0, 77.0]
    # a whole-kind read is retried unchanged; the classes GET after it is just for row labels
    assert fake_ng.requests == [("POST", AGGREGATE, body), ("POST", AGGREGATE, body),
                                ("GET", "architecture/classes", None)]


def test_a_distribution_ng_closes_twice_is_refused_in_those_words(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "bins": 2}
    fake_ng.add("POST", "exporter/timeseries/distribution", body=body, error=CLOSED)

    outcome = call("distribution", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "bins": 2})

    assert outcome.refusal_code == "ng_error"
    assert outcome.refusal.message.startswith("NG closed the connection without answering on "
                                              "exporter/timeseries/distribution, also when asked a second time.")
    assert outcome.refusal.detail["closed_without_answer"] is True
    assert len(fake_ng.requests) == 2 and fake_ng.requests[0] == fake_ng.requests[1]
