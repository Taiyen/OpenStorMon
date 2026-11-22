"""The .40 turns of 8. 10. after the code read went live (claude-sonnet-5). aefcd899: 'Which volumes of SIM - eseries
and Compellent had the highest write latency last week? Show read IOPS, write IOPS and both latencies.' was answered
by a ranking read over every E-series and Compellent volume (88, the volumes of SIM - eseries - 2 too) that showed
write latency only, and passed as complete. Now a read over every object of a kind on the platform of an object the
person named, which holds objects of that kind, fails its draft (R-TOPIC) and the put-right says what to read; a
ranking is held to every measure the sentence names. 1047bcd5: a question with no option ('Which of these do you
mean?' over nothing) passed and kept the code read away; now it fails unless its own sentence asks something."""

from __future__ import annotations

import json
import re
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.ask import Binding
from pyxbotagent.core.config import Config
from pyxbotagent.core.errors import NgError
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials, turn_world
from pyxbotagent.tools.measure import AGGREGATE_PATH
from tests.conftest import TestNg
from tests.xbot_v3_table.test_code_read_second_review import SearchingLab
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import ( declaring_table,  # noqa: F401
    ITEMS, RELATIONS, SIX, TYPED, VOLUME_METRICS, WHICH, Lab, code_steps, found, gave_up, made, real_catalog, step,
    table_of, texts, world)


class Ranked(SearchingLab):
    """NG's search and ordering, with values ordered so the top ten by any measure mix the volumes of both E-series
    arrays and of Compellent, as on .40. `exact`: the search finds whole names only."""

    exact = False

    def value(self, one: dict[str, Any], key: str, values: str) -> float:
        if one["subsystem"] != "volume" or one["hw_type"] not in ("eseries", "compellent"):
            return super().value(one, key, values)
        tail = [f"sc-v{at}" for at in range(17, 57)]
        mixed = [ref for at in range(1, 17) for ref in (f"es-{at}", f"es-{at + 16}", f"sc-v{at}")]
        order = [ref for ref in tail + mixed if any(row["item_id"] == ref for row in self.items)]
        factor = 1 + sorted(self.metrics[(one["hw_type"], one["subsystem"])]).index(key)
        return float((order.index(one["item_id"]) + 1) * factor * (2 if values == "max" else 1))

    def answer(self, method: str, path: str, payload: Any) -> Any:
        out = Lab.answer(self, method, path, payload) if self.exact else super().answer(method, path, payload)
        ordering = payload.get("ordering") if isinstance(payload, dict) and path == AGGREGATE_PATH else None
        if isinstance(out, dict) and isinstance(ordering, dict):
            rows = sorted(out["items"], key=lambda row: row["value"], reverse=ordering.get("direction") == "desc")
            out = {**out, "items": rows[:ordering.get("limit") or len(rows)]}
        return out


def eseries_twice(ng, *, second: bool = True, exact: bool = False) -> Lab:
    """aefcd899's estate: SIM - eseries with 16 volumes, SIM - eseries - 2 with 16 more, 56 Compellent volumes."""
    lab = Ranked(ng)
    lab.exact = exact
    lab.kind("compellent", "Dell Compellent", "device", "Device", metrics={},
             members=[("sc-1", "SIM - compellent", None), ("sc-2", "SIM - compellent - 2", None)])
    lab.kind("compellent", "Dell Compellent", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"sc-v{at}", f"sc-volume-{at:02d}", "sc-1" if at <= 28 else "sc-2") for at in range(1, 57)])
    lab.kind("eseries", "E-series", "device", "Device", metrics={},
             members=[("es-device", "SIM - eseries", None)] + ([("es-device-2", "SIM - eseries - 2", None)]
                                                               if second else []))
    lab.kind("eseries", "E-series", "volume", "Volume", metrics=VOLUME_METRICS,
             members=[(f"es-{at}", f"es-volume-{at:02d}", "es-device" if at <= 16 else "es-device-2")
                      for at in range(1, 33 if second else 17)])
    return lab.record()


def offered(seen: list[dict[str, Any]], label: str) -> str:
    """The ref the newest look-up that offered a measure of that label gave it."""
    offers = [one for one in seen if one.get("tool") == "capabilities"]
    return next(one["ref"] for offer in reversed(offers) for one in offer["refs_out"]["measure_refs"]
                if one["label"] == label)


LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
BOTH = {"kind": "volume", "platforms": ["eseries", "compellent"]}
FOUR = ("Latency Write", "IO Read", "IO Write", "Latency Read")


def ranked_over(scope: dict[str, Any], label: str = "Latency Write") -> Callable[[list[dict[str, Any]]], Any]:
    return lambda seen: {"subject": {"scope": scope}, "measure_ref": offered(seen, label), "period": LAST_WEEK,
                         "ordering": {"direction": "desc", "limit": 10}}


def table_of_ten(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """aefcd899's read of the four measures over the ten ranked volumes (refused: avg, where 'highest' is the peak)."""
    ranked = [one for one in seen if one.get("tool") == "read_metrics"][-1]
    return {"object_refs": [one["ref"] for one in ranked["refs_out"]["object_refs"]],
            "columns": [[offered(seen, one)] for one in ("IO Read", "IO Write", "Latency Read", "Latency Write")],
            "period": LAST_WEEK, "values": "avg", "order_by": {"column": "column_4", "direction": "desc", "limit": 10}}


def ranking_of(tool: str, top: int = 10) -> Callable[[list[dict[str, Any]]], Any]:
    """The ranking draft over the newest read of the tool, with the ask the model declared in aefcd899."""
    return lambda seen: {"claims": [{"kind": "ranking", "result_refs": [made(seen, tool, "result_ref")], "top_n": top}],
                         "asked": [{"form": "priority", "about": [], "quantity": "write latency",
                                    "evidence": "metric"}]}


def table_over_union(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """The read the put-right asks for: the four measures over the union, peak, ordered by write latency."""
    return {"selection_ref": made(seen, "combine_selections", "selection_ref"),
            "columns": [[offered(seen, one)] for one in FOUR], "period": LAST_WEEK, "values": "max",
            "order_by": {"column": "column_1", "direction": "desc", "limit": 10}}


#: aefcd899 as the model made it, up to its one compose_answer.
AEFCD899 = [step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
            step("search_objects", {"query": "SIM - eseries"}),
            step("search_objects", {"query": "Compellent"}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                         "container_ref": found(seen, "SIM - eseries")}}),
            step("capabilities", {"scope": BOTH, "query": "latency iops"}),
            step("read_metrics", ranked_over(BOTH)),
            step("read_table", table_of_ten),
            step("compose_answer", ranking_of("read_metrics"))]
#: The put-right as told: the Compellent volumes listed, joined with the listing under SIM - eseries, one table.
AS_TOLD = [step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
           step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                    "b": made(seen, "list_objects", "selection_ref", 1)}),
           step("read_table", table_over_union),
           step("compose_answer", ranking_of("read_table"))]


def told(model: ScriptedAdapter) -> str:
    """What the put-right round told the model: the errors of its compose_answer call."""
    for one in model.requests[-1]["messages"]:
        content = json.loads(one["content"]) if one.get("role") == "tool" else {}
        if content.get("tool") == "compose_answer" and isinstance(content.get("error"), dict):
            return " | ".join(content["error"]["detail"]["errors"])
    return ""


def checks(message: dict[str, Any]) -> list[str]:
    return [str(one["summary"]) for one in message["trace"] if one["kind"] == "check"]


def partial(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge.get("kind") == "partial"]


def ranked_names(message: dict[str, Any]) -> list[str]:
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], texts(message)
    return [one["label"] for one in claim["top"]]


def told_set(seen: list[dict[str, Any]]) -> str:
    """The set the put-right tells the model to read over."""
    for one in reversed(seen):
        error = one.get("error") if one.get("tool") == "compose_answer" else None
        found = re.search(r"Read again over (s_\d+)", " ".join(error["detail"]["errors"])) if error else None
        if found:
            return found.group(1)
    raise AssertionError("the put-right named no set")


def table_over_told(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"selection_ref": told_set(seen), "columns": [[offered(seen, one)] for one in FOUR], "period": LAST_WEEK,
            "values": "max", "order_by": {"column": "column_1", "direction": "desc", "limit": 10}}


def code_listed(message: dict[str, Any]) -> list[tuple[str, Any]]:
    """The calls code made after its listing note, until the next model call."""
    trace = message["trace"]
    at = next(index for index, one in enumerate(trace) if "; code lists the ones the put-right" in str(one["summary"]))
    out = []
    for one in trace[at + 1:]:
        if one["kind"] == "model":
            break
        if one["kind"] == "tool":
            out.append((one["tool"], one["ok"]))
    return out


def test_aefcd899_a_ranking_of_every_volume_of_the_named_array_s_platform_is_put_right(world):
    chat, _lab = world(eseries_twice)
    # the put-right as the round allows it: read_table over the set code made, then compose_answer
    message, model = chat(WHICH, AEFCD899 + [step("read_table", table_over_told),
                                             step("compose_answer", ranking_of("read_table"))])
    said = told(model)
    # the first answer is no answer: its read reached the volumes of SIM - eseries - 2 too
    assert "1 check(s) of meaning failed; the model is asked once to put its drafts right" in checks(message)
    assert code_listed(message) == [("list_objects", True), ("combine_selections", True)], code_listed(message)
    assert re.fullmatch(
        r"a ranking draft failed R-TOPIC: r_3 was read over every Volume of E-series, while the person named SIM - "
        r"eseries: a read of the Volumes of SIM - eseries keeps to the ones under it\. Read again over s_\d+ \(the "
        r"Volumes listed under it joined with the Volumes of Dell Compellent\), as one read_table over that set with "
        r"columns of resp_t_w, read_io, resp_t_r, write_io for the period asked and values max, order_by column_1 "
        r"\(resp_t_w\) desc with limit 10, and draft the ranking over that table", said), said
    # two calls of the model in the put-right: the ten of the 72 asked, none of SIM - eseries - 2, every measure named
    names = ranked_names(message)
    columns = [one["label"].split(",")[0] for one in table_of(message)["config"]["columns"]
               if one["key"].startswith("column_")]
    assert (len(names), columns, partial(message), len(model.requests)) == (10, list(FOUR), [], 10), texts(message)
    assert not {f"es-volume-{at}" for at in range(17, 33)} & set(names) and "of 72" in texts(message), texts(message)
    # the model gives up in the put-right, or sends the same ranking again: the code read ranks the 72 itself
    for put_right in (gave_up("other"), step("compose_answer", ranking_of("read_metrics"))):
        chat, _lab = world(eseries_twice)
        message, model = chat(WHICH, AEFCD899 + [put_right])
        names = ranked_names(message)
        columns = [one["label"].split(",")[0] for one in table_of(message)["config"]["columns"]
                   if one["key"].startswith("column_")]
        # 11 Oct: code ranks as the model ranked in this turn (its top 10), never by the sentence's words
        assert (len(names), columns, bool(code_steps(message)), len(model.requests)) == (10, list(FOUR), True, 9), (
            texts(message))
        assert not {f"es-volume-{at}" for at in range(17, 33)} & set(names), names


ES = {"kind": "volume", "platform": "eseries"}


def ranked_after_search(scope: dict[str, Any]) -> list[Any]:
    """SIM - eseries searched, then a ranking read over the scope and drafted, sent again in the put-right."""
    rank = step("compose_answer", ranking_of("read_metrics"))
    return [step("search_objects", {"query": "SIM - eseries"}), step("capabilities", {"scope": BOTH,
                                                                                      "query": "latency iops"}),
            step("read_metrics", ranked_over(scope)), rank, rank]


@pytest.mark.parametrize("sentence", [
    "Rank all volumes by write latency last week and tell me where the volumes of SIM - eseries stand",
    "Which volumes had a higher write latency than those of SIM - eseries last week?",
    "Show the 10 volumes with the highest write latency last week compared to SIM - eseries",
])
def test_every_volume_ranked_against_a_named_array_is_no_read_to_keep_under_it(world, sentence):
    chat, _lab = world(eseries_twice)
    message, model = chat(sentence, ranked_after_search(BOTH))
    [claim] = message["claims"]
    assert (claim["kind"], claim["verification"]["passed"]) == ("ranking", True) and "R-TOPIC" not in told(model), (
        told(model))


@pytest.mark.parametrize("sentence, scope", [
    # the array's own platform said, and the array said after 'of': the platform word does not widen it
    ("Which E-series volumes of SIM - eseries had the highest write latency last week?", ES),
    # a scope of the kind alone reads every platform the read covered
    (WHICH, {"kind": "volume"}),
])
def test_a_platform_word_of_the_array_or_a_scope_of_the_kind_alone_is_kept_under_the_array(world, sentence, scope):
    chat, _lab = world(eseries_twice)
    message, model = chat(sentence, ranked_after_search(scope))
    assert "a ranking draft failed R-TOPIC: r_2 was read over every Volume of E-series" in told(model), told(model)
    assert not [one for one in message["claims"] if one["kind"] == "ranking" and one["verification"]["passed"]
                and {f"es-volume-{at}" for at in range(17, 33)} & {row["label"] for row in one["top"]}], texts(message)


def test_a_declared_priority_is_ranked_as_the_model_ranked_whatever_quantity_it_wrote(world):
    # 11 Oct: the declared quantity's words are never matched; the model's own ranking read says what is ranked by
    def asking_of(quantity: str) -> Callable[[list[dict[str, Any]]], Any]:
        return lambda seen: {**ranking_of("read_metrics")(seen), "asked": [
            {"form": "priority", "about": [], "quantity": quantity, "evidence": "metric"}]}

    for sentence in (WHICH, "Show a table of read IOPS, write IOPS and both latencies of the volumes of SIM - eseries "
                            "and Compellent last week"):
        chat, _lab = world(eseries_twice)
        message, _model = chat(sentence, AEFCD899[:-1] + [step("compose_answer", asking_of("read IOPS")),
                                                          gave_up("other")])
        assert bool(code_steps(message)) and len(ranked_names(message)) == 10, texts(message)
        badges = json.dumps([one for block in message["blocks"] for one in block.get("badges") or []])
        # the note claims only the ranking's measure, direction and count, never its set or statistic (review 11 Oct)
        assert "ranked by the measure, the direction and the count of this turn's ranking read" in badges, badges
        assert texts(message).startswith("Top 10 Volumes by ") and "Latency Write first" in texts(message)


def test_counterexample_a_priority_with_no_ranking_the_model_read_reads_nothing(world, caplog):
    caplog.set_level("INFO", logger="pyxbotagent.trace.check")
    chat, _lab = world(eseries_twice)
    # both listings and their union, but no ranking read by the model
    message, _model = chat(WHICH, AEFCD899[:5] + AS_TOLD[:2] + [step("compose_answer", lambda seen: {
        "claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "other"}],
        "asked": [{"form": "priority", "about": [made(seen, "combine_selections", "selection_ref")],
                   "quantity": "write latency", "evidence": "metric"}]})]
                           + [gave_up("other")])
    assert code_steps(message) == [] and "the model read no ranking this turn" in caplog.text, caplog.text[-400:]


#: The typed turns' first round: both listings and their union made, then the ranking read over both platforms.
LISTED_THEN_RANKED = [step("search_objects", {"query": "SIM - eseries"}),
                      step("search_objects", {"query": "Compellent"}),
                      step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                                   "container_ref": found(seen, "SIM - eseries")}}),
                      AS_TOLD[0], AS_TOLD[1],
                      step("capabilities", {"scope": BOTH, "query": "latency iops"}),
                      step("read_metrics", ranked_over(BOTH)),
                      step("compose_answer", ranking_of("read_metrics"))]


def test_the_ranking_put_right_over_the_union_answers_and_one_read_over_it_at_once_passes(world):
    chat, _lab = world(eseries_twice)
    message, model = chat(WHICH, LISTED_THEN_RANKED + AS_TOLD[2:])
    assert ("Read again over s_3 (the Volumes listed under it joined with the Volumes of Dell Compellent), as one "
            "read_table over that set with columns of resp_t_w, read_io, resp_t_r, write_io") in told(model)
    names = ranked_names(message)
    columns = [one["label"].split(",")[0] for one in table_of(message)["config"]["columns"]
               if one["key"].startswith("column_")]
    # the ten of the 72 asked, none of SIM - eseries - 2, with every measure the sentence names
    assert (len(names), columns, partial(message)) == (10, list(FOUR), []), texts(message)
    assert not {f"es-volume-{at}" for at in range(17, 33)} & set(names), names
    # negative: read over the union from the start, the answer passes at once
    chat, _lab = world(eseries_twice)
    message, model = chat(WHICH, LISTED_THEN_RANKED[:-2] + AS_TOLD[2:])
    assert (len(ranked_names(message)), partial(message), len(model.requests)) == (10, [], 8), checks(message)
    assert not [one for one in checks(message) if "failed" in one or "not given" in one], checks(message)


def ranked_storage(ng) -> Lab:
    """3PAR and NetApp volumes under their arrays, read in NG's order."""
    lab = Ranked(ng)
    for platform, label in (("3par", "3PAR"), ("netapp", "NetApp")):
        lab.kind(platform, label, "device", "Device", metrics={}, members=[(f"{platform}-array", f"{label} 1", None)])
        lab.kind(platform, label, "volume", "Volume", metrics=VOLUME_METRICS,
                 members=[(f"{platform}-v{at}", f"{platform}-vol-{at}", f"{platform}-array") for at in range(1, 6)])
    return lab.record()


TWO = {"kind": "volume", "platforms": ["3par", "netapp"]}
SHOW = ("Which volumes of 3PAR and NetApp had the highest write latency last week? Show read IOPS, write IOPS and "
        "both latencies.")


def ranked_three(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {**ranked_over(TWO)(seen), "ordering": {"direction": "desc", "limit": 3}}


def table_of_the_ranked(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """The four measures over the set the ranking holds, as the put-right tells."""
    return {"selection_ref": made(seen, "read_metrics", "selection_ref"),
            "columns": [[offered(seen, one)] for one in FOUR], "period": LAST_WEEK, "values": "max",
            "order_by": {"column": "column_1", "direction": "desc", "limit": 3}}


def values_of_the_ranked(seen: list[dict[str, Any]]) -> dict[str, Any]:
    """A value draft of each volume the ranking read, in place of the ranking."""
    ranked = [one for one in seen if one.get("tool") == "read_metrics"][-1]
    return {"claims": [{"kind": "value", "result_refs": [ranked["refs_out"]["result_ref"]],
                        "subject": {"object_refs": [one["ref"]]}} for one in ranked["refs_out"]["object_refs"][:3]]}


def test_a_ranking_is_held_to_every_measure_the_sentence_names(world):
    chat, _lab = world(ranked_storage)
    ranked = [step("capabilities", {"scope": TWO, "query": "latency iops"}), step("read_metrics", ranked_three),
              step("compose_answer", ranking_of("read_metrics", 3))]
    message, model = chat(SHOW, ranked + [step("read_table", table_of_the_ranked),
                                          step("compose_answer", ranking_of("read_table", 3))])
    # the ranking alone does not pass as complete: the measures the sentence asks to see are not shown
    assert [one for one in checks(message) if one.startswith("answer check: 1 part(s) of the question not given")]
    assert ("the sentence asks read IOPS, write IOPS and read latency of netapp volume, and the ranking shows Latency "
            "Write only: read_table over the objects it ranked (s_1) with columns of resp_t_w, read_io, resp_t_r, "
            "write_io for the period asked and values max, order_by column_1 (resp_t_w) desc with limit 3, and draft "
            "the ranking (top_n 3) over that table") in told(model), told(model)
    # put right as told, the answer shows them beside the ranking
    tables = [one for one in message["blocks"] if one.get("type") == "table"]
    shown = {label.split(",")[0] for one in tables for label in
             (column["label"] for column in one["config"]["columns"] if column["key"].startswith("column_"))}
    assert (set(FOUR) <= shown, partial(message)) == (True, []), texts(message)
    # the same ranking drafted as a value of each ranked volume is held to them too
    chat, _lab = world(ranked_storage)
    message, model = chat(SHOW, ranked[:2] + [step("compose_answer", values_of_the_ranked)] * 2)
    assert ("the sentence asks read IOPS, write IOPS and read latency of netapp volume, and the ranking shows Latency "
            "Write only: read_table over the objects it ranked (s_1)") in told(model), told(model)
    # negative: the same ranking where the sentence names no other measure passes at once, on both platforms
    chat, _lab = world(ranked_storage)
    message, model = chat("Which volumes of 3PAR and NetApp had the highest write latency last week?", ranked)
    assert (len(ranked_names(message)), len(model.requests), partial(message)) == (3, 3, []), checks(message)
    # negative: a table of every measure named, over the volumes of both platforms, passes at once
    chat, _lab = world(ranked_storage)
    message, model = chat(SHOW, [
        step("list_objects", {"scope": {"kind": "volume", "platform": "3par"}}),
        step("list_objects", {"scope": {"kind": "volume", "platform": "netapp"}}),
        step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                 "b": made(seen, "list_objects", "selection_ref", 1)}),
        step("capabilities", {"scope": TWO, "query": "latency iops"}),
        step("read_table", lambda seen: {**table_over_union(seen), "order_by": {"column": "column_1",
                                                                                  "direction": "desc", "limit": 3}}),
        step("compose_answer", ranking_of("read_table", 3))])
    assert (len(ranked_names(message)), len(model.requests), partial(message)) == (3, 6, []), checks(message)


def ranked_hosts(ng) -> Lab:
    """Two ESXi hosts of VMware and their VMs, read in NG's order."""
    lab = Ranked(ng, class_="virtualization", class_label="Server")
    lab.kind("vmware", "VMware", "esxi", "ESXi", metrics={"cpu_utilization_percent": ("CPU %", "percent")},
             members=[("esx-4", "esxi-04.dr.lab.local", None), ("esx-5", "esxi-05.dr.lab.local", None)])
    lab.kind("vmware", "VMware", "vm", "VM", metrics={"cpu_utilization_percent": ("CPU %", "percent")},
             members=[(f"vm-{at}", f"app-vm-{at}", "esx-4" if at <= 3 else "esx-5") for at in range(1, 6)])
    return lab.record()


VMS = {"kind": "vm", "platform": "vmware"}
BUSIEST = "Which VMs on esxi-04.dr.lab.local had the highest CPU usage last week?"


def test_vms_of_a_named_host_are_ranked_under_it_never_over_every_vm_of_its_platform(world):
    host = step("search_objects", {"query": "esxi-04.dr.lab.local"})
    look = step("capabilities", {"scope": VMS, "query": "CPU"})

    def ranked(subject: Callable[[list[dict[str, Any]]], dict[str, Any]]) -> Any:
        return step("read_metrics", lambda seen: {"subject": subject(seen), "measure_ref": offered(seen, "CPU %"),
                                                  "period": LAST_WEEK, "ordering": {"direction": "desc", "limit": 3}})

    def ranking(seen: list[dict[str, Any]]) -> dict[str, Any]:
        return {"claims": [{"kind": "ranking", "result_refs": [made(seen, "read_metrics", "result_ref")],
                            "top_n": 3}],
                "asked": [{"form": "priority", "about": [], "quantity": "CPU usage", "evidence": "metric"}]}

    chat, _lab = world(ranked_hosts)
    message, model = chat(BUSIEST, [host, look, ranked(lambda seen: {"scope": VMS}), step("compose_answer", ranking),
                                    step("compose_answer", ranking)])
    assert re.search(r"was read over every VM of VMware, while the person named esxi-04\.dr\.lab\.local: a read of "
                     r"the VMs of esxi-04\.dr\.lab\.local keeps to the ones under it\. Read again over the VMs listed "
                     r"under it \(s_\d+\)", told(model)), told(model)
    # sent again unchanged: code reads the CPU of the VMs it listed under the host, ranked as the model ranked
    assert len(ranked_names(message)) == 3 and bool(code_steps(message)), texts(message)
    # negative: the VMs related to the host, ranked, pass at once
    chat, _lab = world(ranked_hosts)
    message, model = chat(BUSIEST, [
        host, step("relations", lambda seen: {"object_ref": found(seen, "esxi-04.dr.lab.local"),
                                              "direction": "children", "kind": "vm"}),
        look, ranked(lambda seen: {"selection_ref": made(seen, "relations", "selection_ref")}),
        step("compose_answer", ranking)])
    assert (ranked_names(message), len(model.requests)) == (["app-vm-3", "app-vm-2", "app-vm-1"], 5), checks(message)
    # negative: VMs asked for not on the host are no read to keep under it
    chat, _lab = world(ranked_hosts)
    message, model = chat(BUSIEST.replace(" on ", " not on "), [host, look, ranked(lambda seen: {"scope": VMS}),
                                                                step("compose_answer", ranking),
                                                                step("compose_answer", ranking)])
    assert len(ranked_names(message)) == 3 and "keeps to the ones under it" not in told(model), told(model)


HOW_MANY = "How many volumes does SIM - eseries have?"
ONE_ARRAY = "Which volumes of SIM - eseries had the highest write latency last week?"


def count_of(at: int) -> Callable[[list[dict[str, Any]]], Any]:
    return lambda seen: {"claims": [{"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref", at)]}]}


def test_a_count_of_every_volume_of_the_platform_is_no_count_of_the_named_array_s_unless_it_holds_them_all(world):
    searched = step("search_objects", {"query": "SIM - eseries"})
    platform = step("list_objects", {"scope": {"kind": "volume", "platform": "eseries"}})
    under = step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                         "container_ref": found(seen, "SIM - eseries")}})
    # two arrays on the platform: 32 is no answer, the put-right lists the 16 under it
    chat, _lab = world(eseries_twice)
    message, model = chat(HOW_MANY, [searched, platform, step("compose_answer", count_of(0)), under,
                                     step("compose_answer", count_of(1))])
    # code listed the 16 under it before the put-right: the told names that set and its listing
    assert re.search(r"Read again over the Volumes listed under it \(s_\d+\), and draft over that read \(r_\d+ is "
                     r"that listing\)", told(model)), told(model)
    assert [(one["kind"], one["count"]) for one in message["claims"]] == [("count", 16)], texts(message)
    # negative: the array holds every volume of its platform, as the listing's rows show: a ranking over it stands
    chat, _lab = world(lambda ng: eseries_twice(ng, second=False))
    message, model = chat(ONE_ARRAY, [searched, platform, step("capabilities", {"scope": {"kind": "volume",
                                                                                          "platform": "eseries"},
                                                                                "query": "latency"}),
                                      step("read_table", lambda seen: {
                                          "selection_ref": made(seen, "list_objects", "selection_ref"),
                                          "columns": [[offered(seen, "Latency Write")]], "period": LAST_WEEK,
                                          "values": "max", "order_by": {"column": "column_1", "direction": "desc",
                                                                        "limit": 3}}),
                                      step("compose_answer", lambda seen: {"claims": [{
                                          "kind": "ranking", "result_refs": [made(seen, "read_table", "result_ref")],
                                          "top_n": 3}]})])
    assert (ranked_names(message), len(model.requests)) == (["es-volume-16", "es-volume-15", "es-volume-14"], 5), (
        checks(message))


@pytest.fixture
def picked_turn(clock, real_catalog, metadata_cache):
    """turn(build, sentence, name, target, steps) -> (message, model): one turn whose sentence carries an editor pick
    of `name`."""
    def run(build: Callable[[Any], Lab], sentence: str, name: str, target: dict[str, Any],
            steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        ng = TestNg()
        store = MemoryStore(clock=clock)
        store.open_thread(chat_context())
        build(ng)
        runtime = Runtime(config=Config(), clock=clock, store=store, catalog=real_catalog,
                          ng_factory=lambda ctx, creds: ng)
        model = ScriptedAdapter(steps, language="en")
        at = sentence.index(name)
        pick = Binding.model_validate({"type": "object", "range": {"start": at, "end": at + len(name)},
                                       "text": name, "target": target})
        request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                              turn_token="turn-picked-1", bindings=[pick])
        message = run_turn(request, runtime, adapter_factory=lambda choice: model, registry=default_registry(),
                           environ={})
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message, model

    return run


def asking(options: Any, why: str = "other") -> Any:
    def draft(seen: list[dict[str, Any]]) -> dict[str, Any]:
        return declaring_table({"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "confirming to proceed with Read/Write throughput as the data columns.",
            "options": options(seen) if callable(options) else options, "why": why, "allow_free_text": True}}]})(seen)
    return draft


#: 1047bcd5 up to its question: SIM - eseries picked in the editor, both listings, their union, three look-ups.
PICKED = [step("search_objects", {"query": "Compellent", "scope": {"kind": "device"}}),
          step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
          step("list_objects", {"scope": {"kind": "volume", "container_ref": "o_1"}}),
          step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 0),
                                                   "b": made(seen, "list_objects", "selection_ref", 1)}),
          *(step("capabilities", {"scope": {"kind": "volume", "platform": "compellent"}, "query": query})
            for query in ("IOPS", "data", "read data write data"))]
ESERIES_PICK = {"item_id": "es-device", "platform": "eseries", "kind": "device"}


#: TYPED without its period and its other measures: a sentence that names no window.
NO_PERIOD = "Show me a table of all storage volumes from SIM - eseries and Compellent with read IOPS and write IOPS."


def test_1047bcd5_a_question_with_no_option_is_no_answer_and_the_table_is_read(picked_turn):
    # 'which of these' over nothing, and 'which period' when the sentence says 'over the last 7 days'
    for why, said in (("other", "a question of why other with no option gives the person nothing to choose"),
                      ("missing_period", "a question of why missing_period with no option asks for the period, which "
                                         "the sentence already names")):
        message, model = picked_turn(eseries_twice, TYPED, "SIM - eseries", ESERIES_PICK, PICKED + [
            step("compose_answer", asking([], why)), step("compose_answer", asking([], why))])
        assert "1 check(s) of meaning failed; the model is asked once to put its drafts right" in checks(message)
        assert f"a question draft failed R-OPTIONS-FROM-RESULTS: {said}" in told(model), told(model)
        # the question sent again is still no answer: code reads the table the sentence asks over the union
        [claim] = message["claims"]
        columns = [one["label"] for one in table_of(message)["config"]["columns"] if one["key"].startswith("column_")]
        assert (claim["kind"], claim["count"], columns) == (
            "count", 72, [f"{one}, avg, the last 7 days, ending now" for one in SIX]), texts(message)
        assert code_steps(message) and "do you mean?" not in json.dumps(message)
    # negatives: options XorMon checks (periods, measures it offered, objects it found), or a free-text question of
    # what the sentence does not say, stay the question; code reads nothing
    arrays = PICKED[:5] + [tool_calls(("search_objects", {"query": "SIM - compellent"}),
                                      ("search_objects", {"query": "SIM - compellent - 2"}))]
    for why, options, asked, steps, sentence in (
            ("missing_period", [{"value": "today"}, {"value": "lastWeek"}], "Which period do you mean?", PICKED, TYPED),
            ("missing_measure", lambda seen: [{"value": offered(seen, "IO Read")}, {"value": offered(seen,
                                                                                                   "IO Write")}],
             "Which measure do you mean?", PICKED, TYPED),
            ("ambiguous_object", lambda seen: [{"object_ref": found(seen, "SIM - compellent")},
                                               {"object_ref": found(seen, "SIM - compellent - 2")}],
             "Which one do you mean?", arrays, TYPED),
            ("missing_period", [], "Which period do you mean?", PICKED, NO_PERIOD)):
        message, _model = picked_turn(lambda ng: eseries_twice(ng, exact=True), sentence, "SIM - eseries",
                                      ESERIES_PICK, steps + [step("compose_answer", asking(options, why))])
        [claim] = message["claims"]
        assert (claim["kind"], claim["verification"]["passed"], code_steps(message)) == ("question", True, []), (
            why, texts(message))
        assert claim["question"].endswith(asked) and len(claim["options"]) == len(
            options if isinstance(options, list) else [1, 2]), claim


def test_which_of_the_kind_the_sentence_leaves_open_stays_a_question(world):
    # 'the volumes' names a kind, not which ones: a free-text 'which do you mean?' still asks something
    from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import volumes_lab

    chat_, _lab = world(volumes_lab)
    message, _model = chat_("Show me the write latency of the volumes last week",
                            [step("capabilities", {"scope": {"kind": "volume", "platform": "eseries"},
                                                   "query": "write latency"}),
                             step("compose_answer", asking([], "missing_scope")),
                             step("compose_answer", asking([], "missing_scope"))])
    [claim] = message["claims"]
    assert (claim["kind"], claim["verification"]["passed"], code_steps(message)) == ("question", True, []), texts(
        message)


TWO_ARRAYS = "Which volumes of SIM - eseries and SIM - compellent had the highest write latency last week?"


def test_one_array_named_on_each_platform_is_put_right_over_both(world):
    # each platform of the read keeps to the array named there: code lists under both and joins them
    chat, _lab = world(eseries_twice)
    searched = [step("search_objects", {"query": name}) for name in ("SIM - eseries", "SIM - compellent")]
    message, model = chat(TWO_ARRAYS, searched + AEFCD899[4:6] + [
        step("compose_answer", ranking_of("read_metrics")), step("read_table", table_over_told),
        step("compose_answer", ranking_of("read_table"))])
    assert re.search(r"while the person named SIM - compellent and SIM - eseries: a read of the Volumes of SIM - "
                     r"compellent and SIM - eseries keeps to the ones under them\. Read again over s_\d+ \(the Volumes "
                     r"listed under them\), as one read_table", told(model)), told(model)
    assert code_listed(message) == [("list_objects", True), ("list_objects", True), ("combine_selections", True)]
    names = ranked_names(message)
    held = {f"es-volume-{at:02d}" for at in range(1, 17)} | {f"sc-volume-{at:02d}" for at in range(1, 29)}
    assert (set(names) <= held, partial(message), "of 44" in texts(message)) == (True, [], True), texts(message)


def failing_listing(lab: Lab, *, relations: bool) -> None:
    """XorMon fails a listing under an object (and, with `relations`, its children too)."""
    answer = lab.answer

    def failing(method: str, path: str, payload: Any) -> Any:
        if ((path == ITEMS and isinstance(payload, dict) and isinstance(payload.get("subject"), dict)
             and payload["subject"].get("container")) or (relations and path.startswith(RELATIONS))):
            raise NgError(500, path, "status", "internal error")
        return answer(method, path, payload)

    lab.answer = failing


def test_a_listing_xormon_refuses_code_is_said_and_never_stands_for_the_answer(world):
    look = AEFCD899[4:6]
    # under the array NG fails both listings: the put-right says so and prescribes no such call again
    chat, lab = world(eseries_twice)
    failing_listing(lab, relations=True)
    message, model = chat(WHICH, [AEFCD899[1]] + look + [step("compose_answer", ranking_of("read_metrics")),
                                                         gave_up("other")])
    said = told(model)
    assert code_listed(message) == [("list_objects", True), ("list_objects", False), ("relations", False)]
    assert ("XorMon refused to list the Volumes of SIM - eseries (The public API answered 500 on architecture/items"
            in said and "container_ref o_1" not in said and "Read again over the Volumes of Dell Compellent (s_"
            in said), said
    # NG fails the listing under it, its children list: code's own refusal does not stop the code read
    chat, lab = world(eseries_twice)
    failing_listing(lab, relations=False)
    message, model = chat(WHICH, [AEFCD899[1]] + look + [step("compose_answer", ranking_of("read_metrics")),
                                                         gave_up("other")])
    assert code_listed(message) == [("list_objects", True), ("list_objects", False), ("relations", True),
                                    ("combine_selections", True)]
    assert (len(ranked_names(message)), bool(code_steps(message))) == (10, True), texts(message)


IN_TOTAL = [step("search_objects", {"query": "SIM - eseries"}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume",
                                                         "container_ref": found(seen, "SIM - eseries")}})]


def counts_of_both(seen: list[dict[str, Any]]) -> dict[str, Any]:
    return {"claims": [{"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref", at)]}
                       for at in (1, 0)]}


@pytest.mark.parametrize("sentence, scope, total", [
    ("How many E-series volumes are there in total, and how many of them are on SIM - eseries?", ES, 32),
    ("How many volumes are there in total, and how many of them are on SIM - eseries?", BOTH, 88),
])
def test_a_total_asked_beside_the_named_array_s_part_stands(world, sentence, scope, total):
    chat, _lab = world(eseries_twice)
    message, model = chat(sentence, IN_TOTAL + [step("list_objects", {"scope": scope}),
                                                step("compose_answer", counts_of_both)])
    assert ([(one["kind"], one["count"], one["verification"]["passed"]) for one in message["claims"]],
            len(model.requests)) == ([("count", total, True), ("count", 16, True)], 4), checks(message)
    # negative: a ranking of every volume kept beside the right one, when the sentence asks no total apart, still fails
    chat, _lab = world(eseries_twice)
    both = lambda seen: {"claims": [{"kind": "ranking", "result_refs": [made(seen, tool, "result_ref")], "top_n": 10}
                                    for tool in ("read_metrics", "read_table")]}  # noqa: E731
    message, model = chat(WHICH, [AEFCD899[1], LISTED_THEN_RANKED[2], *AS_TOLD[:2], *AEFCD899[4:6],
                                  step("read_table", table_over_union), step("compose_answer", both),
                                  step("compose_answer", ranking_of("read_table"))])
    assert "a ranking draft failed R-TOPIC" in told(model), told(model)
