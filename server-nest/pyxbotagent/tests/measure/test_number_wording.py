"""Number wording: a non-zero value is never said as 0, and a print that hides the recorded value (0 kW for 6.1 W)
gives way to the recorded number stepped to its own size."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools.measure import spoken_number
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

HOUR_MS = 3_600_000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
ZERO_GHZ = {"value": 0, "unit": "GHz"}


def _leading_number(text: str) -> float:
    # a count is said 'about 4' or 'under 1'
    word = next(one for one in text.split(" ") if one not in ("about", "under"))
    return float(word)


@pytest.mark.parametrize("display", [None, {"value": 0, "unit": "GHz"}, {"value": 0, "unit": "%"}, {"value": 0}])
def test_a_non_zero_number_is_never_said_as_zero(display):
    for value in (1e-12, 3e-7, 0.004, -0.004, 0.049, 0.5, 1, 9.999, 99.96, 1234.5, 33_666.8, 15_240_071_348,
                  17_179_869_184):
        for unit in (None, "%", "Hz", "MHz", "B", "GiB", "B/s", "b/s", "W", "ms", "count"):
            said = spoken_number(value, unit, display)
            assert _leading_number(said) != 0, (value, unit, said)


def test_zero_stays_zero_and_a_missing_value_is_no_value():
    assert spoken_number(0, "Hz", ZERO_GHZ) == "0 Hz"          # said in the unit NG recorded it in
    assert spoken_number(0, "b/s", {"value": 0, "unit": "Mb/s"}) == "0 b/s"
    assert spoken_number(0.0, "%") == "0 %"
    assert spoken_number(None, "%") == "no value"


def test_ngs_print_is_kept_while_it_keeps_the_number():
    assert spoken_number(42.5, "%", {"value": 43, "unit": "%"}) == "43 %"
    assert spoken_number(15_240_071_348, "Hz", {"value": 15, "unit": "GHz"}) == "15 GHz"
    assert spoken_number(2_500, "W", {"value": 2.5, "unit": "kW"}) == "2.5 kW"


def test_a_print_that_hides_the_value_gives_way_to_the_recorded_number_at_its_own_size():
    assert spoken_number(6.1, "W", {"value": 0, "unit": "kW"}) == "6.1 W"         # PoE power, NG prints 0 kW
    assert spoken_number(33_666.8, "Hz", ZERO_GHZ) == "33.7 kHz"
    assert spoken_number(96_000, "hertz", ZERO_GHZ) == "96 kHz"                   # NG's unit key is the same unit
    assert spoken_number(500, "W", {"value": 0.5, "unit": "kW"}) == "500 W"       # below 1 in a prefixed unit
    assert spoken_number(524_288, "B", {"value": 0.5, "unit": "MiB"}) == "512 KiB"
    assert spoken_number(0.004, "%", {"value": 0, "unit": "%"}) == "0.004 %"
    assert spoken_number(1e-12, "Hz", ZERO_GHZ) == "1.0e-12 Hz"


def test_a_print_rounded_off_the_value_gives_way_while_a_close_one_stays():
    # storage-file-object-2028 (5 Oct): Cohesity's data reduction 1.61, NG prints 2
    assert spoken_number(1.6100000143051147, "multiples", {"value": 2, "unit": "multiples"}) == "1.61 multiples"
    assert spoken_number(1.61, "multiples", {"value": 2}) == "1.61 multiples"
    assert spoken_number(0.6, "%", {"value": 1, "unit": "%"}) == "0.6 %"
    assert spoken_number(1.4 * 1024 ** 4, "B", {"value": 1, "unit": "TiB"}) == "1.4 TiB"
    # counterexamples: a print off by less than PRINT_OFF_SHARE, one in another unit, a count, stay NG's
    assert spoken_number(79.6, "%", {"value": 80, "unit": "%"}) == "80 %"
    assert spoken_number(1.54 * 1024 ** 3, "B", {"value": 1.5, "unit": "GiB"}) == "1.5 GiB"
    assert spoken_number(1.61, "multiples", {"value": 2, "unit": "x"}) == "2 x"
    assert spoken_number(1.4, "count", {"value": 1, "unit": "count"}) == "1"


def test_a_count_ng_declares_whole_is_said_whole_and_never_with_the_word_count():
    assert spoken_number(3.67, "count", precision=0) == "about 4"
    assert spoken_number(1.05, "count", precision=0) == "about 1"
    assert spoken_number(0.3, "count", precision=0) == "under 1"
    assert spoken_number(12, "count", {"value": 12, "unit": "count"}) == "12"
    assert spoken_number(2.6, "count", {"value": 3, "unit": "count"}, precision=0) == "3"   # NG's print first
    assert spoken_number(43.58, None, unit_key="jobs", precision=0) == "about 44"
    assert spoken_number(2.5, "count", exact=True, precision=0) == "2.5"          # a threshold keeps its digits
    assert spoken_number(3.67, "ms", precision=0) == "3.67 ms"                    # a unit that is no count


def test_counterexample_a_count_ng_keeps_decimals_of_keeps_its_digits():
    # load average: unit count, NG prints 2 decimals
    assert spoken_number(0.45, "count", {"value": 0.45, "unit": "count"}, precision=2) == "0.45"
    assert spoken_number(1.37, "count", {"value": 1.37, "unit": "count"}, precision=2) == "1.37"
    assert spoken_number(0.45, "count", precision=2) == "0.45"
    # a rate per second NG keeps in 'quantity' and states no precision for
    assert spoken_number(43.58, None, unit_key="quantity") == "43.6"
    assert spoken_number(0.3, "count") == "0.3"


def test_a_print_in_another_unit_or_without_a_unit_leaves_the_prefix_to_the_size():
    assert spoken_number(33_666.8, "Hz", {"value": 0}) == "33.7 kHz"            # no tier to keep
    assert spoken_number(33_666.8, "Hz", {"value": 0, "unit": "%"}) == "33.7 kHz"  # not one unit under two prefixes


def test_the_prefix_follows_the_size_of_the_number():
    assert spoken_number(15_240_071_348, "Hz") == "15.2 GHz"
    assert spoken_number(33_666.8, "MHz") == "33.7 GHz"      # a prefixed unit is read back to its base first
    assert spoken_number(17_179_869_184, "B") == "16 GiB"      # sizes in bytes step by 1024, as NG shows them
    assert spoken_number(250_000_000, "B/s") == "250 MB/s"     # rates step by 1000
    assert spoken_number(512, "B") == "512 B"
    assert spoken_number(0.5, "Hz") == "0.5 Hz"                # below one base unit the ladder's end stands
    assert spoken_number(35.07, "%") == "35.1 %"               # a unit without prefixes is said as NG gave it


class _Ng:
    """An NG double that answers every read with one recorded answer."""

    def __init__(self, answer):
        self.answer = answer
        self.sent = []

    def get(self, path, params=None, *, timeout_s=None):
        if path == "architecture/classes":
            return []  # class labels for the rows; none needed here
        raise AssertionError(f"no GET expected: {path}")

    def post(self, path, body=None, *, timeout_s=None):
        self.sent.append((path, body))
        return self.answer

    def take_calls(self):
        return []


def _host(store, ctx):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="host-1", class_="virtualization", platform="vmware",
                    kind="esxi", name="host-01", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="host-01", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cpu_in_hertz(store, ctx):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware",
                                                                                         kind="esxi"),
                     key="cpu_usage", unit="Hz", label="CPU usage", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def test_a_read_says_the_recorded_number_and_notes_that_ngs_display_tier_reads_it_as_zero(store, ctx, catalog, clock):
    load_tool_modules()
    host, cpu = _host(store, ctx), _cpu_in_hertz(store, ctx)
    start = SAMPLE_NOW_MS - HOUR_MS
    ng = _Ng({"metadata": {"coverage": [{"platform": "vmware", "key": "cpu_usage", "items_count": 1}],
                           "windows": [{"start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
              "items": [{"item_id": "host-1", "label": "host-01", "hw_type": "vmware", "subsystem": "esxi",
                         "contributed_key": "cpu_usage", "unit": "hertz", "unit_shortcut": "Hz", "value": 33_666.8,
                         "display": ZERO_GHZ}]})
    tctx = tool_ctx(call=ctx, sentence="average CPU of host-01 last hour", catalog=catalog, clock=clock)

    outcome = REGISTRY.call("read_metrics", tctx, store, ng,
                            {"subject": {"object_ref": host}, "measure_ref": cpu, "period": LAST_HOUR})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.rows[0]["value"] == 33_666.8 and answer.rows[0]["text"] == "33.7 kHz"
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert stored["rows"][0]["text"] == "33.7 kHz"  # the composer says what the result keeps
    said = [note for note in answer.notes if "NG's own display" in note]
    assert len(said) == 1 and "GHz" in said[0] and "Hz" in said[0] and "reads 1 non-zero value" in said[0]
    assert "not present it as certain" in said[0]


def test_a_read_whose_print_keeps_the_number_carries_no_such_note(store, ctx, catalog, clock):
    load_tool_modules()
    host, cpu = _host(store, ctx), _cpu_in_hertz(store, ctx)
    ng = _Ng({"metadata": {"coverage": [{"platform": "vmware", "key": "cpu_usage", "items_count": 1}]},
              "items": [{"item_id": "host-1", "label": "host-01", "hw_type": "vmware", "subsystem": "esxi",
                         "contributed_key": "cpu_usage", "unit_shortcut": "Hz", "value": 15_240_071_348,
                         "display": {"value": 15, "unit": "GHz"}}]})
    tctx = tool_ctx(call=ctx, sentence="average CPU of host-01 last hour", catalog=catalog, clock=clock)

    answer = REGISTRY.call("read_metrics", tctx, store, ng,
                           {"subject": {"object_ref": host}, "measure_ref": cpu, "period": LAST_HOUR}).answer

    assert answer.rows[0]["text"] == "15 GHz"
    assert not any("NG's own display" in note for note in answer.notes)
