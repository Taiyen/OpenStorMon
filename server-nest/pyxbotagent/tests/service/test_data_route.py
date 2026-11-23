"""POST /v1/data serves one page of a stored result, only after NG confirms the caller may still see it."""

from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.tables import columns_of, data_ref as composer_data_ref, rows_of as composer_rows_of
from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import NO_LICENCE
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import (HOUR_MS, Column, Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result,
                             Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import _NG_KEY_SENTENCE, create_app, placeholder_run_turn
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.store.access import FORBIDDEN_SENTENCE
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog, chat_context, data_request
from pyxbotagent.tools.relations import CHAIN_COLUMNS, OBJECT_COLUMNS

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
COLUMNS = [Column(key="ref", label="Ref", kind="id"), Column(key="item_id", label="Item id", kind="id"),
           Column(key="name", label="Name", kind="text"), Column(key="value", label="CPU", unit="%", kind="number"),
           Column(key="seen", label="Seen", kind="time")]
ROWS = [{"ref": f"o_{n}", "item_id": f"vm-{n}", "name": f"app0{n}", "value": 10.0 * n, "seen": SAMPLE_NOW_MS}
        for n in range(1, 6)]


class _Setup:
    def __init__(self, store: MemoryStore | None = None) -> None:
        self.clock = ManualClock(SAMPLE_NOW_MS)
        self.store = store or MemoryStore(clock=self.clock)
        self.ctx = chat_context()
        self.store.open_thread(self.ctx)
        self.ng = FakeNg()
        self.made_for: list = []
        runtime = Runtime(config=Config(service_token=TOKEN), clock=self.clock, store=self.store,
                          ng_factory=self._factory)
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))

    def _factory(self, ctx, creds):
        self.made_for.append(ctx)
        return self.ng

    def put(self, *, shape: str, data, columns=(), subject: Subject | None = None, tool: str = "read_metrics") -> str:
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        self.store.put_result(self.ctx, Result(
            ref=ref, tool=tool, recipe=Recipe(tool=tool, args={}),
            subject=subject or Subject(scope={"platform": "vmware"}), shape=shape, columns=list(columns),
            complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now), data)
        return ref

    def read(self, ref: str, **overrides):
        body = data_request(ref, now_ms=self.clock(), **overrides).to_json()
        return self.client.post("/v1/data", json=body, headers=AUTH)

    def compose(self, *drafts, fresh: set[str]) -> dict:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message


def _allowed(setup: _Setup, ids: list[str]) -> None:
    setup.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ids, "typed": True, "properties": []}, response=[])


def test_a_page_of_rows_after_one_access_check():
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    _allowed(setup, [row["item_id"] for row in ROWS])
    response = setup.read(ref, offset=1, limit=2)
    assert response.status_code == 200, response.text
    page = response.json()
    schemas.validate(page, "data-ref#/$defs/DataPage")
    assert (page["kind"], page["offset"], page["total"], page["next_offset"]) == ("rows", 1, 5, 3)
    keys = [column["key"] for column in page["columns"]]
    assert keys == [one["key"] for one in columns_of(setup.store.get_result(setup.ctx, ref), ROWS)]  # as the block
    row = dict(zip(keys, page["rows"][0]))
    assert row["name"] == {"text": "app02", "item_id": "vm-2"} and row["value"] == 20.0
    assert row["seen"]["time"] == SAMPLE_NOW_MS and row["seen"]["text"].endswith("10:00")  # the caller's zone
    assert page["access_checked_at"] == setup.clock()
    assert [request[1] for request in setup.ng.requests] == [CONFIGURATION_PATH]
    last = setup.read(ref, offset=4, limit=25).json()
    assert (len(last["rows"]), last["next_offset"]) == (1, None)


def test_the_pages_of_a_listing_have_the_columns_and_cells_of_its_block():
    # later pages must line up cell-for-cell with the block's own first page
    setup = _Setup()
    rows = [{"ref": f"o_{n}", "item_id": f"vm-{n:02d}", "name": f"app{n:02d}", "class": "virtualization",
             "platform": "vmware", "kind": "vm"} for n in range(1, 31)]
    ids = [row["item_id"] for row in rows]
    ref = setup.put(shape="rows", data={"rows": rows}, columns=OBJECT_COLUMNS, tool="list_objects",
                    subject=Subject(scope={"platform": "vmware", "kind": "vm"}))
    selection = setup.store.allocate_ref(setup.ctx, "s")
    setup.store.put_selection(setup.ctx, Selection(
        ref=selection, recipe=Recipe(tool="list_objects", args={}), item_ids=ids,
        grains=[GrainCount(platform="vmware", kind="vm", count=30)], order=Order(label="in the order NG listed them"),
        filters=[], complete=True, total_count=30, origin=SelectionOrigin(turn_seq=1, operation="tool"),
        result_ref=ref, created_at=setup.clock()))
    message = setup.compose({"kind": "count", "subject": {"object_refs": [], "selection_ref": selection},
                             "result_refs": [ref]}, fresh={ref})
    block = message["blocks"][0]
    assert block["type"] == "table"
    config = block["config"]
    assert len(config["rows_inline"]) == 20 and config["data_ref"]["total"] == 30

    _allowed(setup, ids)
    page = setup.read(ref, offset=20, limit=100).json()
    schemas.validate(page, "data-ref#/$defs/DataPage")
    assert [one["key"] for one in page["columns"]] == [one["key"] for one in config["columns"]]
    assert page["columns"] == config["columns"]
    width = len(config["columns"])
    assert {len(row) for row in page["rows"]} == {len(one) for one in config["rows_inline"]} == {width}
    assert (page["total"], len(page["rows"]), page["next_offset"]) == (config["data_ref"]["total"], 10, None)
    first = setup.read(ref, offset=0, limit=20).json()
    assert first["rows"] == config["rows_inline"]  # the same cells inline and on a page


def test_a_topology_page_counts_what_its_data_ref_counts():
    setup = _Setup()
    chains = [{"chain": n, "hops": [{"column": "vm", "name": f"vm{n}", "item_id": f"vm-{n}"},
                                    {"column": "host", "name": "esx-a", "item_id": "esx-a"}]} for n in range(1, 4)]
    data = {"rows": chains}
    ref = setup.put(shape="relations", data=data, columns=CHAIN_COLUMNS, tool="topology")
    result = setup.store.get_result(setup.ctx, ref)
    shown = composer_data_ref(result, len(composer_rows_of(data)))  # as a relations block counts them
    _allowed(setup, ["vm-1", "esx-a", "vm-2", "vm-3"])
    page = setup.read(ref, offset=0, limit=100).json()
    schemas.validate(page, "data-ref#/$defs/DataPage")
    assert (page["kind"], page["total"]) == (shown["kind"], shown["total"]) == ("nodes", 3)
    assert len(page["rows"]) == 3


def test_a_page_of_points_names_its_series():
    setup = _Setup()
    series = [{"item_id": f"vm-{n}", "name": f"app0{n}", "points": [[SAMPLE_NOW_MS + i, float(i) if i != 1 else None]
                                                                     for i in range(4)]} for n in (1, 2)]
    ref = setup.put(shape="series", data={"series": series})
    _allowed(setup, ["vm-1", "vm-2"])
    page = setup.read(ref, offset=0, limit=3, series_index=1).json()
    schemas.validate(page, "data-ref#/$defs/DataPage")
    assert page["kind"] == "points" and page["total"] == 4 and page["next_offset"] == 3
    assert page["points"][1] == [SAMPLE_NOW_MS + 1, None]  # a missing sample stays missing, never zero
    for asked in (None, 2):  # no series named out of two, or one that is not there
        refused = setup.read(ref, offset=0, limit=3, series_index=asked)
        assert refused.status_code == 400 and refused.json()["error"]["code"] == "malformed_request"


def test_another_users_thread_and_an_unknown_thread_read_as_not_found():
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    stranger = chat_context(now_ms=setup.clock(), user_id=99)
    response = setup.read(ref, context=stranger)
    assert response.status_code == 404 and response.json()["error"]["code"] == "thread_not_found"
    schemas.validate(response.json(), "data-ref#/$defs/DataPageError")
    elsewhere = new_uuid()
    response = setup.read(ref, context=chat_context(now_ms=setup.clock(), thread_id=elsewhere), thread_id=elsewhere)
    assert response.status_code == 404 and response.json()["error"]["code"] == "thread_not_found"
    assert setup.made_for == []  # NG was never asked on behalf of someone who does not own the thread


def test_data_past_its_time_is_expired_without_asking_ng():
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    setup.clock.advance(25 * HOUR_MS)
    response = setup.read(ref)
    assert response.status_code == 410 and response.json()["error"]["code"] == "expired"
    schemas.validate(response.json(), "data-ref#/$defs/DataPageError")
    assert setup.made_for == []


def test_an_object_no_longer_visible_makes_the_whole_page_forbidden():
    setup = _Setup()
    subject_ref = setup.store.allocate_ref(setup.ctx, "o")
    setup.store.put_object_ref(setup.ctx, ObjectRef(
        ref=subject_ref, item_id="vm-9", platform="vmware", kind="vm", name="db09", verified_by="search",
        verified_at=setup.clock(), status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named")))
    ref = setup.put(shape="rows", data={"rows": ROWS[:1]}, columns=COLUMNS,
                    subject=Subject(object_refs=[subject_ref]))
    asked = {"uuids": ["vm-9", "vm-1"], "typed": True, "properties": []}
    setup.ng.add("POST", CONFIGURATION_PATH, body=asked, error={"status": 403, "kind": "status",
                                                                "body": "Item not visible"})
    response = setup.read(ref)
    assert response.status_code == 403 and response.json() == {'schema_version': 'agent.data-page/1',
                                                                 'error': {'code': 'forbidden', 'message': shown(FORBIDDEN_SENTENCE)}}
    assert "app01" not in response.text and "vm-9" not in response.text


@pytest.mark.parametrize("status, answered, code", [(401, 502, "ng_error"), (402, 402, "no_access"),
                                                    (500, 502, "ng_error"), (404, 403, "forbidden")])
def test_a_key_ng_does_not_take_is_try_again_and_no_answer_names_an_object(status, answered, code):
    # 401 means a bad key and 402 no licence, not a lost object; only NG's own verdict (403/404) makes a page forbidden
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS[:2]}, columns=COLUMNS)
    setup.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["vm-1", "vm-2"], "typed": True, "properties": []},
                 error={"status": status, "kind": "status", "body": "Unauthorized vm-1"})
    response = setup.read(ref)
    assert response.status_code == answered and response.json()["error"]["code"] == code
    schema = "data-ref#/$defs/DataPageError" if code == "forbidden" else "ask-request#/$defs/AskError"
    schemas.validate(response.json(), schema)
    assert "vm-1" not in response.text and "vm-2" not in response.text and "Unauthorized" not in response.text


@pytest.mark.parametrize("status, message", [(402, NO_LICENCE), (401, _NG_KEY_SENTENCE)])
def test_no_licence_is_said_as_such_and_only_a_401_is_the_key(status, message):
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS[:2]}, columns=COLUMNS)
    setup.ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["vm-1", "vm-2"], "typed": True, "properties": []},
                 error={"status": status, "kind": "status", "body": "Licence missing for vm-1"})
    response = setup.read(ref)
    assert response.json()["error"]["message"] == shown(message)
    assert "Licence missing" not in response.text and "vm-1" not in response.text


def test_an_old_data_ref_never_reads_a_newer_result_of_a_thread_opened_again():
    # a thread re-opened under the same id keeps numbering on, so the old ref must not resolve to a new result
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock, max_threads=1)
    setup = _Setup(store)
    setup.clock = clock
    old = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    store.open_thread(chat_context(thread_id=new_uuid()))  # the only place goes to another window
    assert store.get_thread(setup.ctx) is None
    store.open_thread(setup.ctx)  # the old window asks again
    new = setup.put(shape="rows", data={"rows": ROWS[:1]}, columns=COLUMNS)
    assert new != old
    response = setup.read(old)
    assert response.status_code == 404 and response.json()["error"]["code"] == "unknown_ref"


@pytest.mark.parametrize("change, status, code", [
    (lambda setup, ref: {"ref": "r_99"}, 404, "unknown_ref"),
    (lambda setup, ref: {"ref": "o_1"}, 404, "unknown_ref"),
    (lambda setup, ref: {"thread_id": new_uuid()}, 400, "context_invalid"),
    (lambda setup, ref: {"context": chat_context(now_ms=setup.clock() - 3_600_000)}, 400, "context_invalid"),
])
def test_a_read_that_names_the_wrong_thing_is_refused_with_its_reason(change, status, code):
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    overrides = change(setup, ref)
    response = setup.read(overrides.pop("ref", ref), **overrides)
    assert response.status_code == status and response.json()["error"]["code"] == code
    schemas.validate(response.json(), "data-ref#/$defs/DataPageError")


def test_the_service_token_and_the_body_are_checked_first():
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    body = data_request(ref).to_json()
    assert setup.client.post("/v1/data", json=body).status_code == 401
    body["limit"] = 5000
    response = setup.client.post("/v1/data", json=body, headers=AUTH)
    assert response.status_code == 400 and response.json()["error"]["code"] == "malformed_request"
    body.update(limit="10", offset="0")  # numbers passed through from a query string still read as numbers
    _allowed(setup, [row["item_id"] for row in ROWS])
    assert setup.client.post("/v1/data", json=body, headers=AUTH).status_code == 200


def test_the_body_nest_sends_has_a_schema_and_is_checked_against_it_first():
    setup = _Setup()
    ref = setup.put(shape="rows", data={"rows": ROWS}, columns=COLUMNS)
    body = data_request(ref).to_json()
    assert not schemas.errors(body, "data-ref#/$defs/DataReadRequest")
    assert not schemas.errors({**body, "limit": "10", "offset": "0"}, "data-ref#/$defs/DataReadRequest")
    assert not schemas.errors({key: value for key, value in body.items() if key != "series_index"},
                              "data-ref#/$defs/DataReadRequest")
    for drift, where in (({**body, "page": 2}, "Additional properties"),
                         ({key: value for key, value in body.items() if key != "schema_version"}, "schema_version"),
                         ({**body, "schema_version": "agent.data-page/2"}, "schema_version"),
                         ({**body, "offset": -1}, "offset")):
        response = setup.client.post("/v1/data", json=drift, headers=AUTH)
        assert response.status_code == 400 and response.json()["error"]["code"] == "malformed_request"
        assert where in response.json()["error"]["message"]
        schemas.validate(response.json(), "data-ref#/$defs/DataPageError")
    # a credential that does not pass is named by its rule, never quoted
    secret = "not a key but a secret sentence 0123456789"
    bad = {**body, "credentials": {**body["credentials"], "ng_api_key": secret, "made_up": secret}}
    response = setup.client.post("/v1/data", json=bad, headers=AUTH)
    assert response.status_code == 400 and secret not in response.text
