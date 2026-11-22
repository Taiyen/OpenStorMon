"""The page where NG draws an object's maps is named only when NG's own menu links one."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import relations as rel

SERVICE = Path(__file__).resolve().parents[3] / "src" / "service"
UI_ROUTES = SERVICE.parents[2] / "ui-react" / "src" / "data" / "Routes.ts"
UI_GLOB = SERVICE.parents[2] / "ui-react" / "src" / "util" / "Glob.ts"


def _ref(item_id: str, name: str, platform: str, kind: str, class_: str = "virtualization") -> ObjectRef:
    return ObjectRef(ref="o_1", item_id=item_id, class_=class_, platform=platform, kind=kind, name=name,
                     verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase=name))


def _menu_line(source: str) -> str:
    file, line = source.rsplit(":", 1)
    path = SERVICE / file
    if not path.exists():
        pytest.skip(f"NG's menu source {path} is not beside this service")
    return path.read_text(encoding="utf-8").splitlines()[int(line) - 1]


@pytest.mark.parametrize(("grain", "page"), sorted(rel.OBJECT_MAP_PAGES.items()))
def test_every_object_page_is_the_menu_link_of_its_line(grain, page):
    slug, source = page
    line = _menu_line(source)
    # the link may use the opening group's id (groupedItemId) or the item id alone - both are valid
    assert "'Topology'" in line and any(f"'/{slug}?item_id=' + {held}" in line
                                        for held in ("this.itemId", "groupedItemId")), (grain, line)


@pytest.mark.parametrize(("platform", "source"), sorted(rel.PLATFORM_MAP_PAGES.items()))
def test_every_platform_page_is_the_menu_link_of_its_line(platform, source):
    line = _menu_line(source)
    assert "'Topology'" in line and "this.hwType + '/topology'" in line, (platform, line)


def test_the_path_is_one_ng_ui_routes():
    if not UI_ROUTES.exists() or not UI_GLOB.exists():
        pytest.skip("ui-react is not beside this service")
    assert "MATCH_CLASS_TYPE_ITEM = '/:class/:type/:item'" in UI_ROUTES.read_text(encoding="utf-8")
    assert re.search(r"item\.url\.substring\(item\.url\.lastIndexOf\('/'\)\)", UI_GLOB.read_text(encoding="utf-8"))


def test_a_vcenter_has_its_own_topology_page_and_its_platforms():
    pages = rel.map_pages(_ref("vmware_8d67b8ff-0001", "SIM - vmware", "vmware", "vcenter"))
    assert pages == [
        {"whose": "object", "label": "Topology of SIM - vmware",
         "link": "/virtualization/vmware/vcenter-topology?item_id=vmware_8d67b8ff-0001"},
        {"whose": "platform", "label": "Topology of vmware", "link": "/virtualization/vmware/topology"},
    ]


def test_counterpart_a_kind_without_a_page_gets_only_its_platforms_and_a_platform_without_one_none():
    assert rel.map_pages(_ref("vm-1", "lnx-app-006", "vmware", "vm")) == [
        {"whose": "platform", "label": "Topology of vmware", "link": "/virtualization/vmware/topology"}]
    assert rel.map_pages(_ref("hv-1", "hvehost7", "hyperv", "host")) == []
    assert rel.map_pages(class_="virtualization", platform="hyperv") == []


def test_a_map_of_one_object_carries_the_page_ng_draws_it_on(run, estate):
    vcenter = estate.hold("vc-1", "SIM - vmware", "vmware", "vcenter")
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=[{"type": "vmware-vm-topology", "label": "VM - Storage"}])
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True, "row_item_id": "vc-1"},
                  response=[{"vCenter": "SIM - vmware", "vCenter ID": "vc-1"}])
    answer = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref}}).answer
    # the stored result keeps NG's link for the composer; the model reads which pages there are, never an id
    stored = estate.store.get_result(estate.ctx, answer.refs_out.result_ref)
    assert stored.summary["pages"][0]["link"] == "/virtualization/vmware/vcenter-topology?item_id=vc-1"
    assert answer.summary["pages"][0] == {"whose": "object", "label": "Topology of SIM - vmware"}
    assert any("NG has its own page for the maps of SIM - vmware" in note for note in answer.notes)
