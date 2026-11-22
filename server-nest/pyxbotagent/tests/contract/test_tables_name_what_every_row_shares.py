"""A table of objects names its subject in its title: what every row shares (class, platform, kind, parent) is said
once there and left out of the rows (kept for the export); a Parent cell is a link only where NG gave the parent's
id. Decided from the stored result, so the block and every later page agree."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core.parts import Coverage, CoveragePlatform, Narrowed
from pyxbotagent.core.refs import Column, Subject
from pyxbotagent.tools.identity import LISTING_COLUMNS
from pyxbotagent.tools.relations import OBJECT_COLUMNS

CONTEXT = ("class", "platform", "kind", "parent")
NAMES = DisplayNames()


def _row(index: int, *, platform: str = "compellent", platform_label: str | None = "Dell Compellent",
         kind: str = "host", kind_label: str | None = "Host", class_: str = "storage",
         class_label: str | None = "Storage", parent: str | None = "compellent01", parent_id: str | None = "cmp-1",
         **extra: Any) -> dict[str, Any]:
    row: dict[str, Any] = {"item_id": f"{kind}-{index}", "name": f"{kind}{index:02d}", "class": class_,
                           "platform": platform, "kind": kind, "parent": parent, **extra}
    for key, label in (("class", class_label), ("platform", platform_label), ("kind", kind_label)):
        if label:
            row[f"{key}_label"] = label
    if parent and parent_id:
        row["parent_cell"] = {"text": parent, "item_id": parent_id}
    return row


def _listing(world, rows: list[dict[str, Any]], *, tool: str = "list_objects", count: int | None = None,
             complete: bool = True, columns: list[Column] = LISTING_COLUMNS, **fields: Any):
    return world.result(tool, {"rows": rows}, columns=list(columns), summary={"count": len(rows) if count is None
                                                                               else count},
                        complete=complete, rows=len(rows), **fields)


def _count(world, result) -> dict[str, Any]:
    message = world.compose({"kind": "count", "result_refs": [result.ref]}, names=NAMES)
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    return table


def _shown(table: dict[str, Any]) -> dict[str, str | None]:
    return {one["key"]: one.get("show") for one in table["config"]["columns"]}


def test_eight_hosts_of_one_array_are_titled_by_what_they_share_and_the_rows_leave_it_out(world):
    rows = [_row(index) for index in range(8)]
    result = _listing(world, rows)
    table = _count(world, result)
    assert table["title"] == "8 Dell Compellent Hosts on compellent01"
    shown = _shown(table)
    assert all(shown[key] == "export" for key in CONTEXT) and shown["name"] is None
    # the row shape and the export are unchanged: every column keeps its cells
    assert all(len(row) == 5 for row in table["config"]["rows_inline"])
    page = page_of(result, world.store.read_result_data(world.ctx, result.ref), access_checked_at=world.clock())
    assert page["columns"] == table["config"]["columns"]
    assert page["rows"][0][4] == {"text": "compellent01", "item_id": "cmp-1"}


def test_two_members_of_a_custom_group_are_titled_by_their_kind_and_the_group(world):
    rows = [_row(index, platform="veeambr", platform_label="Veeam B&R 13", kind="sorepo",
                 kind_label="Scale-Out Repository", class_="backup", class_label="Backup", parent=None)
            for index in range(2)]
    result = _listing(world, rows, tool="custom_groups", columns=OBJECT_COLUMNS, args={"op": "members"},
                      subject=Subject(scope={"custom_group": {"id": "g-1", "name": "SOR"}}))
    table = _count(world, result)
    assert table["title"] == "2 Veeam B&R 13 Scale-Out Repositories in custom group SOR"
    assert all(_shown(table)[key] == "export" for key in ("class", "platform", "kind"))


def test_a_ranking_of_volumes_of_one_array_says_them_whose_they_are_and_of_how_many(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="compellent", kind="volume")
    rows = [_row(index, kind="volume", kind_label="Volume", value=float(100 - index), unit="IOPS")
            for index in range(13)]
    columns = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
               Column(key="kind", label="Kind", kind="text"), Column(key="parent", label="Parent", kind="link"),
               Column(key="value", label="IO", unit="IOPS", kind="number")]
    result = world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=13,
                          args={"measure_ref": io.ref, "ordering": {"direction": "desc", "limit": 5}},
                          window=world.window(), subject=Subject(measure_refs=[io.ref]))
    message = world.compose({"kind": "ranking", "result_refs": [result.ref], "top_n": 5}, names=NAMES)
    [table] = message["blocks"]
    assert table["title"] == "Top 5 of 13 Dell Compellent Volumes on compellent01 by IO"
    shown = _shown(table)
    assert (shown["platform"], shown["kind"], shown["parent"], shown["value"]) == ("export", "export", "export", None)
    # the claim keeps its own words; the table's title is where the whole is said
    assert message["claims"][0]["text"].endswith("; of 13.")
    whole = world.result("read_metrics", {"rows": rows[:5]}, columns=columns, values_mode="avg", rows=5,
                         args={"measure_ref": io.ref, "ordering": {"direction": "desc", "limit": 5}},
                         window=world.window(), subject=Subject(measure_refs=[io.ref]))
    [ranked] = world.compose({"kind": "ranking", "result_refs": [whole.ref]}, names=NAMES)["blocks"]
    assert ranked["title"] == "Top 5 Dell Compellent Volumes on compellent01 by IO"


def _vms_ranked(world, labels: dict[str, str], *, names: DisplayNames | None = None, message: bool = False):
    """The top 5 of 309 VMs read over Power and VMware, NG answering only the five, all LPARs on one server; the
    title they get. `names` stands for what the runner reads before composing (every covered platform's labels)."""
    cpu = world.metric("cpu_percent", label="CPU", unit="percent", shortcut="%", platform="power", kind="vm")
    rows = [_row(index, platform="power", platform_label="IBM Power", kind="vm", kind_label=labels["power"],
                 class_="server", class_label="Server", parent="p10-srv-01", parent_id="p10-1",
                 value=float(96 - index), unit="%") for index in range(5)]
    columns = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
               Column(key="kind", label="Kind", kind="text"), Column(key="parent", label="Parent", kind="link"),
               Column(key="value", label="CPU", unit="%", kind="number")]
    coverage = Coverage(platforms=[CoveragePlatform(platform=one, kind="vm", status="covered", key="cpu_percent")
                                   for one in ("power", "vmware")])
    result = world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=5,
                          args={"measure_ref": cpu.ref, "ordering": {"direction": "desc", "limit": 5}},
                          narrowed=Narrowed(by="top 5", asked=309, outside=304), window=world.window(),
                          subject=Subject(measure_refs=[cpu.ref]), coverage=coverage)
    names = names or DisplayNames(kinds={(platform, "vm"): label for platform, label in labels.items()})
    composed = world.compose({"kind": "ranking", "result_refs": [result.ref]}, names=names)
    if message:
        return composed
    [table] = composed["blocks"]
    return table["title"]


def test_a_cut_over_several_platforms_is_never_titled_by_the_kind_label_only_its_shown_rows_wear(world):
    # 5 Oct: "Top 5 of 309 LPARs by CPU %" over the VMs of every platform; the five shown were LPARs
    assert _vms_ranked(world, {"power": "LPAR", "vmware": "VM"}) == "Top 5 of 309 objects by CPU"


def test_counterexample_a_kind_label_every_platform_read_wears_stays_in_the_title(world):
    assert _vms_ranked(world, {"power": "VM", "vmware": "VM"}) == "Top 5 of 309 VMs by CPU"


def test_the_runner_reads_the_labels_of_every_platform_a_read_covered(world):
    # review of 5 Oct: names held only the shown rows' platform, so the check never saw VMware's label
    from pyxbotagent.compose.display import grains_in

    _vms_ranked(world, {"power": "LPAR", "vmware": "VM"})
    assert {("power", "vm"), ("vmware", "vm")} <= set(grains_in(world.store, world.ctx))


def test_counterexample_mixed_platforms_stay_shown_and_a_shared_class_names_the_title(world):
    rows = [_row(0, platform="3par", platform_label="HPE 3PAR", kind="pool", kind_label="Pool", parent=None),
            _row(1, platform="compellent", kind="pool", kind_label="Pool", parent=None)]
    table = _count(world, _listing(world, rows))
    assert table["title"] == "2 Storage Pools"
    shown = _shown(table)
    assert shown["platform"] is None and shown["class"] == "export" and shown["kind"] == "export"
    mixed = [_row(0, platform="3par", platform_label="HPE 3PAR", kind="pool", kind_label="Pool", parent=None),
             _row(1, kind="volume", kind_label="Volume", parent=None)]
    assert _count(world, _listing(world, mixed))["title"] == "2 Storage objects"


def test_counterexample_keys_ng_gave_no_label_for_are_never_folded_nor_said(world):
    rows = [_row(index, platform_label=None, kind_label=None, class_label=None, parent=None) for index in range(3)]
    table = _count(world, _listing(world, rows))
    assert table["title"] == "3 objects"
    # the platform tells the class, so the class goes to the export; the keys are said as words, never folded
    assert all(_shown(table)[key] is None for key in ("platform", "kind")) and _shown(table)["class"] == "export"
    assert "compellent" not in table["title"] and "host" not in table["title"]


def test_counterexample_one_row_or_part_of_a_listing_folds_nothing(world):
    single = _count(world, _listing(world, [_row(0), _row(1)][:1]))
    assert all(_shown(single)[key] is None for key in ("platform", "kind", "parent"))
    rows = [_row(index) for index in range(30)]
    partial = _count(world, _listing(world, rows, tool="find_by_address", count=34, complete=False,
                                     args={"address": "10.0.0."}))
    assert partial["title"] == "34 objects with a matching address, 30 listed"
    assert all(_shown(partial)[key] is None for key in ("platform", "kind", "parent"))


def test_a_parent_column_links_only_where_ng_named_the_parent_by_its_id(world):
    named_only = [_row(index, parent=f"host-{index}", parent_id=None) for index in range(3)]
    result = _listing(world, named_only)
    table = _count(world, result)
    [parent] = [one for one in table["config"]["columns"] if one["key"] == "parent"]
    assert parent["kind"] == "text"
    # the stored result keeps what the tool declared; only what is sent says what the cells hold
    assert [one.kind for one in result.columns if one.key == "parent"] == ["link"]
    linked = named_only[:2] + [_row(2, parent="host-2", parent_id="h-2")]
    [kept] = [one for one in _count(world, _listing(world, linked))["config"]["columns"] if one["key"] == "parent"]
    assert kept["kind"] == "link"


def test_a_folded_parent_whose_name_reads_like_a_program_word_keeps_the_title(world):
    rows = [_row(index, parent="api_key", parent_id="k-1") for index in range(2)]
    table = _count(world, _listing(world, rows))
    assert table["title"] == "2 Dell Compellent Hosts on api_key"


def test_what_passed_a_filter_is_titled_with_how_many_were_checked(world):
    rows = [_row(index, value=95.0 + index) for index in range(3)]
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="compellent", kind="host")
    columns = LISTING_COLUMNS + [Column(key="value", label="IO", unit="IOPS", kind="number")]
    result = world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=3,
                          args={"measure_ref": io.ref, "filter": {"op": "gt", "value": 90}},
                          narrowed=Narrowed(by="IO above 90 IOPS", asked=13, outside=10), window=world.window(),
                          subject=Subject(measure_refs=[io.ref]))
    table = _count(world, result)
    assert table["title"] == ("3 Dell Compellent Hosts on compellent01 with average IO above 90 IOPS at any sample "
                              "today so far, of 13 checked")
    unfiltered = _count(world, _listing(world, [_row(index) for index in range(3)]))
    assert ", of" not in unfiltered["title"]


def test_objects_said_to_exist_from_one_listing_are_its_table_titled_by_what_it_lists(world):
    rows = [_row(index) for index in range(4)]
    result = _listing(world, rows)
    message = world.compose(*[{"kind": "existence", "result_refs": [result.ref], "row": {"position": index}}
                              for index in range(2)], names=NAMES)
    [table] = message["blocks"]
    assert table["type"] == "table" and table["title"] == "4 Dell Compellent Hosts on compellent01"
    [single] = world.compose({"kind": "existence", "result_refs": [result.ref], "row": {"position": 0}},
                             names=NAMES)["blocks"]
    assert single["type"] == "text" and single["title"] is None


def test_a_tie_over_several_platforms_counts_objects_not_the_label_of_the_rows_shown(world):
    # 5 Oct, morning: "No LPAR ranks above another by CPU %: at least 10 of the 309 LPARs have the same 100 %"
    cpu = world.metric("cpu_percent", label="CPU", unit="percent", shortcut="%", platform="power", kind="vm")
    rows = [_row(index, platform="power", platform_label="IBM Power", kind="vm", kind_label="LPAR", class_="server",
                 class_label="Server", parent="p10-srv-01", parent_id="p10-1", value=100.0, unit="%")
            for index in range(7)]
    columns = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
               Column(key="kind", label="Kind", kind="text"), Column(key="parent", label="Parent", kind="link"),
               Column(key="value", label="CPU", unit="%", kind="number")]
    coverage = Coverage(platforms=[CoveragePlatform(platform=one, kind="vm", status="covered", key="cpu_percent")
                                   for one in ("power", "vmware")])
    names = DisplayNames(kinds={("power", "vm"): "LPAR", ("vmware", "vm"): "VM"})
    result = world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=7,
                          args={"measure_ref": cpu.ref, "ordering": {"direction": "desc", "limit": 7}},
                          window=world.window(), subject=Subject(measure_refs=[cpu.ref]), coverage=coverage)
    [claim] = world.compose({"kind": "ranking", "result_refs": [result.ref]}, names=names)["claims"]
    assert claim["text"].startswith("No object ranks above another by CPU, today so far ("), claim["text"]
    assert claim["text"].endswith("): all 7 objects have the same 100 %."), claim["text"]


def _under_a_vcenter(world, parent: str, parent_id: str) -> dict:
    """The top 5 of 309 VMs read under vCenter vc-north, NG answering only the five, all under one parent."""
    vcenter = world.obj("vc-north", "vc-1", kind="vcenter")
    cpu = world.metric("cpu_percent", label="CPU", unit="percent", shortcut="%", platform="vmware", kind="vm")
    rows = [_row(index, platform="vmware", platform_label="VMware", kind="vm", kind_label="VM", class_="server",
                 class_label="Server", parent=parent, parent_id=parent_id, value=float(96 - index), unit="%")
            for index in range(5)]
    columns = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
               Column(key="kind", label="Kind", kind="text"), Column(key="parent", label="Parent", kind="link"),
               Column(key="value", label="CPU", unit="%", kind="number")]
    result = world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=5,
                          args={"measure_ref": cpu.ref, "ordering": {"direction": "desc", "limit": 5},
                                "subject": {"scope": {"kind": "vm", "container_ref": vcenter.ref}}},
                          narrowed=Narrowed(by="top 5", asked=309, outside=304), window=world.window(),
                          subject=Subject(measure_refs=[cpu.ref]))
    names = DisplayNames(kinds={("vmware", "vm"): "VM"}, platforms={"vmware": "VMware"})
    return world.compose({"kind": "ranking", "result_refs": [result.ref]}, names=names)


def test_a_cut_under_a_container_never_says_a_deeper_parent_only_its_shown_rows_share(world):
    # review of 5 Oct: "Top 5 of 309 VMware VMs on esx-1" read under vc-north
    [table] = _under_a_vcenter(world, "esx-1", "esx-1")["blocks"]
    assert "esx-1" not in table["title"], table["title"]


def test_counterexample_the_container_itself_as_the_shared_parent_stays_in_the_title(world):
    [table] = _under_a_vcenter(world, "vc-north", "vc-1")["blocks"]
    assert table["title"].endswith("on vc-north by CPU"), table["title"]


def test_a_ranking_over_several_platforms_says_what_its_total_counts(world):
    # review of 5 Oct: the claim kept "Top 5 LPARs by CPU …; of 309." over the VMs of every platform
    [claim] = _vms_ranked(world, {"power": "LPAR", "vmware": "VM"}, message=True)["claims"]
    assert claim["text"].startswith("Top 5 LPARs by CPU") and claim["text"].endswith("; of 309 objects."), claim["text"]
    [same] = _vms_ranked(world, {"power": "VM", "vmware": "VM"}, message=True)["claims"]
    assert same["text"].endswith("; of 309."), same["text"]
