"""A link to an object's page is the ui_path NG gave for that very object, or none."""

from __future__ import annotations

import logging

import pytest

from pyxbotagent.compose import links
from pyxbotagent.compose.display import NO_NAMES, object_path, row_path
from pyxbotagent.compose.links import (FROM_EARLIER, FROM_NG, NO_PAGE, name_parents, row_ui_path, tally_said, tallying,
                                       ui_path_of)
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity  # noqa: F401 - registers the tools
from pyxbotagent.tools.identity import display_fields, hit_of, parent_cell
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import root_parent

AGENT = "power_02240441-ee9c-fac0-f79c-238a5904a95d"
#: The LPAR NG maps the agent to: its tree shows the agent there, and its list of OS agents names it as mapped_to.
LPAR_PAGE = "/virtualization/power/vm?item_id=02240441-ee9c-fac0-f79c-238a5904a95d"
#: Lab objects beside the page their platform and kind name; NG's UI answers the first three with 404 or 500.
MADE_UP = [("virtualization", "linux", "server", AGENT, f"/virtualization/linux/server?item_id={AGENT}"),
           ("virtualization", "xenserver", "host", "1d55c280-f629-9c35-a959-a9e2c373bf6e",
            "/virtualization/xenserver/host?item_id=1d55c280-f629-9c35-a959-a9e2c373bf6e"),
           ("container", "tanzu", "cluster", "94427502-a678-4b75-b123-b0c61db54630",
            "/container/tanzu/cluster?item_id=94427502-a678-4b75-b123-b0c61db54630"),
           ("virtualization", "vmware", "esxi", "vmware_8d67b8ff-0000-0000-0000-000000000001_esxi_host-2",
            "/virtualization/vmware/esxi-cpu?item_id=vmware_8d67b8ff-0000-0000-0000-000000000001_esxi_host-2")]


def _agent_row(**more):
    return {"item_id": AGENT, "label": "app-lpar-08", "hw_type": "linux", "subsystem": "server",
            "class": "virtualization", **more}


def _listed(*rows: dict) -> list[str | None]:
    """Stores each of NG's rows as a listing does and gives the link each row got."""
    return [display_fields(None, class_=row.get("class"), platform=row["hw_type"], kind=row["subsystem"],
                           item_id=row["item_id"], hit=hit_of(row))["ui_path"] for row in rows]


def _ref(item_id: str, platform: str, kind: str, class_: str = "virtualization") -> ObjectRef:
    return ObjectRef(ref="o_1", item_id=item_id, class_=class_, platform=platform, kind=kind, name=item_id,
                     verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=item_id, from_ref=None, matched_words=None))


@pytest.mark.parametrize("class_, platform, kind, item_id, made_up", MADE_UP)
def test_an_object_ng_gave_no_page_for_gets_no_link(class_, platform, kind, item_id, made_up):
    with tallying() as tally:
        shown = display_fields(None, class_=class_, platform=platform, kind=kind, item_id=item_id)
    assert shown["ui_path"] is None, f"made up {made_up}"
    assert tally_said(tally) == f"link: 1 {NO_PAGE}"
    assert ui_path_of(class_, platform, kind, item_id, class_of=lambda _: class_) is None
    assert object_path(_ref(item_id, platform, kind, class_), NO_NAMES) is None
    assert row_path({"item_id": item_id, "platform": platform, "kind": kind, "class": class_}) is None


def test_the_page_ng_gave_earlier_is_the_link_even_where_platform_and_kind_say_another():
    assert _listed(_agent_row(ui_path=LPAR_PAGE)) == [LPAR_PAGE]
    assert object_path(_ref(AGENT, "linux", "server"), NO_NAMES) == LPAR_PAGE
    with tallying() as tally:
        shown = display_fields(None, class_="virtualization", platform="linux", kind="server", item_id=AGENT)
    assert shown["ui_path"] == LPAR_PAGE and tally_said(tally) == f"link: 1 {FROM_EARLIER}"


def test_ng_saying_later_there_is_no_page_gives_that_row_no_link_and_keeps_its_earlier_word():
    _listed(_agent_row(ui_path=LPAR_PAGE))
    assert _listed(_agent_row(ui_path=None)) == [None]
    assert ui_path_of("virtualization", "linux", "server", AGENT) == LPAR_PAGE


def test_counterexample_a_row_without_the_key_leaves_ngs_earlier_word():
    _listed(_agent_row(ui_path=LPAR_PAGE))
    assert _listed(_agent_row()) == [LPAR_PAGE]
    assert ui_path_of("virtualization", "linux", "server", AGENT) == LPAR_PAGE


def test_counterexample_ngs_own_path_on_the_row_comes_before_its_earlier_word():
    _listed(_agent_row(ui_path=f"/virtualization/linux/server?item_id={AGENT}"))
    with tallying() as tally:
        shown = display_fields(None, class_="virtualization", platform="linux", kind="server", item_id=AGENT,
                               hit=hit_of(_agent_row(ui_path=LPAR_PAGE)))
    assert shown["ui_path"] == LPAR_PAGE and tally_said(tally) == f"link: 1 {FROM_NG}"


def test_a_parent_is_linked_only_by_the_page_ng_gave_for_it():
    vcenter_id = "vmware_8d67b8ff-0000-0000-0000-000000000001"
    row = {"item_id": f"{vcenter_id}_esxi_host-2", "label": "esxi-01.production.lab.local", "hw_type": "vmware",
           "subsystem": "esxi", **root_parent("SIM - vmware", vcenter_id, kind="vcenter", platform="vmware")}
    # the parent as the chat reads it where NG's answer comes in
    name_parents([row])
    assert "link" not in parent_cell(hit_of(row), None)
    vcenter = {"item_id": vcenter_id, "label": "SIM - vmware", "hw_type": "vmware", "subsystem": "vcenter",
               "ui_path": f"/virtualization/vmware/vcenter-totals?item_id={vcenter_id}"}
    assert _listed(vcenter) == [vcenter["ui_path"]]
    assert parent_cell(hit_of(row), None)["link"] == vcenter["ui_path"]


@pytest.mark.parametrize("given", ["", "//elsewhere.example/x", "https://elsewhere.example/x", "vm?item_id=1", 17])
def test_counterexample_a_path_that_is_not_a_page_of_ngs_ui_is_never_kept(given):
    assert _listed(_agent_row(ui_path=given)) == [None]
    assert ui_path_of("virtualization", "linux", "server", AGENT) is None


def test_counterexample_a_row_stored_without_a_path_is_not_looked_up_later():
    # every page of a stored result says the same, whatever NG gives afterwards
    stored = {"item_id": AGENT, "platform": "linux", "kind": "server", "ui_path": None}
    _listed(_agent_row(ui_path=LPAR_PAGE))
    assert row_ui_path(stored) is None
    assert row_ui_path({**stored, "ui_path": LPAR_PAGE}) == LPAR_PAGE


def test_counterexample_the_oldest_pages_go_first_past_the_bound(monkeypatch):
    monkeypatch.setattr(links, "MAX_REMEMBERED", 2)
    _listed(*[{"item_id": f"vm-{number}", "hw_type": "vmware", "subsystem": "vm",
               "ui_path": f"/virtualization/vmware/vm?item_id=vm-{number}"} for number in (1, 2, 3)])
    assert [links.path_given(f"vm-{number}") for number in (1, 2, 3)] == [
        None, "/virtualization/vmware/vm?item_id=vm-2", "/virtualization/vmware/vm?item_id=vm-3"]


#: A few of the lab's virtualization devices as NG's device listing sends them, each with NG's own ui_path.
DEVICES = [_agent_row(ui_path=f"/virtualization/linux/server?item_id={AGENT}"),
           {"item_id": "lx_app_001", "label": "SIM - linux", "hw_type": "linux", "subsystem": "server",
            "class": "virtualization", "ui_path": "/virtualization/linux/server?item_id=lx_app_001"},
           {"item_id": "win_cluster_01", "label": "HV-CLUSTER01", "hw_type": "windows", "subsystem": "cluster",
            "class": "virtualization", "ui_path": "/virtualization/windows/cluster?item_id=win_cluster_01"},
           {"item_id": "win_domain_01", "label": "CORP.LOCAL", "hw_type": "windows", "subsystem": "domain",
            "class": "virtualization", "ui_path": None}]


def test_the_labs_device_listing_links_a_mapped_agent_to_the_lpar_page_ngs_list_names(store, ctx, fake_ng, tctx,
                                                                                      caplog):
    # the lab's call; the mapped agent's own page is one NG's UI answers with 404, so the page NG's list of OS agents
    # shows it on (mapped_to) stands; an agent NG maps to nothing and every other row keep the page NG sent
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "windows",
                                                                      "label": "Windows / Hyper-V"}])
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"devices": True, "class": "virtualization"}, "page": 1, "limit": 1000},
                response={"count": len(DEVICES), "page": 1, "limit": 1000, "items": [dict(row) for row in DEVICES]})
    lpar = {"item_id": LPAR_PAGE.rsplit("=", 1)[1], "label": "app-lpar-08", "class": "virtualization",
            "hw_type": "power", "subsystem": "vm", "ui_path": LPAR_PAGE}
    fake_ng.add("GET", links.OS_AGENTS_PATH, response={"count": 2, "items": [
        {**DEVICES[0], "agent_type": "IBM Power", "mapped_to": lpar}, {**DEVICES[1], "agent_type": "Linux",
                                                                        "mapped_to": None}]})
    caplog.set_level(logging.INFO, logger="pyxbotagent.tools")
    outcome = REGISTRY.call("devices", tctx, store, fake_ng, {"class": "virtualization"})
    assert outcome.ok, outcome.refusal
    stored = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    rows = stored["rows"] if isinstance(stored, dict) else stored
    assert {row["item_id"]: row["ui_path"] for row in rows} == {
        **{row["item_id"]: row["ui_path"] for row in DEVICES}, AGENT: LPAR_PAGE}
    # NG's word stays in the page memory; this caller's links read the LPAR page from it
    assert ui_path_of("virtualization", "linux", "server", AGENT) == f"/virtualization/linux/server?item_id={AGENT}"
    with links.serving(fake_ng, links.caller_of(ctx)):
        assert ui_path_of("virtualization", "linux", "server", AGENT) == LPAR_PAGE
    assert [record.getMessage() for record in caplog.records if " link: " in record.getMessage()] == [
        f"tool devices link: 3 {FROM_NG}, 1 {NO_PAGE}"]
