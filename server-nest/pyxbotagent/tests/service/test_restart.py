"""After a restart, numbering resumes above a floor so no new result ever reuses an old table's ref."""

from __future__ import annotations

from starlette.testclient import TestClient

from pyxbotagent.agent.runner import run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.ask import AnswerToQuestion
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import CONVERSATION_NOT_HELD, EARLIER_PART_NOT_HELD
from pyxbotagent.core.ids import parse_ref, run_floor
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.store.memory import open_memory_store
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, ask_request, chat_context, data_request

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
COLUMNS = [Column(key="name", label="Name", kind="text"), Column(key="value", label="CPU", unit="%", kind="number")]
BEFORE = [{"item_id": "vm-1", "name": "app01", "value": 97.0}, {"item_id": "vm-2", "name": "app02", "value": 91.0}]
AFTER = [{"item_id": "vm-8", "name": "db01", "value": 192.0}, {"item_id": "vm-9", "name": "db02", "value": 256.0}]


def _put(store: MemoryStore, ctx, clock, rows) -> str:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                                 subject=Subject(scope={"platform": "vmware"}), shape="rows", columns=list(COLUMNS),
                                 complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
                                 created_at=now), {"rows": rows})
    return ref


def _service(store: MemoryStore, clock, ng: FakeNg) -> TestClient:
    runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store,
                      ng_factory=lambda ctx, creds: ng)
    return TestClient(create_app(runtime=runtime, runner=run_turn))


def test_the_service_store_numbers_results_and_questions_of_a_new_thread_above_its_floor():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = open_memory_store(Config(), clock, sweep_every_s=None)
    assert store.floor == run_floor(SAMPLE_NOW_MS) > 0 and store.describe()["numbers_from"] == store.floor + 1
    ctx = chat_context()
    store.open_thread(ctx)
    result, question = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "q")
    assert (result, question) == (f"r_{store.floor + 1}", f"q_{store.floor + 1}")
    # what the window never sends back keeps its short number: the model reads these in every turn
    assert (store.allocate_ref(ctx, "o"), store.allocate_ref(ctx, "s")) == ("o_1", "s_1")
    assert store.issued_before_start(ctx, "r_1") and not store.issued_before_start(ctx, result)
    assert not MemoryStore(clock=clock).issued_before_start(ctx, "r_1")  # a store without a floor never says so


def test_an_old_table_never_reads_the_rows_of_a_newer_answer_after_a_restart():
    clock = ManualClock(SAMPLE_NOW_MS)
    ctx = chat_context()
    before = open_memory_store(Config(), clock, sweep_every_s=None)
    before.open_thread(ctx)
    old = _put(before, ctx, clock, BEFORE)  # the table the window keeps showing

    clock.advance(90_000)  # the service restarts; everything it held is gone
    after = open_memory_store(Config(), clock, sweep_every_s=None)
    ng = FakeNg()
    client = _service(after, clock, ng)

    # the window asks for more rows before anything else: the thread is not held
    response = client.post("/v1/data", json=data_request(old, now_ms=clock()).to_json(), headers=AUTH)
    assert response.status_code == 404 and response.json()["error"] == {"code": "thread_not_found",
                                                                        "message": CONVERSATION_NOT_HELD}
    # the person asks again in the same window: the thread opens anew, and its first result is not the old number
    after.open_thread(ctx)
    new = _put(after, ctx, clock, AFTER)
    assert new != old and parse_ref(new)[1] > parse_ref(old)[1]
    response = client.post("/v1/data", json=data_request(old, now_ms=clock()).to_json(), headers=AUTH)
    assert response.status_code == 404 and response.json()["error"] == {"code": "thread_not_found",
                                                                        "message": EARLIER_PART_NOT_HELD}
    schemas.validate(response.json(), "data-ref#/$defs/DataPageError")
    assert "db01" not in response.text and ng.requests == []
    # the new table reads as it should
    ng.add("POST", CONFIGURATION_PATH, body={"uuids": ["vm-8", "vm-9"], "typed": True, "properties": []},
           response=[])
    response = client.post("/v1/data", json=data_request(new, now_ms=clock()).to_json(), headers=AUTH)
    assert response.status_code == 200, response.text
    assert [row[0]["text"] for row in response.json()["rows"]] == ["db01", "db02"]


def test_a_click_on_a_question_of_a_conversation_not_held_is_answered_as_such_over_http():
    clock = ManualClock(SAMPLE_NOW_MS)
    store = open_memory_store(Config(), clock, sweep_every_s=None)
    client = _service(store, clock, FakeNg())
    body = ask_request("", answer_to=AnswerToQuestion(question_id="q_4", option_id="2")).to_json()
    response = client.post("/v1/ask", json=body, headers=AUTH)
    assert response.status_code == 404
    schemas.validate(response.json(), "ask-request#/$defs/AskError")
    assert response.json()["error"] == {"code": "thread_not_found", "message": CONVERSATION_NOT_HELD}
    assert store.get_thread(chat_context()) is None
