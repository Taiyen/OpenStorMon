"""The fixture other test suites read as a "real" page must be a page the agent actually serves."""

from __future__ import annotations

import json
import os
from pathlib import Path

from starlette.testclient import TestClient

from pyxbotagent.core import schemas
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.store import CONFIGURATION_PATH
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, chat_context, data_request

TOKEN = "service-token-for-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "pages" / "rows-page.json"
# 41 VMs; the page read below (offset 20) is the second page of 20
COLUMNS = [Column(key="name", label="VM", kind="text"), Column(key="value", label="CPU", unit="%", kind="number")]
ROWS = [{"item_id": f"vm-{n:02d}", "name": f"vm-db-{n:02d}", "value": float(n)} for n in range(1, 42)]


def _served_page() -> dict:
    clock = ManualClock(SAMPLE_NOW_MS)
    store = MemoryStore(clock=clock)
    ctx = chat_context()
    store.open_thread(ctx)
    ng = FakeNg()
    runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store, ng_factory=lambda _c, _k: ng)
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                                 subject=Subject(scope={"platform": "vmware", "kind": "vm"}), shape="rows",
                                 columns=COLUMNS, complete=True, freshness=Freshness(read_at=now),
                                 data=pending_data(now), created_at=now), {"rows": ROWS})
    ng.add("POST", CONFIGURATION_PATH, body={"uuids": [row["item_id"] for row in ROWS], "typed": True,
                                             "properties": []}, response=[])
    client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))
    body = data_request(ref, now_ms=clock(), offset=20, limit=20).to_json()
    response = client.post("/v1/data", json=body, headers=AUTH)
    assert response.status_code == 200, response.text
    return response.json()


def test_the_recorded_page_is_the_page_agent_serves():
    page = _served_page()
    assert schemas.errors(page, "data-ref#/$defs/DataPage") == []
    if os.environ.get("PYXBOT_AGENT_RECORD_FIXTURES") == "1":
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(page, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    assert FIXTURE.exists(), "record the page with PYXBOT_AGENT_RECORD_FIXTURES=1"
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == page


def test_counterexample_a_page_written_by_hand_without_a_field_is_not_the_served_page():
    page = _served_page()
    by_hand = json.loads(json.dumps(page))
    for column in by_hand["columns"]:
        column.pop("unit_key", None)
    assert by_hand != page
    assert schemas.errors(by_hand, "data-ref#/$defs/DataPage") != []
