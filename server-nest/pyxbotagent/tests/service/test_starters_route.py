"""POST /v1/starters offers questions built from what NG confirms the caller can see - never the browser's own words."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

import pytest
from starlette.testclient import TestClient

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, chat_context
from pyxbotagent.tools import identity
from pyxbotagent.tools.about import QUESTION_KINDS
from pyxbotagent.tools.starters import PAGE_KINDS

TOKEN = "service-token-for-starters"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
KEY = "0123456789abcdef0123456789abcdef"
HOST_ID = "vmware:esxi-04.dr.lab.local:host-17"
HOST = {"item_id": HOST_ID, "label": "esxi-04.dr.lab.local", "hw_type": "vmware", "subsystem": "esxi",
        "class": "virtualization", "parent": "SIM - vmware"}
ARCHITECTURE = "architecture/class/virtualization/hw_type/vmware"
# NG's relations door for the page's object, naming its parents by id
PARENTS_PATH = f"architecture/relations/{quote(HOST_ID, safe='')}"
PARENT = {"item_id": "cl-1", "label": "DR", "hw_type": "vmware", "subsystem": "cluster", "depth": 1,
          "is_root": False}


class _World:
    def __init__(self) -> None:
        self.clock = ManualClock(SAMPLE_NOW_MS)
        self.store = MemoryStore(clock=self.clock)
        self.ng = FakeNg()
        self.credentials: list[Any] = []
        runtime = Runtime(config=Config(service_token=TOKEN), clock=self.clock, store=self.store,
                          ng_factory=self._factory, catalog=StaticCatalog())
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))

    def _factory(self, ctx, credentials):
        self.credentials.append(credentials)
        return self.ng

    def ng_answers(self, *, properties: list[dict[str, Any]] | None = None,
                   parents: list[dict[str, Any]] | None = None, parents_fail: bool = False) -> "_World":
        ng = self.ng
        if parents_fail:
            ng.add("GET", PARENTS_PATH, params={"direction": "parents"}, error={"status": 500, "body": "failed"})
        else:
            ng.add("GET", PARENTS_PATH, params={"direction": "parents"},
                   response={"item": {"item_id": HOST_ID}, "direction": "parents", "items": list(parents or []),
                             "items_dropped": 0})
        ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                         "active": True}])
        ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                               "label": "VMware"}])
        ng.add("GET", f"{ARCHITECTURE}/subsystems", response=[{"subsystem": "esxi", "label": "ESXi"},
                                                               {"subsystem": "vm", "label": "VM"}])
        ng.add("GET", f"{ARCHITECTURE}/subsystem/esxi/metrics",
               response=[{"metric": "cpu_usage_proc", "label": "Usage", "unit": "percent", "shortcut": "%"}])
        ng.add("GET", f"{ARCHITECTURE}/subsystem/esxi/properties", params={"typed": "true"},
               response=properties if properties is not None else [
                   {"property_name": "cpu_model", "label": "CPU model", "type": "string", "unit": None,
                    "defaultPrefix": None}])
        # the devices the caller's key sees: the installation's examples are filled from the busiest of them
        ng.add("POST", "architecture/items", body={"subject": {"devices": True}, "page": 1, "limit": 1000},
               response={"count": 2, "items": [dict(HOST), {**HOST, "item_id": "esx-5",
                                                            "label": "esxi-05.dr.lab.local"}]})
        return self

    def page(self, row: dict[str, Any] | None = None, *, status: int | None = None) -> "_World":
        body = {"uuids": [HOST_ID], "typed": True, "properties": []}
        if status is not None:
            self.ng.add("POST", "exporter/configuration", body=body, error={"status": status, "body": "Forbidden"})
        else:
            self.ng.add("POST", "exporter/configuration", body=body, response={"items": [row or dict(HOST)]})
        return self

    def ask(self, page_context: dict[str, Any] | None, *, headers: dict[str, str] | None = AUTH):
        body = {"schema_version": "agent.starters/1", "context": chat_context(now_ms=self.clock()).to_json(),
                "credentials": {"ng_api_key": KEY, "ng_base_url": None, "model": None},
                "page_context": page_context}
        return self.client.post("/v1/starters", json=body, headers=headers or {})


@pytest.fixture
def world(clock) -> _World:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield _World()
    identity.use_metadata_cache(None)


# what the browser says about the page: the page's own leaf name, never the object's
BROWSER_PAGE = {"item_id": HOST_ID, "label": "Summary", "kind": "device", "platform": "lancisco", "class": None,
                "page": "summary", "window": None}


def test_the_page_object_is_named_by_ng_and_offered_with_questions_about_it(world):
    world.ng_answers().page()
    # NG listed the host earlier with its page; its configuration row carries none
    page = f"/virtualization/vmware/esxi-cpu?item_id={HOST_ID}"
    identity.display_fields(None, class_="virtualization", platform="vmware", kind="esxi", item_id=HOST_ID,
                            hit=identity.hit_of({**HOST, "ui_path": page}))
    response = world.ask(BROWSER_PAGE)
    assert response.status_code == 200, response.text
    answer = response.json()
    assert not schemas.errors(answer, "starters#/$defs/Starters")
    assert answer["about"] == {"item_id": HOST_ID, "name": "esxi-04.dr.lab.local", "class": "virtualization",
                               "class_label": "Server", "platform": "vmware", "platform_label": "VMware",
                               "kind": "esxi", "kind_label": "ESXi",
                               "ui_path": page}
    keys = [one["key"] for one in answer["page_examples"]]
    assert 3 <= len(keys) <= 4 and keys == [key for key in PAGE_KINDS if key in keys]
    assert keys[:4] == ["trend", "value", "alerts", "configuration"]
    assert all("esxi-04.dr.lab.local" in one["label"] for one in answer["page_examples"])
    assert "show the CPU usage of esxi-04.dr.lab.local over the last 7 days" in [one["label"] for one in
                                                                                 answer["page_examples"]]
    # the installation's questions are there too, and none of them names an object
    assert answer["examples"] and not [one for one in answer["examples"] if "esxi-0" in one["label"]]
    # the browser's words are never read: its page name is nowhere, and no note is said
    assert "Summary" not in response.text and "lancisco" not in response.text and "note" not in answer
    # the caller's own key reads NG; nothing is written to any thread
    assert [one.ng_api_key for one in world.credentials] == [KEY]
    try:
        held = world.store.list_object_refs(chat_context())
    except Refusal:
        held = []  # the service holds no thread of this caller at all
    assert held == []


def test_a_page_object_ng_does_not_show_is_said_and_nothing_is_offered_about_it(world):
    world.ng_answers().page(status=403)
    answer = world.ask(BROWSER_PAGE).json()
    assert answer["about"] is None and answer["page_examples"] == [] and answer["note"] == "page_not_visible"
    assert answer["examples"]
    assert not schemas.errors(answer, "starters#/$defs/Starters")


def test_without_a_page_only_the_installations_questions_are_offered(world):
    world.ng_answers()
    answer = world.ask(None).json()
    assert answer["about"] is None and answer["page_examples"] == [] and "note" not in answer
    registered = [kind for one in QUESTION_KINDS for kind in one.tools]
    assert {one["key"] for one in answer["examples"]} <= {one.key for one in QUESTION_KINDS}
    assert {"list", "count"} <= {one["key"] for one in answer["examples"]}
    assert registered  # the kinds of question are the about tool's own
    # nothing about a page was asked of NG
    assert not [path for method, path, _body in world.ng.requests if path == "exporter/configuration"]


def test_counterexample_a_kind_without_properties_is_offered_no_question_about_its_configuration(world):
    world.ng_answers(properties=[]).page()
    keys = [one["key"] for one in world.ask(BROWSER_PAGE).json()["page_examples"]]
    assert "configuration" not in keys and keys[:3] == ["trend", "value", "alerts"]


def _parent_reads(world: _World) -> list[str]:
    return [path for _method, path, _body in world.ng.requests if path.startswith("architecture/relations")]


def test_relations_are_offered_about_an_object_ng_names_a_parent_of(world):
    # the configuration door names the parent by name only, so parents are checked via the relations door instead
    world.ng_answers(properties=[], parents=[PARENT]).page()
    examples = world.ask(BROWSER_PAGE).json()["page_examples"]
    assert [one["key"] for one in examples] == ["trend", "value", "alerts", "relations"]
    assert examples[-1]["label"] == "what are the parents of esxi-04.dr.lab.local?"
    assert _parent_reads(world) == [PARENTS_PATH]


def test_relations_are_offered_without_a_read_about_an_object_whose_row_names_its_root_parent(world):
    world.ng_answers(properties=[], parents=[]).page({**HOST, "root_parent": {
        "item_id": "vc-1", "label": "SIM - vmware", "hw_type": "vmware", "subsystem": "vcenter"}})
    keys = [one["key"] for one in world.ask(BROWSER_PAGE).json()["page_examples"]]
    assert keys == ["trend", "value", "alerts", "relations"]
    assert _parent_reads(world) == []


def test_counterexample_an_object_ng_names_no_parent_of_is_offered_no_relations(world):
    world.ng_answers(properties=[], parents=[]).page()
    keys = [one["key"] for one in world.ask(BROWSER_PAGE).json()["page_examples"]]
    assert keys == ["trend", "value", "alerts"]


def test_counterexample_parents_ng_does_not_read_now_offer_no_relations_and_the_rest_stands(world):
    world.ng_answers(properties=[], parents_fail=True).page()
    answer = world.ask(BROWSER_PAGE).json()
    assert [one["key"] for one in answer["page_examples"]] == ["trend", "value", "alerts"]
    assert answer["about"]["name"] == "esxi-04.dr.lab.local" and "note" not in answer


def test_counterexample_the_parents_are_not_read_when_the_four_questions_are_already_offered(world):
    world.ng_answers(parents=[PARENT]).page()
    keys = [one["key"] for one in world.ask(BROWSER_PAGE).json()["page_examples"]]
    assert keys == ["trend", "value", "alerts", "configuration"]
    assert _parent_reads(world) == []


def test_the_route_needs_the_service_token_and_a_starters_request(world):
    refused = world.ask(None, headers={})
    assert refused.status_code == 401
    assert refused.json() == {"schema_version": "agent.starters/1",
                              "error": {"code": "unauthorized", "message": "Missing or wrong bearer token."}}
    wrong = world.client.post("/v1/starters", json={"schema_version": "agent.starters/1"}, headers=AUTH)
    assert wrong.status_code == 400 and wrong.json()["error"]["code"] == "malformed_request"
    assert KEY not in wrong.text
