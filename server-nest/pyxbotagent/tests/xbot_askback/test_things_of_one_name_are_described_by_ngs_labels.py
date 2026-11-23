"""Two custom groups are named 'test', one for TS3500 tape devices and one for Veeam B&R jobs. The question which one
is meant describes each option the way an object option is described: its name, then NG's label of its kind and of
its platform, never only the one key that happens to differ. The labels the refusal's card gives come before the
turn's. Tags keep their category; things nothing tells apart keep the tail of their id. Every name and id is made
up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.compose.display import names_from
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity

GROUPS = [{"custom_group_id": "g-5bc0", "label": "test", "class": "tape", "hw_type": "ts3500", "subsystem": "device"},
          {"custom_group_id": "g-8c48", "label": "test", "class": "backup", "hw_type": "veeam", "subsystem": "job"}]
DESCRIBED = ["test · Device · TS3500 Tape Library", "test · Job · Veeam B&R"]


def _seen(*cards: tuple[str, str, tuple[tuple[str, str], ...]], what: str = "custom group") -> SeenRefusal:
    return SeenRefusal(tool="custom_groups", code="ambiguous_subject", message="2 custom groups are named 'test'.",
                       candidates=tuple((ident, name, what, fields) for ident, name, fields in cards))


def _asked(env: ComposeEnv, ids: list[str]) -> dict[str, Any]:
    message = build_message(compose_answer([{"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"value": one} for one in ids]}}], env), thread_id=env.ctx.thread_id, turn_seq=1,
        created_at=env.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "question" and claim["verification"]["passed"], claim
    return claim


def _env(store, ctx, clock, fake_ng, names=None) -> ComposeEnv:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog())
    return env if names is None else ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1,
                                                catalog=StaticCatalog(), names=names)


def _labels(claim: dict[str, Any]) -> list[str]:
    return [one["label"] for one in claim["options"]]


def test_the_labels_a_refusals_card_gives_describe_each_option(store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng)
    env.refusals = [_seen(
        ("g-5bc0", "test", (("platform", "ts3500"), ("kind", "device"), ("class", "tape"),
                            ("platform_label", "TS3500 Tape Library"), ("kind_label", "Device"))),
        ("g-8c48", "test", (("platform", "veeam"), ("kind", "job"), ("class", "backup"),
                            ("platform_label", "Veeam B&R"), ("kind_label", "Job"))))]
    claim = _asked(env, ["g-5bc0", "g-8c48"])
    assert _labels(claim) == DESCRIBED
    assert claim["question"] == 'Several custom groups are named "test". Which one do you mean?'


def test_the_labels_the_turn_holds_describe_each_option(store, ctx, clock, fake_ng, labelled):
    meta = identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng)
    names = names_from(meta.view, [("ts3500", "device"), ("veeam", "job")])
    env = _env(store, ctx, clock, fake_ng, names)
    env.refusals = [SeenRefusal.of("custom_groups", "ambiguous_subject", "2 custom groups are named 'test'.",
                                   detail={"candidates": [
                                       {"custom_group_id": one["custom_group_id"], "name": one["label"],
                                        "class": one["class"], "platform": one["hw_type"], "kind": one["subsystem"]}
                                       for one in GROUPS]})]
    assert _labels(_asked(env, ["g-5bc0", "g-8c48"])) == DESCRIBED


def test_one_platforms_groups_of_two_kinds_say_the_platform_too(store, ctx, clock, fake_ng, labelled):
    meta = identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng)
    env = _env(store, ctx, clock, fake_ng, names_from(meta.view, [("vmware", "vm"), ("vmware", "esxi")]))
    env.refusals = [_seen(("g-1", "prod", (("platform", "vmware"), ("kind", "vm"))),
                          ("g-2", "prod", (("platform", "vmware"), ("kind", "esxi"))))]
    assert _labels(_asked(env, ["g-1", "g-2"])) == ["prod · VM · VMware", "prod · ESXi · VMware"]


def test_a_kind_nobody_labels_is_said_by_its_key_only_where_it_tells_them_apart(store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng)
    env.refusals = [_seen(("g-1", "prod", (("platform", "vmware"), ("kind", "vm"))),
                          ("g-2", "prod", (("platform", "vmware"), ("kind", "esxi"))))]
    assert _labels(_asked(env, ["g-1", "g-2"])) == ["prod · vmware · vm", "prod · vmware · esxi"]


def test_counterexample_tags_of_one_name_keep_their_category(store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng)
    env.refusals = [_seen(("t-1", "gold", (("category", "tier"),)), ("t-2", "gold", (("category", "sla"),)),
                          what="tag")]
    claim = _asked(env, ["t-1", "t-2"])
    assert _labels(claim) == ["gold · tier", "gold · sla"]
    assert claim["question"] == 'Several tags are named "gold". Which one do you mean?'


def test_groups_nothing_tells_apart_are_described_and_keep_the_tail_of_their_id(store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng)
    same = (("platform", "vmware"), ("kind", "vm"))
    env.refusals = [_seen(("g-aaaa-111111", "prod", same), ("g-aaaa-222222", "prod", same))]
    assert _labels(_asked(env, ["g-aaaa-111111", "g-aaaa-222222"])) == ["prod · vmware · id …111111",
                                                                       "prod · vmware · id …222222"]


@pytest.mark.parametrize("drafted", [
    # the refusal drafted as the answer, and the question drafted right
    {"kind": "unavailable", "unavailable_reason": "ambiguous_subject", "result_refs": [],
     "subject": {"object_refs": [], "selection_ref": None}},
    {"kind": "question", "result_refs": [], "question": {
        "text": "Which group?", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"value": "g-5bc0"}, {"value": "g-8c48"}]}},
])
def test_counterexample_the_turn_of_group_1_still_asks_with_each_groups_platform_label(ask, fake_ng, drafted):
    fake_ng.add("GET", "custom_groups", response=GROUPS)
    message, _model = ask("What's in the custom group test?", [
        tool_calls(("custom_groups", {"op": "members", "group": "test"})),
        tool_calls(("compose_answer", {"claims": [drafted], "language": "en"}))])
    [claim] = message["claims"]
    assert claim["kind"] == "question" and [one["value"] for one in claim["options"]] == ["g-5bc0", "g-8c48"]
    labels = _labels(claim)
    assert labels[0].startswith("test · ") and "TS3500 Tape Library" in labels[0]
    assert labels[1].startswith("test · ") and "Veeam B&R" in labels[1]
