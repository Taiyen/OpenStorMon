"""A page's path comes from NG's own row when present; a row without it takes the page NG gave earlier."""

from __future__ import annotations

import json
from pathlib import Path

from pyxbotagent.compose.links import (CHECKED_INSTALLATIONS, FROM_EARLIER, FROM_NG, NO_PAGE, object_rows_of, page_path,
                                 table_still_needed, tally_said, tallying, ui_path_of)
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.identity import DISPLAY_FIELDS, display_fields, hit_of
from pyxbotagent.tools.relations import OBJECT_MAP_PAGES, map_pages

RECORDED = Path(__file__).resolve().parents[1] / "fixtures" / "ng" / "links"


def _recorded() -> dict[str, list]:
    """The NG answers recorded from each installation (fixtures/ng/links/<installation>.json)."""
    samples: dict[str, list] = {}
    for path in sorted(RECORDED.glob("*.json")):
        document = json.loads(path.read_text(encoding="utf-8"))
        samples[path.stem] = [one.get("response") for one in document.get("recordings") or []]
    return samples


def test_links_table_is_still_needed():
    """Goes red once every installation sends ui_path on every object row, so no row waits for NG's earlier page."""
    samples = _recorded()
    assert "lab40" in samples and object_rows_of(samples["lab40"][0]) != []
    assert table_still_needed(samples)


def test_the_table_goes_only_when_every_installation_sends_the_path_in_every_row():
    row = {"item_id": "i-1", "hw_type": "vmware", "subsystem": "vm", "ui_path": "/virtualization/vmware/vm?item_id=i-1"}
    no_page = {"item_id": "i-2", "hw_type": "vmware", "subsystem": "datastore_vm", "ui_path": None}
    old = {"item_id": "i-3", "hw_type": "vmware", "subsystem": "vm"}
    everywhere = {name: [{"items": [row, no_page]}] for name in CHECKED_INSTALLATIONS}
    # a null path is NG saying there is no page: it counts as sent
    assert table_still_needed(everywhere) is False
    # counter-cases: one row without the key, one installation without a recording, one without object rows
    assert table_still_needed({**everywhere, "lab40": [{"items": [row, old]}]})
    assert table_still_needed({name: everywhere[name] for name in CHECKED_INSTALLATIONS[:1]})
    assert table_still_needed({**everywhere, "live39": [{"items": []}]})
    # the parents a search row carries are object rows too
    parent = {"item_id": "p-1", "hw_type": "vmware", "subsystem": "cluster"}
    assert object_rows_of({"items": [{**row, "parents": [parent]}]})[-1] == parent


def test_ngs_own_path_and_labels_come_before_the_metadata_and_the_table():
    row = {"item_id": "ds-1", "label": "vmfs-01", "hw_type": "vmware", "subsystem": "datastore",
           "class": "virtualization", "class_label": "Server", "hw_type_label": "VMware",
           "subsystem_label": "Datastore", "ui_path": "/virtualization/vmware/datastore?item_id=ds-1"}
    hit = hit_of(row)
    with tallying() as tally:
        shown = display_fields(None, class_="virtualization", platform="vmware", kind="datastore",
                               item_id="ds-1", hit=hit)
    assert shown == {"class_label": "Server", "platform_label": "VMware", "kind_label": "Datastore",
                     "ui_path": "/virtualization/vmware/datastore?item_id=ds-1"}
    assert tally_said(tally) == f"link: 1 {FROM_NG}"


def test_a_null_path_from_ng_is_no_page_for_its_row_and_keeps_the_page_ng_gave_earlier():
    # NG gave the VM a page before; NG saying null now is taken as NG says it
    row = {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "class": "virtualization"}
    display_fields(None, class_="virtualization", platform="vmware", kind="vm", item_id="vm-1",
                   hit=hit_of({**row, "ui_path": "/virtualization/vmware/vm?item_id=vm-1"}))
    assert ui_path_of("virtualization", "vmware", "vm", "vm-1") == "/virtualization/vmware/vm?item_id=vm-1"
    hit = hit_of({**row, "ui_path": None})
    with tallying() as tally:
        shown = display_fields(None, class_="virtualization", platform="vmware", kind="vm", item_id="vm-1",
                               hit=hit)
    assert shown["ui_path"] is None and tally_said(tally) == f"link: 1 {NO_PAGE}"
    assert ui_path_of("virtualization", "vmware", "vm", "vm-1") == "/virtualization/vmware/vm?item_id=vm-1"


def test_a_row_without_the_key_gets_the_page_ng_gave_earlier_and_the_log_says_so():
    row = {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "class": "virtualization"}
    display_fields(None, class_="virtualization", platform="vmware", kind="vm", item_id="vm-1",
                   hit=hit_of({**row, "ui_path": "/virtualization/vmware/vm?item_id=vm-1"}))
    hit = hit_of(row)
    with tallying() as tally:
        shown = display_fields(None, class_="virtualization", platform="vmware", kind="vm", item_id="vm-1",
                               hit=hit)
        # the same object written twice (its row and its ref) is one object in the log line
        display_fields(None, class_="virtualization", platform="vmware", kind="vm", item_id="vm-1", hit=hit)
    assert shown["ui_path"] == "/virtualization/vmware/vm?item_id=vm-1"
    assert shown["platform_label"] is None and shown["kind_label"] is None
    assert tally_said(tally) == f"link: 1 {FROM_EARLIER}"


def test_a_db2_bufferpool_opens_its_page_as_ngs_menu_does():
    # the page NG's row gives is kept as NG gives it
    pool = {"item_id": "b-1", "label": "IBMDEFAULTBP", "hw_type": "db2", "subsystem": "bufferpool",
            "class": "database", "ui_path": "/database/db2/bufferpool?item_id=b-1"}
    assert display_fields(None, class_="database", platform="db2", kind="bufferpool", item_id="b-1",
                          hit=hit_of(pool))["ui_path"] == "/database/db2/bufferpool?item_id=b-1"
    assert ui_path_of("database", "db2", "bufferpool", "b-1") == "/database/db2/bufferpool?item_id=b-1"
    # counter-case: a kind NG keeps without a page still has none
    assert ui_path_of("virtualization", "vmware", "datastore_vm", "x-1") is None


def test_a_page_is_laid_out_in_one_place_with_type_for_san_lan_tape_and_storage():
    assert page_path("san", "sanbrcd", "switch-topology", "sw-1") == "/san/type/sanbrcd/switch-topology?item_id=sw-1"
    assert page_path("storage", "3par", "topology") == "/storage/type/3par/topology"
    # the id is written as NG's uiPathOf writes it, untouched
    assert page_path("virtualization", "vmware", "esxi-topology", "vmware:e-1") == \
        "/virtualization/vmware/esxi-topology?item_id=vmware:e-1"
    # half a path is no path
    assert page_path(None, "vmware", "topology") is None and page_path("virtualization", "vmware", None) is None


def test_map_pages_are_laid_out_by_the_one_layout():
    platform, kind = next(iter(OBJECT_MAP_PAGES))
    obj = ObjectRef(ref="o_1", item_id="id 1", class_="virtualization", platform=platform, kind=kind, name="x",
                    verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="x"))
    pages = map_pages(obj)
    assert pages[0]["link"] == page_path("virtualization", platform, OBJECT_MAP_PAGES[(platform, kind)][0], "id 1")
    # an object without a class gets no made-up link
    assert [one for one in map_pages(obj.model_copy(update={"class_": None})) if one["whose"] == "object"] == []


def test_related_objects_are_stored_with_ngs_labels_and_path_and_the_model_reads_neither(run, estate, store, ctx):
    switch = estate.hold("id-sw1", "sw01", "sanbrcd", "switch")
    ported = {**estate.related("id-p1", "port1", "sanbrcd", "sanport"), "class": "san", "class_label": "SAN",
              "hw_type_label": "Brocade", "subsystem_label": "Port",
              "ui_path": "/san/type/sanbrcd/sanport-data?item_id=id-p1"}
    unpaged = {**estate.related("id-f1", "fab-a", "sanbrcd", "fabric"), "class": "san", "ui_path": None}
    old = {**estate.related("id-p2", "port2", "sanbrcd", "sanport"), "class": "san"}
    estate.relations("id-sw1", {"direction": "children"}, [ported, unpaged, old])
    outcome = run("relations", {"object_ref": switch.ref, "direction": "children"})
    assert outcome.ok, outcome.refusal
    stored = {row["item_id"]: row for row in store.read_result_data(ctx, outcome.answer.refs_out.result_ref)}
    assert (stored["id-p1"]["platform_label"], stored["id-p1"]["kind_label"], stored["id-p1"]["class_label"]) == (
        "Brocade", "Port", "SAN")
    assert stored["id-p1"]["ui_path"] == "/san/type/sanbrcd/sanport-data?item_id=id-p1"
    assert stored["id-f1"]["ui_path"] is None
    assert stored["id-p2"]["ui_path"] is None
    for row in outcome.answer.rows:
        assert not set(row) & set(DISPLAY_FIELDS) and "item_id" not in row
