"""An object's link is the page NG gave for it; a topology page is laid out the way NG's UI routes it."""

from __future__ import annotations

from pathlib import Path

import pytest

from pyxbotagent.compose.links import page_path, routes, ui_path_of
from pyxbotagent.tools.identity import display_fields, hit_of
from pyxbotagent.tools.relations import OBJECT_MAP_PAGES

NEXTGEN = Path(__file__).resolve().parents[4]
ROUTES_TS = NEXTGEN / "ui-react" / "src" / "data" / "Routes.ts"
URL_TS = NEXTGEN / "server-nest" / "src" / "service" / "menu" / "menu" / "URL.ts"
CLASSES = {"vmware": "virtualization", "power": "virtualization", "linux": "virtualization",
           "nutanix": "virtualization", "3par": "storage", "sanbrcd": "san", "lancisco": "lan",
           "quantumscalar": "tape", "db2": "database", "morpheus": "cloud", "oracledb": "database",
           "proxmox": "virtualization", "kubernetes": "container"}
UNSENT = object()


def path(platform: str, kind: str, item_id: str, given: object = UNSENT) -> str | None:
    """The link a stored row of the object gets when NG's row gave `given` as its page."""
    row = {"item_id": item_id, "label": item_id, "hw_type": platform, "subsystem": kind, "class": CLASSES.get(platform)}
    if given is not UNSENT:
        row["ui_path"] = given
    return display_fields(None, class_=CLASSES.get(platform), platform=platform, kind=kind, item_id=item_id,
                          hit=hit_of(row))["ui_path"]


def _route_patterns() -> list[list[str]]:
    text = ROUTES_TS.read_text(encoding="utf-8")
    patterns = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("MATCH_") or "=" not in line:
            continue
        value = line.split("=", 1)[1].strip().rstrip(",").strip().strip("'\"")
        if value.startswith("/:class/"):
            patterns.append(value.strip("/").split("/"))
    return patterns


def _matches(ui_path: str, pattern: list[str]) -> bool:
    segments = ui_path.split("?", 1)[0].strip("/").split("/")
    if len(segments) != len(pattern):
        return False
    return all(want.startswith(":") or want == got for want, got in zip(pattern, segments))


#: The pages the chat lays out itself: the topology pages, and one page of a class NG routes under /type.
LAID_OUT = [(CLASSES[platform], platform, word, f"{kind}-1") for (platform, kind), (word, _) in OBJECT_MAP_PAGES.items()]
LAID_OUT.append(("san", "sanbrcd", "switch-topology", "sw-1"))


@pytest.mark.skipif(not ROUTES_TS.exists(), reason="NG's UI source is not beside this service")
def test_every_path_has_the_shape_ngs_ui_routes():
    patterns = _route_patterns()
    assert [":class", ":type", ":item"] in patterns and [":class", "type", ":type", ":item"] in patterns
    for class_, platform, word, item_id in LAID_OUT:
        made = page_path(class_, platform, word, item_id)
        assert made is not None and made.startswith("/") and not made.startswith("//"), (platform, word)
        assert "/api/menu/" not in made
        assert any(_matches(made, pattern) for pattern in patterns), made


def test_san_lan_tape_and_storage_pages_sit_under_type():
    for class_ in sorted(set(CLASSES.values())):
        made = page_path(class_, "one", "page", "i-1")
        assert ("/type/" in made) == (class_ in ("san", "lan", "tape", "storage")), made
    assert page_path("san", "sanbrcd", "sanport-data", "s-1") == "/san/type/sanbrcd/sanport-data?item_id=s-1"
    assert page_path("storage", "3par", "pool", "p-1") == "/storage/type/3par/pool?item_id=p-1"


def test_ngs_page_words_and_rewrites_are_followed_on_a_copy():
    # NG's own page words and rewrites stay as NG gave them, and none is made where NG gave no page
    given = [("vmware", "esxi", "e-1", "/virtualization/vmware/esxi-cpu?item_id=e-1"),
             ("vmware", "esxi_vm", "vmware_a_esxi_h-1_vm_50001", "/virtualization/vmware/vm?item_id=50001"),
             ("linux", "linux", "nohmc_abc", "/virtualization/power/agentstandalone?item_id=nohmc_abc"),
             ("morpheus", "cloud", "c-1", "/cloud/morpheus/clusters-totals?item_id=c-1_clusters"),
             ("morpheus", "cloud", "c-1_clusters", "/cloud/morpheus/clusters-totals?item_id=c-1_clusters")]
    for platform, kind, item_id, page in given:
        assert path(platform, kind, item_id) is None, (platform, kind, item_id)
        assert path(platform, kind, item_id, page) == page


def test_a_kind_without_a_page_has_no_path():
    # NG keeps these kinds without a page and says so, and no path is made up for them
    assert path("vmware", "datastore_vm", "dv-1", None) is None
    assert path("nutanix", "host_vm", "hv-1", None) is None
    assert path("quantumscalar", "slot", "sl-1", None) is None
    # a kind with an empty word in NG's table keeps the page NG gives it
    assert path("db2", "bufferpool", "b-1", "/database/db2/bufferpool?item_id=b-1") == \
        "/database/db2/bufferpool?item_id=b-1"
    # unknown class gets no path rather than a guessed one
    assert ui_path_of(None, "vmware", "vm", "vm-1") is None
    assert ui_path_of("virtualization", "vmware", "vm", "") is None


def _ui_path_of(cls: str, hw_type: str, page: str, item_id: str) -> str | None:
    # mirrors NG's common/ui-path.ts uiPathOf
    if not (cls and hw_type and page and item_id):
        return None
    by_type = cls in ("san", "lan", "tape", "storage")
    return f"/{cls}{'/type' if by_type else ''}/{hw_type}/{page}?item_id={item_id}"


def test_an_item_id_goes_into_the_path_as_ng_writes_it():
    # id goes in untouched, unescaped, matching NG's own ui_path byte for byte
    item_id = "vmware:esxi-04.dr.lab.local:host-17"
    made = page_path("virtualization", "vmware", "esxi-cpu", item_id)
    assert made == "/virtualization/vmware/esxi-cpu?item_id=vmware:esxi-04.dr.lab.local:host-17"
    assert "%3A" not in made
    assert made == _ui_path_of("virtualization", "vmware", "esxi-cpu", item_id)
    assert page_path("storage", "3par", "pool", "p:1") == _ui_path_of("storage", "3par", "pool", "p:1")
    # NG's own page for such an id is kept byte for byte
    assert path("vmware", "esxi", item_id, made) == made
    # copies NG's own (broken) link for ids with query-special characters, on purpose
    assert page_path("virtualization", "vmware", "vm", "a b&c") == "/virtualization/vmware/vm?item_id=a b&c"


def test_a_plain_item_id_is_unchanged():
    made = page_path("virtualization", "vmware", "vm", "vm-1")
    assert made == "/virtualization/vmware/vm?item_id=vm-1"
    assert made == _ui_path_of("virtualization", "vmware", "vm", "vm-1")


@pytest.mark.skipif(not URL_TS.exists(), reason="NG's source is not beside this service")
def test_the_table_says_which_ng_source_it_was_copied_from():
    table = routes()
    assert table["source"].startswith("server-nest/src/service/menu/menu/URL.ts")
    assert len(table["source_sha256"]) == 64
    text = URL_TS.read_text(encoding="utf-8")
    words = {word for by_kind in table["transformed"].values() for word in by_kind.values() if word}
    assert all(f"'{word}'" in text or f'"{word}"' in text for word in words)
