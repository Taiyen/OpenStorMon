"""An answer must use the requested data source, even when another source shares its words."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, SeenRefusal, compose_answer, coverage_gaps
from pyxbotagent.compose.base import Part
from pyxbotagent.compose.evidence import evidence_parts, evidence_unmet
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject,
                                   pending_data)
from pyxbotagent.testing import StaticCatalog


TODAY = {"kind": "calendar", "calendar": "today"}


@pytest.fixture
def evidence_world(store, ctx, clock):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog())

    class World:
        def result(self, tool, data=None, *, args=None, summary=None, subject=None, columns=None, empty=None):
            window = window_of(TODAY, timezone=ctx.timezone, now_ms=clock())
            made = Result(ref=store.allocate_ref(ctx, "r"), tool=tool,
                          recipe=Recipe(tool=tool, args=args or {}, window=window), subject=subject or Subject(),
                          shape="rows", columns=columns or [], row_count=len((data or {}).get("rows", [])),
                          summary=summary or {}, empty=empty, window=window, complete=True, freshness=Freshness(read_at=clock()),
                          values_mode="avg" if tool == "read_metrics" else None,
                          data=pending_data(clock()), created_at=clock())
            kept = store.put_result(ctx, made, data or {"rows": []})
            env.fresh_results.add(kept.ref)
            return kept

        def measure(self, key="net_error_rate", label="Error Rate", unit="packets/s", kind="metric"):
            made = MeasureRef(ref=store.allocate_ref(ctx, "m" if kind == "metric" else "p"),
                              measure_kind=kind, grain=Grain(platform="scality", kind="server"), key=key,
                              label=label, unit=unit, source="ng-metadata",
                              origin=MeasureOrigin(turn_seq=1, how="capabilities"))
            store.put_measure_ref(ctx, made)
            return made

    world = World()
    world.env = env
    return world


def _part(*results, kind="count", columns=None):
    return Part(claim={"kind": kind, "source": {"result_refs": [one.ref for one in results]},
                       "verification": {"passed": True}}, block="table", config={"columns": columns or []})


@pytest.mark.parametrize("tool,evidence", [
    ("list_objects", "inventory"), ("read_metrics", "metric"), ("read_properties", "property"),
    ("health", "health"), ("alerts_active", "rule_events"), ("alert_events", "rule_events"), ("alert_rules", "rule_config"), ("logs", "logs"),
])
def test_each_source_answers_only_its_declared_evidence_family(evidence_world, tool, evidence):
    part = _part(evidence_world.result(tool))
    wanted = {"form": "which", "about": [], "evidence": evidence}
    assert evidence_parts(evidence_world.env, wanted, [part]) == [part]
    assert evidence_unmet(evidence_world.env, wanted, [part]) is None
    for other in {"inventory", "metric", "property", "health", "rule_events", "rule_config", "logs"} - {evidence}:
        wanted["evidence"] = other
        assert evidence_parts(evidence_world.env, wanted, [part]) == []
        assert evidence_unmet(evidence_world.env, wanted, [part]) is not None


@pytest.mark.parametrize("declaration", [None, "unknown"])
def test_absent_or_unrecognized_evidence_preserves_existing_coverage(evidence_world, declaration):
    part = _part(evidence_world.result("read_metrics"))
    item = {"form": "which", "about": [], "evidence": declaration}
    assert evidence_parts(evidence_world.env, item, [part]) == [part]
    assert evidence_unmet(evidence_world.env, item, [part]) is None


@pytest.mark.parametrize("operation,evidence", [("count", "inventory"), ("sum", "property")])
def test_aggregate_provenance_follows_operation_including_empty_sum(evidence_world, operation, evidence):
    result = evidence_world.result("aggregate_objects", args={"operation": operation})
    part = _part(result)
    assert evidence_parts(evidence_world.env, {"evidence": evidence}, [part]) == [part]
    wrong = "property" if evidence == "inventory" else "inventory"
    assert evidence_parts(evidence_world.env, {"evidence": wrong}, [part]) == []


def test_auxiliary_log_reference_cannot_relabel_a_metric_ranking(evidence_world):
    metric = evidence_world.result("read_metrics")
    logs = evidence_world.result("logs")
    part = _part(metric, logs, kind="ranking")
    assert evidence_parts(evidence_world.env, {"evidence": "logs"}, [part]) == []
    assert evidence_parts(evidence_world.env, {"evidence": "metric"}, [part]) == [part]


def test_table_provenance_uses_only_displayed_bound_columns(evidence_world):
    metric = evidence_world.measure()
    prop = evidence_world.measure("num_cores", "CPU cores", "cores", "property")
    result = evidence_world.result("read_table", summary={"sources": [
        {"column": "rate", "measure_ref": metric.ref}, {"column": "cores", "measure_ref": prop.ref}]})
    part = _part(result, columns=[{"key": "rate"}])
    assert evidence_parts(evidence_world.env, {"evidence": "metric"}, [part]) == [part]
    assert evidence_parts(evidence_world.env, {"evidence": "property"}, [part]) == []
    assert evidence_parts(evidence_world.env, {"evidence": "inventory"}, [part]) == []


def test_unbound_unavailable_does_not_explain_a_declared_evidence_source(evidence_world):
    part = _part(kind="unavailable")
    assert evidence_unmet(evidence_world.env, {"evidence": "logs"}, [part]) is not None


@pytest.mark.parametrize("evidence,expected_gap", [("logs", True), ("metric", False), (None, False)])
def test_network_error_rate_ranking_does_not_cover_requested_log_evidence(evidence_world, evidence, expected_gap):
    world, env = evidence_world, evidence_world.env
    measure = world.measure()
    result = world.result("read_metrics", {"rows": [
        {"item_id": "node-1", "name": "node-1", "platform": "scality", "kind": "server",
         "value": 9, "unit": "packets/s", "text": "9 packets/s"}], "set": None},
        args={"measure_ref": measure.ref, "ordering": {"direction": "desc", "limit": 1}},
        subject=Subject(measure_refs=[measure.ref]),
        columns=[Column(key="name", label="Object", kind="text"),
                 Column(key="value", label="Error Rate", kind="number", unit="packets/s")])
    env.asked = [{"form": "which", "about": [], "quantity": "errors", "evidence": evidence}]
    composed = compose_answer([{"kind": "ranking", "result_refs": [result.ref], "top_n": 1}], env)
    assert composed.parts[0].claim["kind"] == "ranking"
    assert composed.parts[0].claim["verification"]["passed"]
    gaps = coverage_gaps(composed, env)
    assert bool(gaps) is expected_gap
    if expected_gap:
        assert any(gap.form == "evidence" and "OS-agent log lines" in gap.said for gap in gaps)
        assert "logs" in gaps[0].told


@pytest.mark.parametrize("evidence,expected_gap", [("inventory", True), ("metric", False), (None, False)])
def test_numeric_tape_metric_is_not_an_inventory_count(evidence_world, evidence, expected_gap):
    world, env = evidence_world, evidence_world.env
    measure = world.measure("tape_count", "Tape count", "count")
    result = world.result("read_metrics", {"rows": [], "set": {"value": 120, "unit": "count", "text": "120",
                            "items_count": 2, "mode": "sum", "items_dropped": {"acl": 0, "no_data": 0}}},
                          args={"measure_ref": measure.ref}, summary={"row_kind": "object"},
                          subject=Subject(measure_refs=[measure.ref]))
    env.asked = [{"form": "count", "about": [], "evidence": evidence}]
    composed = compose_answer([{"kind": "value", "result_refs": [result.ref], "measure_ref": measure.ref,
                                 "subject": {"object_refs": [], "selection_ref": None}, "row": {}}], env)
    assert composed.parts[0].claim["kind"] == "value"
    assert composed.parts[0].claim["verification"]["passed"]
    gaps = coverage_gaps(composed, env)
    assert bool(gaps) is expected_gap
    if expected_gap:
        assert any(gap.form == "evidence" and "inventory" in gap.said for gap in gaps)


def test_explicitly_withheld_metric_absence_remains_a_valid_answer(evidence_world):
    world, env = evidence_world, evidence_world.env
    result = world.result("capabilities", args={"query": "utilization"},
        summary={"withheld": [{"metric": "utilization", "reason": "unsupported"}]},
        empty=EmptyMeaning(statement="NG does not offer this metric.", does_not_mean=["no values exist"]))
    env.asked = [{"form": "value", "about": [], "quantity": "utilization", "evidence": "metric"}]
    composed = compose_answer([{"kind": "absence", "result_refs": [result.ref]}], env)
    assert composed.parts[0].claim["kind"] == "absence"
    assert composed.parts[0].claim["verification"]["passed"]
    assert coverage_gaps(composed, env) == []
    assert evidence_parts(env, {"evidence": "metric"}, [_part(result)]) == []
    assert evidence_parts(env, {"evidence": "inventory"}, composed.parts) == []


@pytest.mark.parametrize("evidence,expected_gap", [("logs", False), ("rule_events", True), ("metric", True)])
def test_actual_log_count_is_kept_separate_from_rule_events_and_metrics(evidence_world, evidence, expected_gap):
    world, env = evidence_world, evidence_world.env
    result = world.result("logs", {"rows": [{"time": env.clock(), "severity": "error", "object": "node-1",
                                              "message": "An OS-agent log entry"}]},
                          args={"period": TODAY, "severity": "error"}, summary={"lines": 1},
                          columns=[Column(key="object", label="Object", kind="text"),
                                   Column(key="message", label="Message", kind="text")])
    env.asked = [{"form": "count", "about": [], "evidence": evidence}]
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert composed.parts[0].claim["kind"] == "count"
    assert composed.parts[0].claim["verification"]["passed"]
    gaps = coverage_gaps(composed, env)
    assert bool(gaps) is expected_gap
    assert all(gap.form == "evidence" for gap in gaps)


@pytest.mark.parametrize("tool,expected_gap", [("read_metrics", True), ("logs", False)])
@pytest.mark.parametrize("whole_answer", [True, False])
def test_unavailable_must_explain_the_requested_source(evidence_world, tool, expected_gap, whole_answer):
    world, env = evidence_world, evidence_world.env
    env.refusals = [SeenRefusal(tool=tool, code="ng_error", message="NG did not answer this read.")]
    env.asked = [{"form": "count", "about": [], "evidence": "logs"}]
    drafts = [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "ng_error"}]
    if not whole_answer:
        inventory = world.result("list_objects", {"rows": [{"item_id": "node-1", "name": "node-1"}]},
                                 summary={"count": 1}, columns=[Column(key="name", label="Object", kind="text")])
        drafts.insert(0, {"kind": "count", "result_refs": [inventory.ref]})
    composed = compose_answer(drafts, env)
    assert all(part.claim["verification"]["passed"] for part in composed.parts)
    assert composed.parts[-1].claim["tool"] == tool
    assert bool(coverage_gaps(composed, env)) is expected_gap


def test_refusal_cannot_borrow_an_auxiliary_source_of_another_family(evidence_world):
    world, env = evidence_world, evidence_world.env
    result = world.result("logs")
    env.refusals = [SeenRefusal(tool="read_metrics", code="ng_error", message="NG did not answer this read.")]
    composed = compose_answer([{"kind": "unavailable", "result_refs": [result.ref],
                                 "unavailable_reason": "ng_error"}], env)
    assert composed.parts[0].claim["verification"]["passed"]
    assert evidence_parts(env, {"evidence": "logs"}, composed.parts) == []
    assert evidence_parts(env, {"evidence": "metric"}, composed.parts) == composed.parts


@pytest.mark.parametrize("quantity,evidence,expected_gap", [
    ("CPU cores", "metric", True), ("CPU cores", "property", False),
    ("Error Rate", "metric", False), ("Error Rate", "property", True),
])
def test_mixed_table_cannot_borrow_the_quantity_of_another_evidence_family(
        evidence_world, quantity, evidence, expected_gap):
    world, env = evidence_world, evidence_world.env
    metric = world.measure()
    prop = world.measure("num_cores", "CPU cores", "cores", "property")
    result = world.result("read_table", {"rows": [{"item_id": "node-1", "name": "node-1", "rate": 2, "cores": 16}]},
        summary={"count": 1, "row_kind": "object", "sources": [
            {"column": "rate", "measure_ref": metric.ref}, {"column": "cores", "measure_ref": prop.ref}]},
        columns=[Column(key="name", label="Object", kind="text"),
                 Column(key="rate", label="Error Rate", kind="number", unit="packets/s"),
                 Column(key="cores", label="CPU cores", kind="number", unit="cores")])
    env.asked = [{"form": "value", "about": [], "quantity": quantity, "evidence": evidence}]
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    assert composed.parts[0].claim["kind"] == "count"
    assert composed.parts[0].claim["verification"]["passed"]
    assert composed.parts[0].block == "table"
    gaps = coverage_gaps(composed, env)
    assert bool(gaps) is expected_gap
    assert all(gap.form == "evidence" for gap in gaps)


@pytest.mark.parametrize("by_result", [False, True])
def test_unavailable_uses_a_bound_source_when_no_top_level_tool_is_present(evidence_world, by_result):
    world, env = evidence_world, evidence_world.env
    part = _part(world.result("logs"), kind="unavailable") if by_result else _part(kind="unavailable")
    if not by_result:
        part.claim["source"]["tool"] = "logs"
    assert evidence_parts(env, {"evidence": "logs"}, [part]) == [part]
    assert evidence_parts(env, {"evidence": "metric"}, [part]) == []


@pytest.mark.parametrize("tool", ["read_table", "read_capacity_table"])
def test_object_inventory_table_keeps_the_requested_property_columns(evidence_world, tool):
    world, env = evidence_world, evidence_world.env
    cores = world.measure("num_cores", "CPU cores", "cores", "property")
    memory = world.measure("memory_size", "Memory", "bytes", "property")
    result = world.result(tool, {"rows": [
        {"item_id": "node-1", "name": "amber", "cores": 16, "memory": 32768},
        {"item_id": "node-2", "name": "violet", "cores": 24, "memory": 65536}]},
        summary={"count": 2, "row_kind": "object", "sources": [
            {"column": "cores", "measure_ref": cores.ref}, {"column": "memory", "measure_ref": memory.ref}]},
        columns=[Column(key="name", label="Object", kind="text"),
                 Column(key="cores", label="CPU cores", kind="number", unit="cores"),
                 Column(key="memory", label="Memory", kind="number", unit="bytes")])
    env.asked = [{"form": "which", "about": [], "quantity": "objects with their CPU cores and memory",
                  "evidence": "inventory"}]
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], env)
    [part] = composed.parts
    assert part.claim["kind"] == "count" and part.claim["verification"]["passed"]
    assert part.block == "table" and part.claim["count"] == 2
    assert {"name", "cores", "memory"} <= {column["key"] for column in part.config["columns"]}
    assert coverage_gaps(composed, env) == []
    assert evidence_parts(env, env.asked[0], [part]) == [part]


@pytest.mark.parametrize("row_kind", [None, "log_line", "alert_event"])
def test_table_shape_alone_is_not_object_inventory_evidence(evidence_world, row_kind):
    result = evidence_world.result("read_table", summary={"row_kind": row_kind})
    assert evidence_parts(evidence_world.env, {"evidence": "inventory"}, [_part(result)]) == []


@pytest.mark.parametrize("claim_kind,block", [("value", "table"), ("count", "value")])
def test_inventory_table_evidence_requires_an_object_count_table(evidence_world, claim_kind, block):
    result = evidence_world.result("read_table", summary={"row_kind": "object"})
    part = _part(result, kind=claim_kind)
    part.block = block
    assert evidence_parts(evidence_world.env, {"evidence": "inventory"}, [part]) == []



def _metric_priority_answer(world, *, key="size", label="Size", current=True, narrowed=False):
    measure = world.measure(key, label, "bytes")
    result = world.result("read_metrics", {"rows": [
        {"item_id": f"node-{index}", "name": f"node-{index}", "platform": "scality", "kind": "server",
         "value": value, "unit": "bytes", "text": f"{value} B"} for index, value in enumerate((90, 30, 10))]},
        args={"measure_ref": measure.ref, "ordering": {"direction": "desc", "limit": 3}},
        subject=Subject(measure_refs=[measure.ref]),
        columns=[Column(key="name", label="Object", kind="text"),
                 Column(key="value", label=label, kind="number", unit="bytes")])
    if narrowed:
        result.complete = False
        result.narrowed = Narrowed(by="highest values", asked=13, outside=10)
    if current:
        result.window = window_of({"kind": "latest"}, timezone=world.env.ctx.timezone, now_ms=world.env.clock())
        result.recipe.window = result.window
        result.values_mode = "last"
    world.env.store.put_result(world.env.ctx, result, world.env.store.read_result_data(world.env.ctx, result.ref))
    composed = compose_answer([{"kind": "ranking", "result_refs": [result.ref], "top_n": 3}], world.env)
    assert not composed.failed
    return composed, result, measure


@pytest.mark.parametrize("narrowed", [False, True])
@pytest.mark.parametrize("key,label,quantity,current", [
    ("size", "Size", "current size", True),
    ("storage_used", "Storage Used", "latest storage used", True),
    ("size", "Size", "size", False),
])
def test_explicit_metric_priority_is_covered_by_the_verified_matching_ranking(
        evidence_world, key, label, quantity, current, narrowed):
    world = evidence_world
    composed, _, _ = _metric_priority_answer(world, key=key, label=label, current=current, narrowed=narrowed)
    assert composed.parts[0].claim["of_total"] == (13 if narrowed else 3)
    world.env.asked = [{"form": "priority", "about": [], "quantity": quantity, "evidence": "metric"}]
    assert coverage_gaps(composed, world.env) == []


@pytest.mark.parametrize("damage", ["health", "logs", "undeclared", "hidden_value", "value_only", "unranked",
                                    "auxiliary_measure", "wrong_primary"])
def test_metric_priority_does_not_replace_health_or_another_requested_measure(evidence_world, damage):
    world = evidence_world
    composed, result, measure = _metric_priority_answer(world, current=damage != "old_window")
    asked = {"form": "priority", "about": [], "quantity": "current size", "evidence": "metric"}
    part = composed.parts[0]
    if damage in ("health", "logs", "undeclared"):
        asked["evidence"] = None if damage == "undeclared" else damage
    if damage == "wrong_quantity":
        asked["quantity"] = "current memory"
    if damage == "mixed_quantity":
        asked["quantity"] = "current size memory"
    if damage == "no_quantity":
        asked.pop("quantity")
    if damage == "averaged":
        result.values_mode = "avg"
    if damage == "hidden_value":
        part.config["columns"] = [{"key": "name"}, {"key": "value", "show": "export"}]
    if damage == "value_only":
        part.claim["kind"] = "value"
    if damage == "unranked":
        result.recipe.args.pop("ordering")
    if damage == "auxiliary_measure":
        auxiliary = world.measure("memory", "Memory", "bytes")
        other = world.result("read_metrics", args={"measure_ref": auxiliary.ref},
                             subject=Subject(measure_refs=[auxiliary.ref]))
        part.claim["source"]["result_refs"].append(other.ref)
        part.claim["measure_ref"] = auxiliary.ref
        asked["quantity"] = "current memory"
    if damage == "wrong_primary":
        other = world.result("read_metrics")
        part.claim["source"]["result_refs"].insert(0, other.ref)
    if damage in ("averaged", "unranked"):
        world.env.store.put_result(world.env.ctx, result, world.env.store.read_result_data(world.env.ctx, result.ref))
        world.env._access.clear()
    world.env.asked = [asked]
    assert coverage_gaps(composed, world.env)


@pytest.mark.parametrize("damage", ["wrong_quantity", "mixed_quantity", "no_quantity", "old_window", "averaged"])
def test_a_verified_ranking_answers_a_metric_priority_whatever_words_the_model_declared(evidence_world, damage):
    # Lukáš 11 Oct: the model reads the sentence; its declared words are never matched against the measure's name
    # (GPT-4.1 declared "top 10 E-series volumes by read IOPS last week" and paid a model round for every top N)
    world = evidence_world
    composed, result, _measure = _metric_priority_answer(world, current=damage != "old_window")
    asked = {"form": "priority", "about": [], "quantity": "current size", "evidence": "metric"}
    if damage == "wrong_quantity":
        asked["quantity"] = "current memory"
    if damage == "mixed_quantity":
        asked["quantity"] = "current size memory"
    if damage == "no_quantity":
        asked.pop("quantity")
    if damage == "averaged":
        result.values_mode = "avg"
        world.env.store.put_result(world.env.ctx, result, world.env.store.read_result_data(world.env.ctx, result.ref))
        world.env._access.clear()
    world.env.asked = [asked]
    assert coverage_gaps(composed, world.env) == []


@pytest.mark.parametrize("quantity", ["current size of Scality servers", "current size of OtherBrand servers",
                                      "current memory of Scality servers", "current size and memory of Scality servers",
                                      "top 10 Scality servers by size last week"])
def test_metric_ranking_quantity_can_include_its_verified_subject(evidence_world, quantity):
    from pyxbotagent.core.scope_ask import ScopeWord
    world = evidence_world
    composed, result, _ = _metric_priority_answer(world)
    world.env.named = [ScopeWord("Scality", "platform", "Scality", "storage", ("scality",)),
                       ScopeWord("servers", "kind", "Server", "storage", ("scality",), "server")]
    world.env.asked = [{"form": "priority", "about": [], "quantity": quantity, "evidence": "metric"}]
    assert coverage_gaps(composed, world.env) == []


@pytest.mark.parametrize("damage", [None, "incomplete", "hidden", "different_records", "members", "filtered", "missing_note", "wrong_primary"])
def test_record_configuration_contents_requires_its_actual_complete_table(evidence_world, damage):
    world = evidence_world
    result = world.result("alert_rules", {"rows": [{"name": "First", "rules": 2, "disabled": False}]},
        summary={"groups": 1, "rules": 2, "row_kind": "group",
                 "rule_coverage": {"eligibility": "unknown"},
                 "set_note": "The visible configuration does not establish actual rule coverage."},
        columns=[Column(key="name", label="Alert group", kind="text"),
                 Column(key="rules", label="Rules", kind="number"),
                 Column(key="disabled", label="Disabled", kind="text")])
    quantity = "configured NG alert groups and what limits their coverage"
    if damage == "incomplete":
        result.complete = False
    if damage == "missing_note":
        result.summary.pop("set_note")
    if damage in ("incomplete", "missing_note"):
        world.env.store.put_result(world.env.ctx, result, world.env.store.read_result_data(world.env.ctx, result.ref))
    if damage == "different_records":
        quantity = "configured alert rules"
    if damage == "members":
        quantity = "objects in alert groups"
    if damage == "filtered":
        quantity = "disabled alert groups"
    refs = [result.ref]
    if damage == "wrong_primary":
        other = world.result("list_objects", {"rows": [{"item_id": "one", "name": "First"}]}, summary={"count": 1})
        refs.insert(0, other.ref)
    composed = compose_answer([{"kind": "count", "result_refs": refs}], world.env)
    if damage == "incomplete":
        assert composed.failed
        return
    assert not composed.failed
    if damage == "hidden":
        composed.parts[0].config["columns"] = [{"key": "name"}]
    world.env.asked = [{"form": "contents", "about": [], "quantity": quantity}]
    assert bool(coverage_gaps(composed, world.env)) is (damage is not None)


@pytest.mark.parametrize("actual_class", ["storage", "network", None])
def test_metric_priority_subject_class_comes_from_primary_rows_metadata(evidence_world, actual_class):
    from pyxbotagent.compose.display import DisplayNames
    from pyxbotagent.core.scope_ask import ScopeWord
    world = evidence_world
    composed, _, _ = _metric_priority_answer(world)
    world.env.names = DisplayNames(platform_classes={"scality": actual_class}) if actual_class else DisplayNames()
    world.env.named = [ScopeWord("storage", "class", "Storage", "storage", ("scality",))]
    world.env.asked = [{"form": "priority", "about": [], "quantity": "current size of storage", "evidence": "metric"}]
    # the class word is the model's: the ranking's rows are what NG read, whatever class they are
    assert coverage_gaps(composed, world.env) == []


def test_export_only_column_is_not_displayed_property_evidence(evidence_world):
    world = evidence_world
    prop = world.measure("memory_bytes", "Memory", "bytes", "property")
    result = world.result("read_table", summary={"sources": [{"column": "memory", "measure_ref": prop.ref}]})
    part = _part(result, columns=[{"key": "name"}, {"key": "memory", "show": "export"}])
    asked = {"evidence": "property", "quantity": "Memory"}
    assert evidence_parts(world.env, asked, [part]) == []
    part.config["columns"][1].pop("show")
    assert evidence_parts(world.env, asked, [part]) == [part]


@pytest.mark.parametrize("damage", [None, "incomplete", "no_condition", "column", "other_quantity", "contents", "value",
                                     "wrong_state", "negated", "other_subject", "different_property", "different_threshold"])
def test_executed_inventory_property_filter_proves_which_members_passed(evidence_world, damage):
    from pyxbotagent.compose.display import DisplayNames
    world = evidence_world
    world.env.names = DisplayNames(kinds={("scality", "server"): "Worker"})
    condition = {"key": "lifecycle_band", "op": "eq", "value": "hot"}
    result = world.result("list_objects", {"rows": [{"item_id": "one", "name": "Worker"}]},
                          args={"scope": {"platform": "scality", "kind": "server"}, "conditions": [condition]}, summary={"count": 1})
    item = {"form": "which", "quantity": "workers in lifecycle band hot", "evidence": "property"}
    if damage == "wrong_state":
        item["quantity"] = "workers in lifecycle band cold"
    if damage == "negated":
        item["quantity"] = "workers not in lifecycle band hot"
    if damage == "other_subject":
        item["quantity"] = "switches in lifecycle band hot"
    if damage in ("different_property", "different_threshold"):
        result.recipe.args["conditions"] = [{"key": "memory_used", "op": "eq", "value": 128, "unit": "GiB"}]
        item["quantity"] = "workers with allocated memory 128 GiB"
        if damage == "different_threshold":
            result.recipe.args["conditions"][0]["value"] = 64
            item["quantity"] = "workers with memory used 128 GiB"
    if damage == "incomplete":
        result.complete = False
    if damage == "no_condition":
        result.recipe.args = {"names": ["hot"]}
    if damage == "column":
        result.recipe.args["conditions"][0]["axis"] = "column"
    if damage == "other_quantity":
        item["quantity"] = "allocated memory"
    if damage in ("contents", "value"):
        item["form"] = damage
    world.env.store.put_result(world.env.ctx, result, world.env.store.read_result_data(world.env.ctx, result.ref))
    part = _part(result)
    assert bool(evidence_parts(world.env, item, [part])) is (damage is None)


@pytest.mark.parametrize("damage", [None, "unranked", "limit", "hidden_name", "wrong_id", "wrong_ref", "auxiliary"])
def test_a_top_or_bottom_one_value_card_names_the_actual_selected_object(evidence_world, damage):
    from pyxbotagent.core.refs import ObjectRef, Origin
    world = evidence_world
    ctx, store = world.env.ctx, world.env.store
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="sample-01", platform="scality", kind="server",
                    name="Sample", verified_by="search", verified_at=world.env.clock(), status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="Sample"))
    store.put_object_ref(ctx, obj)
    measure = world.measure("size", "Size", "bytes")
    result = world.result("read_metrics", {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref,
        "name": obj.name, "platform": obj.platform, "kind": obj.kind, "value": 25, "unit": "bytes", "text": "25 B"}]},
        args={"measure_ref": measure.ref, "ordering": {"direction": "asc", "limit": 1}},
        subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]),
        columns=[Column(key="name", label="Object", kind="text"), Column(key="value", label="Size", kind="number", unit="bytes")])
    composed = compose_answer([{"kind": "value", "result_refs": [result.ref], "row": {"position": 0}}], world.env)
    assert not composed.failed
    part = composed.parts[0]
    if damage == "unranked":
        result.recipe.args.pop("ordering")
    if damage == "limit":
        result.recipe.args["ordering"]["limit"] = 5
    if damage == "hidden_name":
        part.config["subject"]["label"] = ""
    if damage == "wrong_id":
        part.config["subject"]["item_id"] = "different"
    if damage == "wrong_ref":
        part.config["subject"]["ref"] = "o_999"
    if damage == "auxiliary":
        other = world.result("read_metrics", {"rows": []})
        part.claim["source"]["result_refs"].insert(0, other.ref)
    store.put_result(ctx, result, store.read_result_data(ctx, result.ref));world.env._access.clear()
    world.env.asked = [{"form": "which", "about": [], "quantity": "Size", "evidence": "metric"}]
    assert bool(coverage_gaps(composed, world.env)) is (damage is not None)


@pytest.mark.parametrize("value,requested,expected", [
    (-1, "1", False), (1, "-1", False), (-1, "-1", True),
    (-0.5, "0.5", False), (-0.5, "-0.5", True),
    ("v1.2", "v1-2", False), ("v1.2", "v1.2", True),
    ("hot standby", "hot", False), ("hot standby", "hot standby", True),
])
def test_inventory_property_predicate_preserves_literal_values(evidence_world, value, requested, expected):
    from pyxbotagent.compose.display import DisplayNames
    world = evidence_world
    world.env.names = DisplayNames(kinds={("scality", "server"): "Worker"})
    result = world.result("list_objects", {"rows": [{"item_id": "one", "name": "Worker"}]},
                          args={"scope": {"platform": "scality", "kind": "server"},
                                "conditions": [{"key": "value_code", "op": "eq", "value": value}]},
                          summary={"count": 1})
    item = {"form": "which", "quantity": f"workers with value code {requested}", "evidence": "property"}
    assert bool(evidence_parts(world.env, item, [_part(result)])) is expected
