"""A word no measure has may be a title NG puts on its page: a chart ("WAN Data [b]" of a FortiGate, "LAN" of a
VMware VM) or a table ("Ports" of a FortiSwitch). Read from NG at run time, such a title offers the metrics it draws
- from the object itself, or from the children NG draws it from - and is never said as an absence. An NG that does
not state its titles yet answers as before."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import MeasureRef
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [{"class": "lan", "label": "LAN", "active": True},
           {"class": "virtualization", "label": "Virtualization", "active": True}]
PLATFORMS = {"lan": [{"hw_type": "fortigate", "label": "FortiGate"}, {"hw_type": "fortiswitch", "label": "FortiSwitch"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
KINDS = {"fortigate": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"}],
         "fortiswitch": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Port"}],
         "vmware": [{"subsystem": "vm", "label": "VM"}]}


def _metric(key: str, label: str, shortcut: str | None = "b/s", unit: str = "bits_per_second") -> dict[str, Any]:
    return {"metric": key, "label": label, "shortcut": shortcut, "unit": unit}


#: Metrics and titles as NG's definitions give them (Lan.ts, Virtualization.ts), trimmed to what the tests need.
PORT = [_metric("bits_data_in", "Data in"), _metric("bits_data_out", "Data out"),
        _metric("error_in", "Errors in", "pkt/s", "packets_per_second"),
        _metric("error_out", "Errors out", "pkt/s", "packets_per_second"),
        _metric("discards_in", "Discards in", "pkt/s", "packets_per_second"),
        _metric("discards_out", "Discards out", "pkt/s", "packets_per_second")]
METRICS = {
    ("fortigate", "device"): [_metric("cpu_usage", "CPU Usage", "%", "percent"),
                              _metric("setup_rate", "Session Setup Rate", "/s", "per_second"),
                              _metric("bits_data_in", "Data in"), _metric("bits_data_out", "Data out")],
    ("fortigate", "physical"): PORT,
    ("fortiswitch", "device"): [_metric("cpu_usage", "CPU Usage", "%", "percent")],
    ("fortiswitch", "physical"): PORT,
    ("vmware", "vm"): [_metric("cpu_utilization_percent", "CPU", "%", "percent"),
                       _metric("network_received", "In", "MB/s", "bytes_per_second"),
                       _metric("network_transmitted", "Out", "MB/s", "bytes_per_second")],
}
PROPERTIES = {("fortigate", "device"): [{"property_name": "has_sdwan", "label": "SD-WAN", "type": None, "unit": None},
                                        {"property_name": "model", "label": "Model", "type": None, "unit": None}]}


def _chart(title: str, place: str, kind: str, *keys: str, children: bool = False, total: bool | None = False,
           within: str | None = None) -> dict[str, Any]:
    return {"title": title, "within": within, "place": place, "children": children, "total": total,
            "metrics": [{"metric": key, "subsystem": kind} for key in keys]}


WAN = _chart("WAN Data [b]", "overview", "physical", "bits_data_in", "bits_data_out", children=True, total=True)
CHARTS = {
    ("fortigate", "device"): [_chart("Setup Rate", "overview", "device", "setup_rate"), WAN,
                              _chart("CPU %", "tab", "device", "cpu_usage")],
    ("fortiswitch", "device"): [_chart("Ports", "table", "physical", *[row["metric"] for row in PORT],
                                       children=True, total=False)],
    ("vmware", "vm"): [_chart("CPU %", "overview", "vm", "cpu_utilization_percent"),
                       _chart("LAN", "overview", "vm", "network_received", "network_transmitted")],
}
FOUND = {"FgT1": ("fgt-1", "fortigate", "device"), "FSW1": ("fsw-1", "fortiswitch", "device"),
         "db01": ("vm-1", "vmware", "vm")}


def _installation(ng, *, versioned: bool = True, charts: bool = True,
                  members: dict[str, dict[str, list[str]]] | None = None, older: bool = False) -> None:
    """`members`: per object, the children NG says each title counts; otherwise NG says none (`older`: an NG before
    the route took item_id, which answers the kind's titles alone)."""
    if versioned:
        ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    for (platform, kind), rows in METRICS.items():
        ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "metrics"), response=rows)
        ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "properties"), params={"typed": "true"},
               response=PROPERTIES.get((platform, kind), []))
        ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "metrics/withheld"), response=[])
        if charts:
            ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "charts"),
                   response={"statusCode": 200, "data": CHARTS.get((platform, kind), [])})
        else:
            ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "charts"), error={"status": 404})
    for name, (item_id, platform, kind) in FOUND.items():
        path = grain_path(CLASS_OF[platform], platform, kind, "charts")
        given = (members or {}).get(name)
        if given is not None:
            rows = [{**row, "members": [_child(one, platform) for one in given.get(row["title"], [])]}
                    if row["children"] else row for row in CHARTS.get((platform, kind), [])]
            ng.add("GET", path, params={"item_id": item_id}, response={"statusCode": 200, "data": rows})
        elif older:
            ng.add("GET", path, params={"item_id": item_id},
                   response={"statusCode": 200, "data": CHARTS.get((platform, kind), [])})
        else:
            ng.add("GET", path, params={"item_id": item_id}, error={"status": 404})


def _child(name: str, platform: str) -> dict[str, Any]:
    return {"item_id": f"{platform}-{name}", "label": name, "hw_type": platform, "subsystem": "physical"}


@pytest.fixture
def versioned(clock):
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _offer(run, estate, name: str, query: str, **installation: Any):
    _installation(estate.ng, **installation)
    item_id, platform, kind = FOUND[name]
    estate.search(name, {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform],
                         "subsystem": kind, **search_parents()})
    ref = run("search_objects", {"query": name}).answer.extras["candidates"][0]["ref"]
    return run("capabilities", {"object_ref": ref, "query": query}, sentence=f"show {query} of {name}").answer


def _labels(answer, refs: list[str]) -> list[str]:
    by_ref = {one["ref"]: one["label"] for one in answer.extras["measures"]}
    return [by_ref[ref] for ref in refs]


def _held(store, ctx, refs: list[str]):
    return [store.get_measure_ref(ctx, ref) for ref in refs]


def _no_absence(answer) -> None:
    assert answer.empty is None
    assert not [note for note in answer.notes if "NG records no" in note or "No measure of this grain" in note
                or "NG lists no" in note or "NG's metadata offers no" in note or "read_properties" in note]


def _charts_asked(estate) -> list[str]:
    return [path for path in estate.paths() if path.endswith("/charts")]


@pytest.mark.parametrize("query", ["wan", "WAN data"])
def test_wan_is_the_chart_ng_draws_from_the_interfaces_never_an_absence(run, estate, store, ctx, versioned, query):
    answer = _offer(run, estate, "FgT1", query)
    _no_absence(answer)
    [chart] = answer.summary["page_charts"]
    assert chart["title"] == "WAN Data [b]"
    assert chart["over"] == {"kind": "physical", "kind_label": "Interface", "total": True}
    assert _labels(answer, chart["measures"]) == ["Data in", "Data out"]
    for measure in _held(store, ctx, chart["measures"]):
        assert (measure.grain.platform, measure.grain.kind) == ("fortigate", "physical")
        assert measure.origin.page_chart.model_dump() == {"title": "WAN Data [b]", "children": True, "total": True}
        stored = measure.to_json()
        assert not schemas.errors(stored, "measure-ref")
        # a ref kept before page charts were said still loads, with none
        del stored["origin"]["page_chart"]
        assert MeasureRef.model_validate(stored).origin.page_chart is None
    # the device's own Data in/out are not what NG's chart draws, so they are not offered for it
    assert {one["ref"] for one in answer.extras["measures"]} == set(chart["measures"])
    # NG does not say which interfaces its chart counts: every one is read under the device, and said so
    [note] = [one for one in answer.notes if "WAN Data [b]" in one]
    obj = answer.summary["object"]
    assert f"subject.scope {{kind: physical, container_ref: {obj}}}" in note and "read_series" in note
    assert "all are shown" in note and "never pick some by their names" in note
    assert answer.refs_out.selection_ref is None


def test_the_other_word_is_said_by_the_measure_itself(run, estate, store, ctx, versioned):
    answer = _offer(run, estate, "FgT1", "wan in")
    [chart] = answer.summary["page_charts"]
    assert _labels(answer, chart["measures"]) == ["Data in"]


def test_a_chart_ng_draws_from_the_object_itself_offers_its_own_measures(run, estate, store, ctx, versioned):
    answer = _offer(run, estate, "db01", "lan")
    _no_absence(answer)
    [chart] = answer.summary["page_charts"]
    assert chart["title"] == "LAN" and chart["over"] is None
    assert _labels(answer, [one["ref"] for one in answer.extras["measures"]]) == ["In", "Out"]
    assert chart["measures"] == [one["ref"] for one in answer.extras["measures"]]
    # a chart is read whole: none of its measures is picked as the usual one
    assert "usual_measure" not in answer.summary
    for measure in _held(store, ctx, chart["measures"]):
        assert (measure.grain.kind, measure.origin.page_chart.title, measure.origin.page_chart.children) == \
            ("vm", "LAN", False)


def test_a_table_title_offers_the_columns_of_the_children_it_lists(run, estate, versioned):
    answer = _offer(run, estate, "FSW1", "ports")
    _no_absence(answer)
    [chart] = answer.summary["page_charts"]
    assert (chart["title"], chart["place"]) == ("Ports", "table")
    assert chart["over"] == {"kind": "physical", "kind_label": "Port", "total": False}
    assert _labels(answer, chart["measures"]) == [row["label"] for row in PORT]
    assert any("NG's table shows each of them the same way" in note for note in answer.notes)


def test_a_word_named_by_a_measure_never_asks_for_titles(run, estate, versioned):
    answer = _offer(run, estate, "FgT1", "sd-wan")
    assert [one["label"] for one in answer.extras["measures"]] == ["SD-WAN"]
    assert "page_charts" not in answer.summary and not _charts_asked(estate)


@pytest.mark.parametrize("query", ["uptime", "wan links"])
def test_counterexample_a_word_no_measure_and_no_title_says_is_still_the_absence(run, estate, versioned, query):
    # "wan links" is a table only NG's page code builds; the definitions do not declare it, so it names nothing
    answer = _offer(run, estate, "FgT1", query)
    assert answer.empty.statement == f"NG's metadata offers no metric or property matching {query!r} for FortiGate Device. This offer did not check stored values."
    assert "page_charts" not in answer.summary


def test_counterexample_an_ng_without_the_route_answers_as_before(run, estate, versioned):
    answer = _offer(run, estate, "FgT1", "wan", charts=False)
    assert answer.empty.statement == "NG's metadata offers no metric or property matching 'wan' for FortiGate Device. This offer did not check stored values."
    assert len(answer.extras["measures"]) == len(METRICS[("fortigate", "device")]) + 2


def test_counterexample_an_ng_that_names_no_revision_is_never_asked_for_titles(run, estate):
    answer = _offer(run, estate, "FgT1", "wan", versioned=False)
    assert answer.empty.statement == "NG's metadata offers no metric or property matching 'wan' for FortiGate Device. This offer did not check stored values."
    assert not _charts_asked(estate)


def test_a_title_narrows_a_whole_kind_with_no_absence(run, estate, store, ctx, versioned):
    _installation(estate.ng)
    answer = run("capabilities", {"scope": {"platform": "vmware", "kind": "vm"}, "query": "lan"},
                 sentence="show lan of all vmware vms").answer
    _no_absence(answer)
    assert "not_offered_on" not in answer.summary
    [chart] = answer.summary["page_charts"]
    assert chart["title"] == "LAN" and chart["over"] is None and chart["platforms"] == ["vmware"]
    assert _labels(answer, chart["measures"]) == ["In", "Out"]
    assert all(one.origin.page_chart.title == "LAN" for one in _held(store, ctx, chart["measures"]))


#: (object, word, NG's title, the children NG says that title counts on the object)
COUNTED = [("FgT1", "wan", "WAN Data [b]", ["wan1", "wan2", "modem"]), ("FSW1", "ports", "Ports", ["port1", "port2"])]


@pytest.mark.parametrize("name, query, title, counted", COUNTED)
def test_the_children_ng_says_its_chart_counts_are_one_set_to_read(run, estate, store, ctx, versioned, name, query,
                                                                    title, counted):
    answer = _offer(run, estate, name, query, members={name: {title: counted}})
    [chart] = answer.summary["page_charts"]
    members = chart["over"]["members_ref"]
    assert chart["over"]["members"] == counted and chart["over"]["members_count"] == len(counted)
    assert answer.refs_out.selection_ref == members
    held = store.get_selection(ctx, members)
    assert held.complete and held.total_count == len(counted)
    assert [store.object_refs_for_item(ctx, one)[0].name for one in held.item_ids] == counted
    [note] = [one for one in answer.notes if title in one]
    assert f"selection_ref {members}" in note and "read_series" in note and "never pick" not in note
    for measure in _held(store, ctx, chart["measures"]):
        assert measure.origin.page_chart.members_ref == members
        assert not schemas.errors(measure.to_json(), "measure-ref")


@pytest.mark.parametrize("older", [False, True])
def test_counterexample_an_ng_that_does_not_say_the_children_makes_no_set(run, estate, store, ctx, versioned, older):
    # a 404 of the object's call, or an older NG that answers the kind's titles without members
    answer = _offer(run, estate, "FgT1", "wan", older=older)
    [chart] = answer.summary["page_charts"]
    assert "members_ref" not in chart["over"] and answer.refs_out.selection_ref is None
    assert all(one.origin.page_chart.members_ref is None for one in _held(store, ctx, chart["measures"]))
    assert not store.list_selections(ctx)[1:]  # only the search's own set
