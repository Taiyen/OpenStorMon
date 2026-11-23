"""'What can you do?' gives examples from what is monitored, spread over its platforms, metrics only where collected."""

from __future__ import annotations

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import LAB, LAN_CISCO, OS_AGENT, POWER, SOLARIS, THREEPAR, Platform

VEEAM = Platform("veeam", "Veeam", "storage", [("device", "Device"), ("job", "Job")], {"device": 4},
                 {"device": "Used Share"})


def test_the_examples_of_the_installation_are_each_of_another_platform(estate):
    estate.record(*LAB, collecting={"power"})
    examples = estate.about_examples()
    assert set(examples) == {"list", "count", "rank", "spread"}, examples
    said = {key: estate.platform_of(one) for key, one in examples.items()}
    assert said["list"] != said["count"] and said["rank"] not in {said["list"], said["count"]}
    assert len(set(said.values())) >= 3, examples


def test_a_metric_example_names_the_usual_measure_of_a_platform_collecting_now(estate):
    estate.record(*LAB, collecting={"power"})
    examples = estate.about_examples()
    assert examples["rank"] == "top 5 IBM Power Systems Servers by CPU Busy this week"
    assert examples["spread"] == "how is CPU Busy spread across IBM Power Systems Servers?"
    # the first metric in NG's order is never taken for the usual one
    assert not [one for one in examples.values() if "Alpha Rate" in one]


def test_a_metric_example_moves_to_the_platform_that_collects(estate):
    estate.record(VEEAM, THREEPAR, LAN_CISCO, POWER, collecting={"veeam"})
    examples = estate.about_examples()
    assert examples["rank"] == "top 5 Veeam Devices by Used Share this week"
    assert "Power" not in examples["rank"]


def test_counterexample_without_data_collected_now_no_metric_example_is_given(estate):
    estate.record(*LAB, collecting=None)
    examples = estate.about_examples()
    assert {"list", "count"} <= set(examples) and not {"rank", "spread"} & set(examples), examples


def test_a_class_spreads_its_examples_over_its_own_platforms(estate):
    estate.record(*LAB, collecting={"power"})
    examples = estate.about_examples({"class": "virtualization"})
    said = {estate.platform_of(one) for one in examples.values()}
    assert len(said) >= 2 and said <= {"solaris", "as400", "power", "linux"}, examples
    assert "linux" not in said


def test_counterexample_an_object_the_conversation_holds_speaks_for_the_examples(estate, store, ctx):
    estate.record(OS_AGENT, SOLARIS, THREEPAR, LAN_CISCO, collecting=set())
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="3par-device-0", platform="3par", kind="device",
                    name="array-07", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="array-07"))
    store.put_object_ref(ctx, obj)
    examples = estate.about_examples()
    assert examples["find"] == "find array-07" and examples["list"] == "list all 3PAR Devices"
    assert all(estate.platform_of(one) == "3par" for key, one in examples.items() if key in {"list", "count"})


def test_counterexample_one_platform_speaks_of_that_platform(estate):
    estate.record(*LAB, collecting={"power"})
    examples = estate.about_examples({"platform": "lancisco"})
    assert examples["list"] == "list all LAN Cisco Devices"
    assert {estate.platform_of(one) for one in examples.values()} == {"lancisco"}


def _status_reads(fake_ng) -> int:
    return sum(1 for method, path, _body in fake_ng.requests if (method, path) == ("GET", "global_status"))


def test_counterexample_the_status_page_is_not_read_when_no_kind_has_a_usual_measure(estate, fake_ng):
    estate.record(THREEPAR, LAN_CISCO, collecting=set())
    assert estate.starters() and estate.about_examples()
    assert _status_reads(fake_ng) == 0


def test_the_status_page_is_read_once_for_all_metric_examples(estate, fake_ng):
    estate.record(VEEAM, THREEPAR, LAN_CISCO, POWER, collecting={"veeam"})
    assert {"rank", "spread"} <= set(estate.about_examples())
    assert _status_reads(fake_ng) == 1
