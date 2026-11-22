"""Contract 1, the loop's part (D4): after a refused call, the next call may put its words right but may not leave out
a platform, class or container the person named and the refused call carried (or its put-right call added). Such a
call is stopped once with the words given back; the same call again runs, and a call the model made up words for,
or one that reads another way (relations from the object), is never stopped. Every name and id is a placeholder."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import RETRY_WITH, SCOPE_PUT_RIGHT, Refusal
from pyxbotagent.testing import StaticCatalog, chat_context, tool_ctx, turn_world
from pyxbotagent.tools import identity

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "container", "label": "Container", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "nutanix", "label": "Nutanix"}],
             "storage": [{"hw_type": "eseries", "label": "E-Series"}, {"hw_type": "netapp", "label": "NetApp"}],
             "container": [{"hw_type": "kubernetes", "label": "Kubernetes"},
                           {"hw_type": "openshift", "label": "OpenShift"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "cluster", "label": "Cluster"}],
         "nutanix": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "cluster", "label": "Cluster"}],
         "eseries": [{"subsystem": "system", "label": "System"}, {"subsystem": "volume", "label": "Volume"}],
         "netapp": [{"subsystem": "system", "label": "System"}, {"subsystem": "volume", "label": "Volume"}],
         "kubernetes": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}],
         "openshift": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
#: What the person names in the storage cases: one array whose name holds a platform key.
ARRAYS = {"SIM - eseries": [{"item_id": "st-1", "name": "SIM - eseries", "platform": "eseries", "kind": "system",
                              "parent": "site-a"}],
          "Box - netapp": [{"item_id": "st-2", "name": "Box - netapp", "platform": "netapp", "kind": "system",
                            "parent": "site-b"}]}


@pytest.fixture
def agent_catalog() -> StaticCatalog:
    # as the catalog view reads it at run time: NG's platform keys and labels
    words = {row["label"]: [row["hw_type"]] for rows in PLATFORMS.values() for row in rows}
    return StaticCatalog(platform_words={**words, **{key: [key] for key in CLASS_OF}})


@pytest.fixture
def ng_definitions(fake_ng, clock, agent_catalog):
    """NG's definitions of the estate, already in the metadata cache (as a turn's first read leaves them)."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    identity.ng_metadata(tool_ctx(call=chat_context(), catalog=agent_catalog, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


def _listing(world, refuse: dict[str, Refusal]) -> list[dict[str, Any]]:
    """A stand-in list_objects that refuses the scopes of `refuse` (by kind, container or platform) and lists the
    rest."""
    ran: list[dict[str, Any]] = []

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        ran.append(args)
        scope = args["scope"]
        for key in (scope.get("container_ref"), scope.get("kind"), scope.get("platform")):
            if key in refuse:
                raise refuse[key]
        return ToolAnswer(tool="list_objects", refs_out=RefsOut(), summary={"listed": 2},
                          extras={"count": 2, "count_only": False})

    return ran


def _unavailable():
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": "unsupported"}]}))


def _told(model, call: int) -> dict[str, Any]:
    """What the model read right before its call number `call` (from 1)."""
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _put_right_to(platform: str, kind: str) -> Refusal:
    return Refusal("unknown_scope_value", "NG does not know this kind.",
                   detail={SCOPE_PUT_RIGHT: {"platform": platform, "kind": kind}})


@pytest.mark.parametrize("sentence, wrong, platform", [
    ("show me all kubernetes clusters", "k8s_cluster", "kubernetes"),
    ("list the openshift nodes", "openshift_node", "openshift"),
])
def test_a_call_that_drops_the_platform_the_refusal_put_right_is_stopped_once_with_it_given_back(
        turn, world, sentence, wrong, platform):
    kind = wrong.split("_", 1)[1]
    ran = _listing(world, {wrong: _put_right_to(platform, kind)})
    message, model = turn(sentence, [
        tool_calls(("list_objects", {"scope": {"kind": wrong}})),
        tool_calls(("list_objects", {"scope": {"kind": kind}})),   # every platform: wider than asked
        tool_calls(("list_objects", {"scope": {"kind": kind, "platform": platform}})),
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": wrong}, {"kind": kind, "platform": platform}]
    told = _told(model, 3)["error"]
    assert told["code"] == "malformed_request" and told["detail"]["why"] == "scope_dropped"
    assert told["detail"][RETRY_WITH] == {"scope": {"kind": kind, "platform": platform}}
    # said in NG's own words, never as a key or a note to the model
    label = next(row["label"] for rows in PLATFORMS.values() for row in rows if row["hw_type"] == platform)
    assert label in told["message"] and "retry" not in told["message"]


def test_the_same_call_again_runs_the_check_stops_it_only_once(turn, world):
    ran = _listing(world, {"k8s_cluster": _put_right_to("kubernetes", "cluster")})
    turn("show me all kubernetes clusters", [
        tool_calls(("list_objects", {"scope": {"kind": "k8s_cluster"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cluster"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cluster"}})),
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "k8s_cluster"}, {"kind": "cluster"}]


@pytest.mark.parametrize("sentence", ["show me all clusters", "how many clusters are there"])
def test_counterexample_a_platform_the_person_did_not_say_may_be_left_out(turn, world, sentence):
    ran = _listing(world, {"k8s_cluster": Refusal("unknown_scope_value", "NG does not know this kind.")})
    turn(sentence, [
        tool_calls(("list_objects", {"scope": {"kind": "k8s_cluster", "platform": "kubernetes"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cluster"}})),
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "k8s_cluster", "platform": "kubernetes"}, {"kind": "cluster"}]


@pytest.mark.parametrize("name", ["SIM - eseries", "Box - netapp"])
def test_a_container_the_person_named_is_kept_and_a_read_of_its_links_is_offered(turn, world, monkeypatch, name):
    monkeypatch.setitem(turn_world.OBJECTS, name, ARRAYS[name])
    ran = _listing(world, {"o_1": Refusal("unsupported", "NG lists nothing under this object.")})
    message, model = turn(f"which volumes use the storage of {name}", [
        tool_calls(("search_objects", {"query": name})),
        tool_calls(("list_objects", {"scope": {"kind": "volume", "container_ref": "o_1"}})),
        tool_calls(("list_objects", {"scope": {"kind": "volume"}})),   # every volume: wider than asked
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "volume", "container_ref": "o_1"}]
    told = _told(model, 4)["error"]
    assert told["detail"]["why"] == "scope_dropped" and told["detail"]["kept"] == {"container_ref": "o_1"}
    # the call put right would be the refused one again: the model is sent to the object's links instead
    assert RETRY_WITH not in told["detail"] and "relations or topology" in told["detail"]["next_step"]
    assert name in told["message"]


def test_a_call_that_reads_no_scope_is_never_stopped(turn, world, monkeypatch):
    monkeypatch.setitem(turn_world.OBJECTS, "SIM - eseries", ARRAYS["SIM - eseries"])
    ran = _listing(world, {"o_1": Refusal("unsupported", "NG lists nothing under this object.")})
    message, model = turn("which volumes use the storage of SIM - eseries", [
        tool_calls(("search_objects", {"query": "SIM - eseries"})),
        tool_calls(("list_objects", {"scope": {"kind": "volume", "container_ref": "o_1"}})),
        tool_calls(("search_objects", {"query": "SIM - eseries"})),   # another way, with no scope
        _unavailable(),
    ])
    steps = [step for step in message["trace"] if step.get("tool") == "search_objects"]
    assert len(steps) == 2 and all(step["ok"] for step in steps)
    assert "scope_dropped" not in json.dumps(model.requests)


def test_a_call_for_another_platform_the_person_named_is_never_stopped(turn, world):
    ran = _listing(world, {"vmware": Refusal("unsupported", "NG lists nothing of this kind here.")})
    message, model = turn("list the VMware VMs and the Nutanix VMs", [
        tool_calls(("list_objects", {"scope": {"kind": "vm", "platform": "vmware"}})),
        tool_calls(("list_objects", {"scope": {"kind": "vm", "platform": "nutanix"}})),
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "vm", "platform": "vmware"},
                                             {"kind": "vm", "platform": "nutanix"}]
    assert "scope_dropped" not in json.dumps(model.requests)


def test_counterexample_a_call_that_keeps_none_of_the_platforms_named_is_still_stopped(turn, world):
    ran = _listing(world, {"vmware": Refusal("unsupported", "NG lists nothing of this kind here.")})
    message, model = turn("list the VMware VMs and the Nutanix VMs", [
        tool_calls(("list_objects", {"scope": {"kind": "vm", "platform": "vmware"}})),
        tool_calls(("list_objects", {"scope": {"kind": "vm"}})),   # every platform: wider than asked
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "vm", "platform": "vmware"}]
    assert _told(model, 3)["error"]["detail"]["why"] == "scope_dropped"


def test_a_platform_whose_kinds_are_not_held_yet_is_given_back_without_a_call_to_retry(
        turn, world, fake_ng, clock, agent_catalog):
    # NG's classes and platforms are held, the platform's kinds not: whether it records the kind is not known
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    identity.ng_metadata(tool_ctx(call=chat_context(), catalog=agent_catalog, clock=clock), fake_ng)
    ran = _listing(world, {"k8s_cluster": _put_right_to("kubernetes", "cluster")})
    message, model = turn("show me all kubernetes clusters", [
        tool_calls(("list_objects", {"scope": {"kind": "k8s_cluster"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cluster"}})),
        _unavailable(),
    ])
    assert [one["scope"] for one in ran] == [{"kind": "k8s_cluster"}]
    told = _told(model, 3)["error"]
    assert told["detail"]["why"] == "scope_dropped" and RETRY_WITH not in told["detail"]
    assert "Kubernetes" in told["detail"]["next_step"]


def test_a_stop_that_carries_the_call_put_right_offers_no_second_road(turn, world):
    # with retry_with the model is told one road; "send the same call again" is said only where none is carried
    _listing(world, {"k8s_cluster": _put_right_to("kubernetes", "cluster")})
    _message, model = turn("show me all kubernetes clusters", [
        tool_calls(("list_objects", {"scope": {"kind": "k8s_cluster"}})),
        tool_calls(("list_objects", {"scope": {"kind": "cluster"}})),
        _unavailable(),
    ])
    told = _told(model, 3)["error"]
    assert told["detail"]["why"] == "scope_dropped" and RETRY_WITH in told["detail"]
    assert "send this call again" not in json.dumps(told)
