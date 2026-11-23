"""A kind read over every platform at once: each platform XorMon gives no capacity value for is named apart."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose.asked import SAID
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity
from tests.xbot_v3_forecast.forecastworld import BASE, absence_then_count, answer, row

CLASSES = [{"class": "container", "label": "Containers", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"container": [{"hw_type": "kubernetes", "label": "Kubernetes"},
                           {"hw_type": "openshift", "label": "OpenShift"}],
             "storage": [{"hw_type": "isilon", "label": "Isilon"}]}
CLASS_OF = {one["hw_type"]: class_ for class_, rows in PLATFORMS.items() for one in rows}
BLIND = {"values": {}, "reason": "no_total"}
KUBERNETES = [row(f"k-{n}", f"knode{n}", "k8s01", None, None, **BLIND) for n in (1, 2, 3)]
OPENSHIFT = [row(f"o-{n}", f"onode{n}", "ocp01", None, None, **BLIND) for n in (1, 2)]
#: As NG answered for 'which nodes will run out of ephemeral storage first?': values only on the storage nodes.
ISILON_EMPTY = [row(f"i-{n}", f"inode{n}", "isilon01", None, None, reason="analyzer_empty") for n in (1, 2)]
ISILON_DUE = [row("i-1", "inode1", "isilon01", 40, 60), row("i-2", "inode2", "isilon01", 300, "365+")]
NODES = {"subject": {"scope": {"kind": "node"}}}


def record_nodes(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for one in rows:
            ng.add("GET", f"architecture/class/{class_}/hw_type/{one['hw_type']}/subsystems",
                   response=[{"subsystem": "node", "label": "Node"}])


@pytest.fixture
def ng_definitions(fake_ng, clock, tctx, metadata_cache):
    """This installation's nodes in place of the forecast tests' pools."""
    record_nodes(fake_ng)
    identity.ng_metadata(tctx, fake_ng).all_kinds()
    yield metadata_cache


@pytest.fixture
def nodes(fake_ng):
    record_nodes(fake_ng)
    return fake_ng


def platform_of(item_id: str) -> str:
    return {"k": "kubernetes", "o": "openshift", "i": "isilon"}[item_id[0]]


def capacity(ng, *rows, subject=None) -> None:
    subject = subject or {"subsystem": "node"}
    ng.add("POST", "exporter/capacity", body={**BASE, "subject": subject, "subsystem": "node"}, response=answer(*rows))


def listing(ng, *rows, subject=None, error=None) -> None:
    """XorMon's listing of the same scope, the only answer that says each node's platform."""
    body = {"subject": subject or {"subsystem": "node"}, "page": 1, "limit": identity.ITEMS_PAGE}
    if error is not None:
        ng.add("POST", "architecture/items", body=body, error=error)
        return
    items = [{"item_id": one["item_id"], "label": one["label"], "hw_type": platform_of(one["item_id"]),
              "subsystem": "node", "class": CLASS_OF[platform_of(one["item_id"])]} for one in rows]
    ng.add("POST", "architecture/items", body=body, response={"count": len(items), "items": items})


def ranking(compose, outcome, **draft):
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref], **draft})
    assert claim["verification"]["passed"], claim["text"]
    return claim


def test_platforms_without_values_beside_one_with_them_are_named_never_given_the_no_total_reason(run, nodes,
                                                                                                    compose):
    rows = KUBERNETES + OPENSHIFT + ISILON_EMPTY
    capacity(nodes, *rows)
    listing(nodes, *rows)
    outcome = run(NODES)
    assert outcome.answer.summary["kinds_without_forecast"] == [
        {"platform": "kubernetes", "kind": "node", "objects": 3, "said": "Kubernetes Nodes"},
        {"platform": "openshift", "kind": "node", "objects": 2, "said": "OpenShift Nodes"}]
    assert {one["platform"] for one in outcome.answer.rows} == {"kubernetes", "openshift", "isilon"}
    text = ranking(compose, outcome)["text"]
    assert "does not know its total capacity" not in text, text
    assert ("XorMon gives no capacity forecast for Kubernetes Nodes and OpenShift Nodes: none of the 5 it read has a "
            "capacity value.") in text
    # the storage nodes keep NG's own reason, counted, never the reason of the platforms without values
    assert "None of the 7 Nodes read has a forecast to 100 % from XorMon" in text
    assert ": 2 because the capacity analyzer is running but has computed no forecast for it yet." in text


def test_a_class_and_kind_scope_names_only_the_platform_with_no_value_at_all(run, nodes, compose):
    subject = {"subsystem": "node", "class": "container"}
    rows = KUBERNETES + OPENSHIFT + [row("k-9", "knode9", "k8s01", 40, 60)]
    capacity(nodes, *rows, subject=subject)
    listing(nodes, *rows, subject=subject)
    outcome = run({"subject": {"scope": {"class": "container", "kind": "node"}}})
    # one Kubernetes node has values, so only OpenShift is a kind NG gives no forecast for
    assert outcome.answer.summary["kinds_without_forecast"] == [
        {"platform": "openshift", "kind": "node", "objects": 2, "said": "OpenShift Nodes"}]
    claim = ranking(compose, outcome)
    assert [one["label"].split(" ")[0] for one in claim["top"]] == ["knode9"]
    text = claim["text"]
    assert "XorMon gives no capacity forecast for OpenShift Nodes: none of the 2 it read has a capacity value." in text
    assert "3 Nodes have no forecast and are not ranked" in text and "Kubernetes Nodes" not in text


def test_the_nodes_turn_ranks_the_nodes_ng_forecasts_and_names_the_platforms_it_does_not(turn, world, fake_ng):
    # the call gpt-4.1 made for 'which nodes will run out of ephemeral storage first?', then a ranking of it
    rows = KUBERNETES + OPENSHIFT + ISILON_DUE
    capacity(fake_ng, *rows)
    listing(fake_ng, *rows)
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}],
              "asked": [{"form": "priority", "about": [], "quantity": "ephemeral storage"}], "language": "en"}
    message, _ = turn("which nodes will run out of ephemeral storage first?", [
        tool_calls(("capacity_forecast", NODES)), tool_calls(("compose_answer", drafts)),
        tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = [one for one in message["claims"] if one["kind"] == "ranking"]
    assert claim["verification"]["passed"], claim["text"]
    assert [one["value"]["text"] for one in claim["top"]] == ["60 days", "more than 365 days"]
    assert [one["label"].split(" ")[0] for one in claim["top"]] == ["inode1", "inode2"]
    assert all(one["object_ref"] for one in claim["top"])
    text = claim["text"]
    assert "XorMon gives no capacity forecast for Kubernetes Nodes and OpenShift Nodes" in text, text
    assert "does not know its total capacity" not in text and "no forecast and" not in text
    assert SAID["priority"] not in json.dumps(message)


def test_the_calls_of_the_nodes_turn_say_each_platform_without_values_once(turn, world, fake_ng):
    # the exact calls gpt-4.1 made for 'which nodes will run out of ephemeral storage first?': an absence, then a count
    rows = KUBERNETES + OPENSHIFT + ISILON_EMPTY
    capacity(fake_ng, *rows)
    listing(fake_ng, *rows)
    asked = [{"form": "priority", "about": [], "quantity": "ephemeral storage"}]
    message, _ = turn("which nodes will run out of ephemeral storage first?", [
        tool_calls(("capacity_forecast", NODES)),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"}))])
    assert not schemas.errors(message, "message")
    claims = message["claims"]
    assert len(claims) == 7 and all(one["verification"]["passed"] for one in claims), claims
    text = " ".join(one["text"] for one in claims)
    assert "does not know its total capacity" not in text and "could not" not in text, text
    for kind in ("Kubernetes Nodes: none of the 3", "OpenShift Nodes: none of the 2"):
        assert text.count(f"XorMon gives no capacity forecast for {kind} it read has a capacity value.") == 1, text
    assert text.count("the capacity analyzer is running but has computed no forecast for it yet") == 2


def test_an_absence_over_a_kind_no_platform_gives_values_for_names_each_platform(run, nodes, compose):
    rows = KUBERNETES + OPENSHIFT
    capacity(nodes, *rows)
    listing(nodes, *rows)
    outcome = run(NODES)
    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim["text"]
    assert "XorMon gives no capacity forecast for Kubernetes Nodes and OpenShift Nodes" in claim["text"], claim["text"]
    [note] = [one for one in outcome.answer.notes if "capacity door returned no capacity value" in one]
    assert "the 3 Kubernetes Nodes and 2 OpenShift Nodes it read" in note and "those kinds" in note


def test_counterexample_a_kind_with_values_on_every_platform_lists_nothing_more(run, nodes):
    rows = [row("k-1", "knode1", "k8s01", 10, 20), row("i-1", "inode1", "isilon01", None, None,
                                                       reason="analyzer_empty")]
    capacity(nodes, *rows)
    outcome = run(NODES)
    assert "kinds_without_forecast" not in outcome.answer.summary
    assert not [one for one in nodes.requests if one[1] == "architecture/items"]


def test_counterexample_a_listing_ng_refuses_names_no_platform_and_keeps_ngs_reasons(run, nodes, compose):
    rows = KUBERNETES + ISILON_EMPTY
    capacity(nodes, *rows)
    listing(nodes, *rows, error={"status": 500})
    outcome = run(NODES)
    assert outcome.ok and "kinds_without_forecast" not in outcome.answer.summary
    text = ranking(compose, outcome)["text"]
    assert "XorMon gives no capacity forecast for" not in text
    assert "3 because XorMon does not know its total capacity" in text


def test_the_nodes_turn_over_more_nodes_than_hold_refs_is_never_said_for_only_some(turn, world, fake_ng):
    # the calls of the nodes turn above, over 62 nodes: refs are made for 20, so an absence split per node says part
    rows = ([row(f"k-{n}", f"knode{n}", "k8s01", None, None, **BLIND) for n in range(30)]
            + [row(f"o-{n}", f"onode{n}", "ocp01", None, None, **BLIND) for n in range(20)]
            + [row(f"i-{n}", f"inode{n}", "isilon01", None, None, reason="analyzer_empty") for n in range(12)])
    capacity(fake_ng, *rows)
    listing(fake_ng, *rows)
    claims = absence_then_count(turn, "which nodes will run out of ephemeral storage first?", NODES)
    text = " ".join(one["text"] for one in claims)
    whole = "OpenShift Nodes" in text and ("12" in text or "inode" in text)
    assert whole or all(one["kind"] == "unavailable" for one in claims), text
