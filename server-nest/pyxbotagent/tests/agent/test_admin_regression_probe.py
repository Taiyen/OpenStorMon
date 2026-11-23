from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.turn_world import model_config
from tools.probe_admin_regressions import run_scenario


def aggregate(scope):
    return tool_calls(("aggregate_objects", {"scope": scope, "operation": "count", "language": "en",
                                             "asked": [{"form": "count", "about": []}]}))


def compose(ref):
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [ref]}], "language": "en"}))


def test_storage_probe_does_not_count_the_server_pools():
    model = ScriptedAdapter([aggregate({"class": "storage", "kind": "pool"})], language="en")
    report = run_scenario("storage_count", model_config(), lambda _: model)
    assert not report.get("error_type"), report
    assert not report["fixture_errors"], report
    assert report["turns"][0]["evaluation"]["fulfilled"], report
    assert report["turns"][0]["evaluation"]["counts"] == [49]


def test_followup_probe_checks_the_listed_members_not_only_the_count():
    models = iter([
        ScriptedAdapter([tool_calls(("list_objects", {"scope": {"platform": "eseries", "kind": "pool"}})),
                         compose("r_1")], language="en"),
        ScriptedAdapter([aggregate({"platform": "proxmox", "kind": "node"})], language="en"),
        ScriptedAdapter([tool_calls(("read_selection", {"selection_ref": "s_2"})), compose("r_2")], language="en"),
    ])
    report = run_scenario("list_count_list", model_config(), lambda _: next(models))
    assert not report.get("error_type"), report
    assert not report["fixture_errors"], report
    assert len(report["turns"]) == 3 and all(one["evaluation"]["fulfilled"] for one in report["turns"]), report
