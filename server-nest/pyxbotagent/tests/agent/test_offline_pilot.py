import json

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core.clock import ManualClock
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials
from pyxbotagent.testing.turn_world import model_config
from pyxbotagent.tools.identity import use_metadata_cache
from tools.offline_pilot import QUESTIONS, evaluate, world
from tests.xbot_family_read.conftest import send_again


def final(request):
    answer = json.loads(request["messages"][-1]["content"])
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [
        answer["refs_out"]["result_ref"]]}], "asked": [{"form": "which", "about": []}], "language": "en"}))


def absent(request):
    answer = json.loads(request["messages"][-1]["content"])
    return tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": [
        answer["refs_out"]["result_ref"]]}], "asked": [{"form": "other", "about": []}], "language": "en"}))


@pytest.mark.parametrize("case,question,steps", [
    ("pool", QUESTIONS["pool"], [("read_capacity_table", {"scope": {"platform": "eseries", "kind": "pool"},
        "columns": ["total", "used", "free"], "values": "last", "period": {"kind": "latest"}})]),
    ("datastore", QUESTIONS["datastore"], [("read_capacity_table", {"scope": {"platform": "vmware", "kind": "datastore"},
        "columns": ["total", "used", "free"], "values": "last", "period": {"kind": "latest"}})]),
    ("clusters", "List VMware clusters", [("list_objects", {"scope": {"platform": "vmware", "kind": "cluster"}})]),
    ("off", "show me list of vmware vms in powered off state", [
        ("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}}),
        ("narrow_selection", {"selection_ref": "s_1", "conditions": [{"key": "power_state", "op": "eq", "value": "powered off"}]})]),
    ("health", "Show health status for all storage devices.", [("health", {"subject": {"scope": {"class": "storage"}}, "view": "all_states"})]),
    ("connection", QUESTIONS["connection"], [("health", {})]),
    ("absent_volume", "What is the WWN of volume absent-volume?", [("search_objects", {"query": "absent-volume"})]),
    ("not_windows", QUESTIONS["not_windows"], [
        ("list_objects", {"scope": {"kind": "server", "platforms": ["linux", "as400", "windows"]}}),
        ("narrow_selection", {"selection_ref": "s_1", "conditions": [{"axis": "column", "key": "platform", "op": "neq", "value": "windows"}]})]),
])
def test_pilot_fixtures_execute_real_tools_and_independent_predicates(case, question, steps):
    ng = world(case)
    clock = ManualClock(ng.now)
    use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    store = MemoryStore(clock=clock)
    ctx = chat_context()
    store.open_thread(ctx)
    runtime = Runtime(config=Config(prompt_profile="compact-v1"), clock=clock, store=store,
                      catalog=load_catalog(), ng_factory=lambda ctx, creds: ng)
    adapter = ScriptedAdapter([*[tool_calls(step) for step in steps], absent if case == "absent_volume" else final, send_again])
    message = run_turn(ask_request(question, credentials=credentials(model=model_config())), runtime,
                       adapter_factory=lambda choice: adapter, environ={})
    verdict = evaluate(message, store, ctx, ng.truth, ng=ng)
    if not verdict["fulfilled"]:
        print(json.dumps(message, indent=2))
    assert verdict == {"fulfilled": True, "failures": [], "falsehoods": []}, (verdict, message)
    if case == "not_windows":
        assert any(path == "architecture/os_agents" for _, path, _ in ng.requests)
    assert "Prefer the operation" in adapter.requests[0]["messages"][0]["content"]
