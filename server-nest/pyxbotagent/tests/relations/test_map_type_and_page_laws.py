"""Map type and target page follow only from what NG itself confirms, never a guess."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import relations as rel

TYPES = [{"type": "vmware-vm-topology", "label": "VM - Storage"},
         {"type": "vmware-esxi-topology", "label": "ESXi - SAN Switch"}]
VC = "vmware_vc-1"
SERVICE = Path(__file__).resolve().parents[3] / "src" / "service"
MENU = SERVICE / "menu" / "menu"


def _types(estate) -> None:
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=TYPES)


def _message(ctx, store, fake_ng, clock, drafts, *, fresh=(), refusals=()) -> dict:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(fresh), refusals=list(refusals))
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_a_map_the_words_do_not_name_is_asked_about_never_drawn(run, estate):
    vcenter = estate.hold(VC, "SIM - vmware", "vmware", "vcenter")
    _types(estate)
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref}},
                  sentence="Show SIM - vmware topology.")
    assert outcome.refusal_code == "ambiguous_subject"
    assert outcome.refusal.detail["types"] == TYPES and "exporter/topology" not in estate.paths("POST")


def test_counterpart_a_map_named_by_its_label_or_picked_is_drawn(run, estate):
    vcenter = estate.hold(VC, "SIM - vmware", "vmware", "vcenter")
    _types(estate)
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True, "row_item_id": VC}, response=[])
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True}, response=[])
    named = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref}},
                sentence="Show the VM - Storage topology of SIM - vmware.")
    assert named.ok, named.to_json()
    _types(estate)
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True, "row_item_id": VC}, response=[])
    estate.ng.add("POST", "exporter/topology", body={"type": "vmware-vm-topology", "format": "json",
                                                     "includeItemIds": True}, response=[])
    picked = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref}}, sentence=None)
    assert picked.ok, picked.to_json()


def test_the_question_which_map_is_labelled_from_the_refusal_alone(ctx, store, fake_ng, clock):
    refused = SeenRefusal.of("topology", "ambiguous_subject", "NG draws 2 maps for SIM - vmware.",
                             detail={"types": TYPES})
    question = {"kind": "question", "result_refs": [],
                "question": {"text": "", "why": "other", "allow_free_text": True,
                             "options": [{"value": "vmware-vm-topology"}, {"value": "vmware-esxi-topology"},
                                         {"value": "made-up-topology"}]}}
    message = _message(ctx, store, fake_ng, clock, [question], refusals=[refused])
    [block] = message["blocks"]
    assert block["type"] == "question"
    # only the two types the refusal listed get labels; an unlisted type is dropped
    assert [one["label"] for one in block["config"]["options"]] == ["VM - Storage", "ESXi - SAN Switch"]


def test_the_page_of_an_object_is_its_own_page_from_a_read_made_for_it(run, estate, store, ctx, fake_ng, clock):
    estate.architecture()
    vcenter = estate.hold(VC, "SIM - vmware", "vmware", "vcenter")
    _types(estate)
    answer = run("list_topology_types", {"class": "virtualization", "platform": "vmware",
                                         "object_ref": vcenter.ref}).answer
    assert answer.extras["pages"][0]["whose"] == "object"
    message = _message(ctx, store, fake_ng, clock, [{"kind": "existence", "entity_kind": "page",
                                                     "result_refs": [answer.refs_out.result_ref],
                                                     "subject": {"object_refs": [vcenter.ref]}}],
                       fresh={answer.refs_out.result_ref})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["details"]["whose"] == "object"
    assert claim["details"]["link"] == f"/virtualization/vmware/vcenter-topology?item_id={VC}"


def test_counterpart_a_read_of_the_platform_never_names_the_page_of_an_object(run, estate, store, ctx, fake_ng,
                                                                               clock):
    estate.architecture()
    vcenter = estate.hold(VC, "SIM - vmware", "vmware", "vcenter")
    _types(estate)
    answer = run("list_topology_types", {"class": "virtualization", "platform": "vmware"}).answer
    message = _message(ctx, store, fake_ng, clock, [{"kind": "existence", "entity_kind": "page",
                                                     "result_refs": [answer.refs_out.result_ref],
                                                     "subject": {"object_refs": [vcenter.ref]}}],
                       fresh={answer.refs_out.result_ref})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert "/virtualization/vmware/topology" not in str(message)


def _ref(platform: str, kind: str, class_: str) -> ObjectRef:
    return ObjectRef(ref="o_1", item_id="lib-1", class_=class_, platform=platform, kind=kind, name="lib01",
                     verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="named", phrase="lib01"))


def test_a_power_server_and_a_kubernetes_cluster_have_their_own_pages():
    assert rel.map_pages(_ref("power", "server", "power"))[0]["link"] == "/power/power/server-topology?item_id=lib-1"
    assert rel.map_pages(_ref("kubernetes", "cluster", "containers"))[0]["whose"] == "object"


def test_a_page_ngs_menu_has_that_is_not_linked_here_is_never_said_to_be_missing():
    assert rel.page_not_linked("quantumscalar") is not None
    # the counter-case: vmware links every object page it has, so for a datastore NG has none
    assert rel.page_not_linked("vmware") is None
    assert [one["whose"] for one in rel.map_pages(_ref("vmware", "datastore", "virtualization"))] == ["platform"]


def _object_topology_links() -> list[str]:
    """Every line of NG's menu that links the topology page of one object, as file:line."""
    if not MENU.exists():
        pytest.skip("NG's menu is not beside this service")
    found = []
    for path in sorted(MENU.rglob("*.ts")):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            code = line.strip()
            if code.startswith("//") or "Topology" not in code or "MenuLink(" not in code:
                continue
            if re.search(r"topology\?item_id=", code) or "createMenuLink('Topology'" in code:
                found.append(f"{path.relative_to(SERVICE)}:{number}")
    return found


def test_every_object_topology_link_of_ngs_menu_is_composed_or_listed_as_not_linked():
    known = {source for _slug, source in rel.OBJECT_MAP_PAGES.values()}
    known |= {line for lines, _why in rel.MAP_PAGES_NOT_LINKED.values() for line in lines}
    links = _object_topology_links()
    assert links, "the scan found no object topology link at all"
    missing = [one for one in links if one.replace("\\", "/") not in known]
    assert missing == [], f"NG's menu links topology pages this service neither composes nor lists: {missing}"
