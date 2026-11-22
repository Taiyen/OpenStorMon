"""A measure offered under a chart of NG's page is shown the way NG draws that chart: its in and out sides as one
chart under NG's own title ("LAN" of a VMware VM), the children NG draws a chart from as a line each ("WAN Data [b]"
over a FortiGate's interfaces), and a side that was not read is said. Without a page chart nothing changes."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, PageChart, Subject

FIVE_MINUTES_MS = 300_000
TODAY = {"kind": "calendar", "calendar": "today"}


def _metric(world, key: str, label: str, *, chart: PageChart | None = None, platform: str = "vmware",
            kind: str = "vm", unit: str = "bytes_per_second", shortcut: str = "B/s") -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform=platform, kind=kind), key=key, family="throughput", unit=unit,
                      shortcut=shortcut, label=label, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities", offered_under="lan" if chart else None,
                                           page_chart=chart))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _read(world, objects: list, measure: MeasureRef, values: list[float], *, unit: str = "B/s"):
    window = world.window(TODAY)
    points = [[window.to - (len(values) - index) * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    series = [{"item_id": one.item_id, "object_ref": one.ref, "unit": unit,
               "points": [[at, value * (number + 1)] for at, value in points]} for number, one in enumerate(objects)]
    return world.result("read_series", {"series": series}, shape="series", window=window,
                        summary={"bucket_minutes": 5},
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))


def _draft(objects: list, measure: MeasureRef, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [one.ref for one in objects], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {}}


def _charts(message: dict[str, Any]) -> list[dict[str, Any]]:
    return [block for block in message["blocks"] if block["type"] == "timeseries"]


def _notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]


LAN = PageChart(title="LAN", children=False, total=False)
WAN = PageChart(title="WAN Data [b]", children=True, total=True)


def test_both_sides_of_ngs_chart_are_one_chart_under_ngs_title(world):
    vm = world.obj("db01", "vm-1")
    received = _metric(world, "network_received", "In", chart=LAN)
    sent = _metric(world, "network_transmitted", "Out", chart=LAN)
    message = world.compose(_draft([vm], received, _read(world, [vm], received, [1.0, 2.0])),
                            _draft([vm], sent, _read(world, [vm], sent, [3.0, 4.0])))
    [chart] = _charts(message)
    assert chart["title"] == "LAN"
    # the legend tells the sides apart by the measures' own names
    assert [one["label"] for one in chart["config"]["series"]] == ["Network in", "Network out"]
    assert not [note for note in _notes(message) if "also shows" in note]


def test_one_side_read_says_the_other_and_takes_no_title_of_ngs(world):
    vm = world.obj("db01", "vm-1")
    received = _metric(world, "network_received", "In", chart=LAN)
    _metric(world, "network_transmitted", "Out", chart=LAN)
    message = world.compose(_draft([vm], received, _read(world, [vm], received, [1.0, 2.0])))
    [chart] = _charts(message)
    assert chart["title"] != "LAN"
    assert "XorMon's LAN chart also shows Network out; it is not in this answer." in _notes(message)


def test_the_children_ngs_chart_is_drawn_from_are_one_chart_with_a_line_each(world):
    ports = [world.obj(name, f"fgt-{name}", platform="fortigate", kind="physical", class_="lan",
                       kind_label="Interface") for name in ("port1", "port2")]
    data_in = _metric(world, "bits_data_in", "Data in", chart=WAN, platform="fortigate", kind="physical",
                      unit="bits_per_second", shortcut="b/s")
    data_out = _metric(world, "bits_data_out", "Data out", chart=WAN, platform="fortigate", kind="physical",
                       unit="bits_per_second", shortcut="b/s")
    message = world.compose(_draft(ports, data_in, _read(world, ports, data_in, [100.0, 300.0], unit="b/s")),
                            _draft(ports, data_out, _read(world, ports, data_out, [40.0, 60.0], unit="b/s")))
    [chart] = _charts(message)
    assert chart["title"] == "WAN Data [b]"
    lines = ["port1 Bits data in", "port1 Bits data out", "port2 Bits data in", "port2 Bits data out"]
    assert [one["label"] for one in chart["config"]["series"]] == lines
    assert sorted(chart["claim_ids"]) == sorted(claim["id"] for claim in message["claims"])
    # one sentence above for the whole chart, and each line's numbers in the table beside it
    above = message["blocks"][0]
    assert above["type"] == "text" and above["config"]["markdown"].startswith("WAN Data [b]")
    assert above["config"]["markdown"].startswith("WAN Data [b] of port1 and port2 today so far (")
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [row[0]["text"] for row in table["config"]["rows_inline"]] == lines
    assert ("XorMon's own WAN Data [b] chart shows one total over the interfaces its page picks, without saying "
            "which; here each of these 2 interfaces is shown on its own.") in _notes(message)


def test_counterexample_a_pair_without_a_page_chart_keeps_its_own_title(world):
    vm = world.obj("db01", "vm-1")
    received = _metric(world, "network_received", "In")
    sent = _metric(world, "network_transmitted", "Out")
    message = world.compose(_draft([vm], received, _read(world, [vm], received, [1.0, 2.0])),
                            _draft([vm], sent, _read(world, [vm], sent, [3.0, 4.0])))
    [chart] = _charts(message)
    assert chart["title"] == "Network in and out"
    assert [one["label"] for one in chart["config"]["series"]] == ["Network in", "Network out"]
    assert not [note for note in _notes(message) if "XorMon's" in note]


def test_counterexample_several_objects_without_a_page_chart_stay_a_chart_per_side(world):
    ports = [world.obj(name, f"fgt-{name}", platform="fortigate", kind="physical", class_="lan")
             for name in ("port1", "port2")]
    data_in = _metric(world, "bits_data_in", "Data in", platform="fortigate", kind="physical",
                      unit="bits_per_second", shortcut="b/s")
    data_out = _metric(world, "bits_data_out", "Data out", platform="fortigate", kind="physical",
                       unit="bits_per_second", shortcut="b/s")
    message = world.compose(_draft(ports, data_in, _read(world, ports, data_in, [1.0, 2.0], unit="b/s")),
                            _draft(ports, data_out, _read(world, ports, data_out, [3.0, 4.0], unit="b/s")))
    charts = _charts(message)
    assert [[one["label"] for one in chart["config"]["series"]] for chart in charts] == [
        ["port1", "port2"], ["port1", "port2"]]


# ----------------------------------------------------------------------------- which children NG's total counts

#: (platform, kind, NG's label of the kind, the chart's title, its key)
TOTALS = [("fortigate", "physical", "Interface", "WAN Data [b]", "bits_data_in"),
          ("nutanix", "host", "Host", "Hosts CPU [%]", "cpu_util")]
#: The object whose page draws the chart, by platform: (its name, its kind).
OWNERS = {"fortigate": ("FgT1", "device"), "nutanix": ("cluster1", "cluster")}


def _owner(world, platform: str, name: str | None = None):
    own, kind = OWNERS[platform]
    name = name or own
    return world.obj(name, f"{platform}-{name}", platform=platform, kind=kind, class_=None)


def _members(world, objects: list, owner) -> str:
    from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin

    ref = world.store.allocate_ref(world.ctx, "s")
    world.store.put_selection(world.ctx, Selection(
        ref=ref, recipe=Recipe(tool="capabilities", args={"object_ref": owner.ref}),
        item_ids=[one.item_id for one in objects],
        grains=[GrainCount(platform=objects[0].platform, kind=objects[0].kind, count=len(objects))],
        order=Order(label="as NG's page lists them"), complete=True, total_count=len(objects),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=world.clock()))
    return ref


def _total_chart(world, platform: str, kind: str, label: str, title: str, key: str, names: list[str],
                 counted: list[str] | None):
    objects = [world.obj(name, f"{platform}-{name}", platform=platform, kind=kind, class_=None, kind_label=label)
               for name in names]
    extra = [world.obj(name, f"{platform}-{name}", platform=platform, kind=kind, class_=None, kind_label=label)
             for name in counted or [] if name not in names]
    by_name = {one.name: one for one in objects + extra}
    members = (_members(world, [by_name[name] for name in counted], _owner(world, platform))
               if counted is not None else None)
    chart = PageChart(title=title, children=True, total=True, members_ref=members)
    return objects, _metric(world, key, "Load", chart=chart, platform=platform, kind=kind, unit="percent",
                            shortcut="%")


def _said(message) -> str:
    [note] = [one for one in _notes(message) if "XorMon's own" in one]
    return note


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_a_read_of_exactly_what_ng_counts_says_the_total_is_of_these(world, platform, kind, label, title, key):
    objects, measure = _total_chart(world, platform, kind, label, title, key, ["a1", "a2", "a3"], ["a1", "a2", "a3"])
    message = world.compose(_draft(objects, measure, _read(world, objects, measure, [1.0, 2.0], unit="%")))
    nouns = f"{label.lower()}s"
    assert _said(message) == (f"XorMon's own {title} chart of {OWNERS[platform][0]} shows the total of these 3 "
                              f"{nouns}; here each is shown on its own.")


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_a_read_of_more_than_ng_counts_names_the_ones_it_counts(world, platform, kind, label, title, key):
    names = ["a1", "a2", "b1", "b2", "b3"]
    objects, measure = _total_chart(world, platform, kind, label, title, key, names, ["a1", "a2"])
    message = world.compose(_draft(objects, measure, _read(world, objects, measure, [1.0, 2.0], unit="%")))
    assert _said(message) == (f"XorMon's own {title} chart of {OWNERS[platform][0]} shows the total of its a1 and a2 "
                              f"only; here each of these 5 {label.lower()}s is shown on its own.")


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_a_read_of_some_of_what_ng_counts_says_the_rest_is_not_here(world, platform, kind, label, title, key):
    objects, measure = _total_chart(world, platform, kind, label, title, key, ["a1", "a2"], ["a1", "a2", "modem"])
    message = world.compose(_draft(objects, measure, _read(world, objects, measure, [1.0, 2.0], unit="%")))
    assert _said(message) == (f"XorMon's own {title} chart of {OWNERS[platform][0]} shows the total of its a1, a2 and "
                              f"modem; modem is not in this answer, and here each of these 2 {label.lower()}s is shown "
                              "on its own.")


def test_counterexample_a_set_ng_gave_for_another_objects_chart_says_nothing_of_this_one(world):
    objects, measure = _total_chart(world, "fortigate", "physical", "Interface", "WAN Data [b]", "bits_data_in",
                                    ["a1", "a2"], ["x1", "x2"])
    message = world.compose(_draft(objects, measure, _read(world, objects, measure, [1.0, 2.0], unit="%")))
    # NG named its set, so the answer never says NG does not say which
    assert not [note for note in _notes(message) if "XorMon's own" in note]


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_a_table_of_the_children_says_the_same_as_a_chart(world, platform, kind, label, title, key):
    objects, measure = _total_chart(world, platform, kind, label, title, key, ["a1", "a2", "a3", "a4"], ["a1", "a2"])
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": platform, "kind": kind,
             "value": float(n), "unit": "%"} for n, one in enumerate(objects)]
    read = world.result("read_metrics", {"rows": rows}, values_mode="last", rows=len(rows),
                        args={"measure_ref": measure.ref}, window=world.window(),
                        summary={"measure": {"ref": measure.ref, "label": "Load"}},
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))
    message = world.compose({"kind": "count", "result_refs": [read.ref]})
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert (f"XorMon's own {title} chart of {OWNERS[platform][0]} shows the total of its a1 and a2 only; here each of "
            f"these 4 {label.lower()}s is shown on its own.") in [badge["text"] for badge in table["badges"]]


def test_counterexample_a_chart_ng_draws_each_child_on_says_no_total(world):
    objects = [world.obj(name, f"fsw-{name}", platform="fortiswitch", kind="physical", class_=None,
                         kind_label="Port") for name in ("port1", "port2")]
    measure = _metric(world, "bits_data_in", "Data in", chart=PageChart(title="Ports", children=True, total=False),
                      platform="fortiswitch", kind="physical", unit="bits_per_second", shortcut="b/s")
    message = world.compose(_draft(objects, measure, _read(world, objects, measure, [1.0, 2.0], unit="b/s")))
    assert not [note for note in _notes(message) if "XorMon's own" in note]


def _children(world, platform: str, kind: str, label: str, owner, names: list[str]) -> list:
    return [world.obj(name, f"{owner.name}-{name}", platform=platform, kind=kind, class_=None, kind_label=label,
                      parent=owner.name) for name in names]


def _counted_chart(world, platform: str, kind: str, title: str, key: str, owner, counted: list):
    chart = PageChart(title=title, children=True, total=True, members_ref=_members(world, counted, owner))
    return _metric(world, key, "Load", chart=chart, platform=platform, kind=kind, unit="percent", shortcut="%")


def _rows_read(world, objects: list, measure: MeasureRef, platform: str, kind: str):
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": platform, "kind": kind,
             "value": float(n + 1), "unit": "%"} for n, one in enumerate(objects)]
    return world.result("read_metrics", {"rows": rows}, values_mode="last", rows=len(rows),
                        args={"measure_ref": measure.ref}, window=world.window(),
                        summary={"measure": {"ref": measure.ref, "label": "Load"}},
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))


def _about_the_total(message) -> list[str]:
    return [note for note in _notes(message) if "XorMon's own" in note]


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_counterexample_a_child_of_the_same_object_ng_does_not_count_gets_no_note_of_the_total(
        world, platform, kind, label, title, key):
    owner = _owner(world, platform)
    counted = _children(world, platform, kind, label, owner, ["a1", "a2"])
    [other] = _children(world, platform, kind, label, owner, ["port5"])
    measure = _counted_chart(world, platform, kind, title, key, owner, counted)
    chart = world.compose(_draft([other], measure, _read(world, [other], measure, [1.0, 2.0], unit="%")))
    table = world.compose({"kind": "count", "result_refs": [_rows_read(world, [other], measure, platform, kind).ref]})
    card = world.compose({"kind": "value", "subject": {"object_refs": [other.ref], "selection_ref": None},
                          "result_refs": [_rows_read(world, [other], measure, platform, kind).ref],
                          "measure_ref": measure.ref, "row": {}})
    assert [_about_the_total(one) for one in (chart, table, card)] == [[], [], []]


def _second_owner(world, platform: str):
    return _owner(world, platform, OWNERS[platform][0][:-1] + "2")


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_two_objects_in_one_answer_say_whose_chart_counts_which(world, platform, kind, label, title, key):
    first, second = _owner(world, platform), _second_owner(world, platform)
    mine = _children(world, platform, kind, label, first, ["wan1", "wan2", "port5"])
    theirs = _children(world, platform, kind, label, second, ["wan1", "wan2", "port5"])
    measure = _counted_chart(world, platform, kind, title, key, first, mine[:2])
    shown = mine + theirs
    message = world.compose(_draft(shown, measure, _read(world, shown, measure, [1.0, 2.0], unit="%")))
    assert _about_the_total(message) == [
        f"XorMon's own {title} chart of {first.name} shows the total of its wan1 and wan2 only; here each of these 6 "
        f"{label.lower()}s is shown on its own."]


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_a_missing_child_named_like_another_objects_shown_one_says_whose(world, platform, kind, label, title, key):
    first, second = _owner(world, platform), _second_owner(world, platform)
    mine = _children(world, platform, kind, label, first, ["wan1", "wan2"])
    theirs = _children(world, platform, kind, label, second, ["wan1", "wan2"])
    measure = _counted_chart(world, platform, kind, title, key, first, mine)
    shown = [mine[0]] + theirs
    message = world.compose(_draft(shown, measure, _read(world, shown, measure, [1.0, 2.0], unit="%")))
    assert _about_the_total(message) == [
        f"XorMon's own {title} chart of {first.name} shows the total of its wan1 and wan2 only; wan2 of {first.name} "
        f"is not in this answer, and here each of these 3 {label.lower()}s is shown on its own."]


@pytest.mark.parametrize("platform, kind, label, title, key", TOTALS)
def test_the_note_of_the_total_stands_on_the_chart_of_its_own_object(world, platform, kind, label, title, key):
    first, second = _owner(world, platform), _second_owner(world, platform)
    mine = _children(world, platform, kind, label, first, ["wan1", "wan2"])
    theirs = _children(world, platform, kind, label, second, ["wan1", "wan2"])
    measure = _counted_chart(world, platform, kind, title, key, first, mine)
    message = world.compose(_draft(theirs, measure, _read(world, theirs, measure, [1.0, 2.0], unit="%")),
                            _draft(mine, measure, _read(world, mine, measure, [3.0, 4.0], unit="%")))
    noted = [{one["subject"]["ref"] for one in chart["config"]["series"]} for chart in _charts(message)
             if any("XorMon's own" in badge["text"] for badge in chart["badges"])]
    assert noted == [{one.ref for one in mine}]
