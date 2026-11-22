"""The catalog's family feeds both the reading of a name and the sibling line beside an answer."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity

from . import conftest
from .test_xbot_001_replays import badges, compose_over_last, follow, listed, send_again, told, tool_steps

BROCADE = "list SAN Brocade ports"
ONE_SIBLING = {"platform": "sanbrcd", "kind": "sanport"}
BOTH = {"kind": "sanport", "platforms": ["sanbrcd", "sanbrcdrestapi"]}
REST_LEFT = "SAN Ports on SAN Brocade REST API (another platform of the same family) are not in this answer."


def ports(estate) -> None:
    for platform in ("sanbrcd", "sanbrcdrestapi", "sancisco"):
        estate.items(platform, "sanport")


def test_the_name_and_the_sibling_line_read_the_same_family(meta, at):
    tctx = at(BROCADE)
    [one] = identity.read_as_vocabulary(tctx, meta, "SAN Brocade")
    assert one.platforms == ("sanbrcd", "sanbrcdrestapi")
    assert [also.platform for also in identity.also_platforms(tctx, meta, ["sanbrcd"], "sanport")] == [
        "sanbrcdrestapi"]
    [rest] = identity.read_as_vocabulary(tctx, meta, "SAN Brocade REST API")
    assert rest.platforms == ("sanbrcdrestapi",)
    [cisco] = identity.read_as_vocabulary(tctx, meta, "SAN Cisco")
    assert cisco.platforms == ("sancisco",)


def test_counterexample_without_a_catalog_family_a_name_is_its_platform_alone(meta, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence="list all OS Agent Servers", catalog=StaticCatalog(), clock=clock)
    [one] = identity.read_as_vocabulary(tctx, meta, "OS Agent")
    # NG's label of OS Agent (IBM i) begins with the name, but the catalog puts no family around them
    assert one.platforms == ("linux",)
    assert identity.also_platforms(tctx, meta, ["linux"], "server") == []


def test_a_read_of_one_sibling_is_told_once_to_read_the_family(real_turn, estate):
    ports(estate)
    message, model = real_turn(BROCADE, [
        tool_calls(("list_objects", {"scope": ONE_SIBLING})),
        follow("list_objects"),
        compose_over_last(),
    ])
    refused = told(model.requests[1])["error"]
    assert refused["message"] == ("This read would leave out SAN Brocade REST API, which the name the question used "
                                  "stands for as well.")
    assert refused["detail"]["why"] == "family_left_out"
    assert refused["detail"]["retry_with"] == {"scope": BOTH}
    assert sorted(set(listed(message))) == [("sanbrcd", "sanport"), ("sanbrcdrestapi", "sanport")]
    assert not any("not in this answer" in text for text in badges(message))


@pytest.mark.parametrize("warm", [False, True], ids=["cold_metadata", "warm_metadata"])
def test_a_sibling_left_out_after_the_warning_is_asked_once_more_and_said_in_one_line(real_turn, estate, request,
                                                                                      warm):
    ports(estate)
    if warm:
        request.getfixturevalue("meta")
    message, model = real_turn(BROCADE, [
        tool_calls(("list_objects", {"scope": ONE_SIBLING})),
        tool_calls(("list_objects", {"scope": ONE_SIBLING})),
        compose_over_last(),
        send_again(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == ["malformed_request", None]
    [gap] = told(model.requests[3])["error"]["detail"]["errors"]
    assert "they leave out the SAN Port objects of SAN Brocade REST API." in gap
    assert "scope platform sanbrcdrestapi, kind sanport" in gap
    assert [text for text in badges(message) if "not in this answer" in text] == [REST_LEFT]


def test_counterexample_a_sibling_ng_counts_no_objects_of_is_never_asked_for(real_turn, estate, monkeypatch):
    monkeypatch.setitem(conftest.HELD, ("sanbrcdrestapi", "sanport"), 0)
    ports(estate)
    message, model = real_turn(BROCADE, [
        tool_calls(("list_objects", {"scope": ONE_SIBLING})),
        compose_over_last(),
        send_again(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    assert len(model.requests) == 2
    assert not any("not in this answer" in text for text in badges(message))


def test_counterexample_a_platform_outside_the_family_is_never_asked_for(real_turn, estate):
    ports(estate)
    message, model = real_turn("list SAN Cisco ports", [
        tool_calls(("list_objects", {"scope": {"platform": "sancisco", "kind": "sanport"}})),
        compose_over_last(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert sorted(set(listed(message))) == [("sancisco", "sanport")]
    assert not any("not in this answer" in text for text in badges(message))


TANZU_LEFT = "Clusters on VMware Tanzu (another platform of the same family) are not in this answer."


def test_counterexample_a_catalog_sibling_of_another_ng_class_gets_only_the_sibling_line(real_turn, estate):
    estate.items("vmware", "cluster").items("tanzu", "cluster")
    message, model = real_turn("list VMware clusters", [
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "cluster"}})),
        compose_over_last(),
        send_again(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    # no put-right round: a Kubernetes cluster of Tanzu is never asked for beside vSphere clusters
    assert len(model.requests) == 2
    assert sorted(set(listed(message))) == [("vmware", "cluster")]
    assert [text for text in badges(message) if "not in this answer" in text] == [TANZU_LEFT]


@pytest.mark.parametrize("phrase, platforms", [("VMware", ("vmware",)), ("VMware Tanzu", ("tanzu",)),
                                               ("SAN Brocade", ("sanbrcd", "sanbrcdrestapi"))])
def test_a_name_reads_only_the_siblings_ng_files_under_its_own_class(meta, at, phrase, platforms):
    [one] = identity.read_as_vocabulary(at(f"list {phrase} clusters"), meta, phrase)
    assert one.platforms == platforms


def test_counterexample_vmware_vms_ask_nothing_of_tanzu_when_ng_counts_none_there(real_turn, estate):
    estate.items("vmware", "vm").items("tanzu", "vm")
    message, _model = real_turn("list VMware VMs", [
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})),
        compose_over_last(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert sorted(set(listed(message))) == [("vmware", "vm")]
    assert not any("not in this answer" in text for text in badges(message))
