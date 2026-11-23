"""Offline regressions for the second independent review; no production model is called."""

import socket

import pytest

from pyxbotagent.adapters import VerificationCache, choose_model, make_adapter
from pyxbotagent.agent.prompt import offered_tools, tool_schemas
from pyxbotagent.agent.runner import chat_request_tokens, default_registry
from pyxbotagent.core.config import load_config
from pyxbotagent.service import MODEL_CHECK_CONTRACT, check_saved_model
from tests.adapters.test_request_fits_the_context import (
    ANSWERED, LOOKED_UP, Service, fresh_counts as fresh_counts, ollama, served,
)


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def blocked(*args, **kwargs):
        raise AssertionError("The review regression must use MockTransport, never the network.")

    monkeypatch.setattr(socket.socket, "connect", blocked)
    monkeypatch.setattr(socket.socket, "connect_ex", blocked)


@pytest.fixture
def profile_budget():
    model = ollama()
    choice = choose_model(model)
    registry = default_registry()
    needs = {profile: chat_request_tokens(
        choice, tool_schemas(registry, offered_tools(registry), profile=profile), profile=profile)
        for profile in ("full", "compact-v1")}
    output = choice.limit("max_output_tokens")
    context = (int(needs["full"]) + int(needs["compact-v1"])) // 2 + output
    assert int(needs["compact-v1"]) + output < context < int(needs["full"]) + output
    return model, choice, needs, output, context


def test_review_second_pass_admin_check_uses_the_compact_budget(profile_budget):
    model, _choice, _needs, _output, context = profile_budget
    config = load_config({"PYXBOT_AGENT_PROMPT_PROFILE": "compact-v1"})
    admin = Service(LOOKED_UP, ANSWERED, running=served(context))
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=VerificationCache(), transport=admin.transport, budget_s=30,
                                prompt_profile=config.prompt_profile)
    assert verdict["admitted"], "The configured compact profile must reach the admin model check."


def test_review_second_pass_admin_cache_cannot_refuse_a_fitting_compact_chat(profile_budget):
    model, choice, needs, output, context = profile_budget

    cache = VerificationCache()
    admin = Service(LOOKED_UP, ANSWERED, running=served(context))
    verdict = check_saved_model({"schema_version": MODEL_CHECK_CONTRACT, "model": model.model_dump()},
                                cache=cache, transport=admin.transport, budget_s=30, prompt_profile="full")
    assert not verdict["admitted"] and verdict["code"] == "budget_exceeded"
    retried = Service(LOOKED_UP, ANSWERED, running=served(context))
    cached = make_adapter(choice, cache=cache, transport=retried.transport)
    cached.connection_check.prepare(30, chat_request_tokens=needs["compact-v1"])

    # Same model and context, with no admin verdict: the compact request really does fit.
    fresh = Service(LOOKED_UP, ANSWERED, running=served(context))
    clean = make_adapter(choice, cache=VerificationCache(), transport=fresh.transport)
    clean.connection_check.prepare(30, chat_request_tokens=needs["compact-v1"])
    assert clean.connection_check.verification is not None
    assert clean.connection_check.verification.admitted
    assert cached.connection_check.refused is None, (
        f"Admin admitted={verdict['admitted']}; full={int(needs['full'])}, "
        f"compact={int(needs['compact-v1'])}, output={output}, context={context}; "
        "a cached full-profile rejection blocked the compact chat that passes with a fresh cache.")
    assert cached.connection_check.verification is not None
    assert cached.connection_check.verification.admitted


@pytest.mark.parametrize("code,requested_profile", [("budget_exceeded", "full"), ("unauthorized", "compact-v1")])
def test_review_admin_cache_keeps_same_budget_and_nonbudget_refusals(profile_budget, code, requested_profile):
    from pyxbotagent.adapters.verify import Verification, key_of

    _model, choice, needs, _output, context = profile_budget
    held = Verification(verified={"admitted": False, "checks": []}, code=code,
                        refusal="Synthetic refusal", checked_input_tokens=needs["full"])
    cache = VerificationCache()
    cache.put(key_of(choice), held)
    unused = Service(running=served(context))
    adapter = make_adapter(choice, cache=cache, transport=unused.transport)
    adapter.connection_check.prepare(30, chat_request_tokens=needs[requested_profile])
    assert adapter.connection_check.refused is held
    assert not unused.bodies and not unused.counted


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
def test_review_admin_http_route_uses_runtime_profile_after_authorization(runtime, monkeypatch, profile):
    import asyncio
    from dataclasses import replace

    import httpx

    from pyxbotagent import service

    runtime.config = replace(runtime.config, service_token="review-only-token", prompt_profile=profile)
    monkeypatch.setenv("PYXBOT_AGENT_PROMPT_PROFILE", "full" if profile == "compact-v1" else "compact-v1")
    seen = []

    def check(body, *, prompt_profile):
        seen.append(prompt_profile)
        return {"schema_version": MODEL_CHECK_CONTRACT, "admitted": True, "code": None,
                "message": "Synthetic model check passed.", "checks": []}

    # Exercise routing, authorization and contracts without starting a model-check worker.
    async def inline(function, *args):
        return function(*args)

    monkeypatch.setattr(service, "check_saved_model", check)
    monkeypatch.setattr(service, "run_in_threadpool", inline)
    app = service.create_app(runtime=runtime, runner=service.placeholder_run_turn)
    body = {"schema_version": MODEL_CHECK_CONTRACT, "model": ollama().model_dump()}

    async def exercise():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://review.invalid") as client:
            refused = await client.post("/v1/model/check", json=body)
            assert refused.status_code == 401 and not seen
            response = await client.post("/v1/model/check", json=body,
                                         headers={"Authorization": "Bearer review-only-token"})
            assert response.status_code == 200 and response.json()["admitted"]

    asyncio.run(exercise())
    assert seen == [profile]


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
def test_review_not_windows_world_matches_the_versioned_ng_contract(profile):
    from pyxbotagent.adapters import ScriptedAdapter
    from pyxbotagent.adapters.scripted import tool_calls
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.catalog import NgMetadataCache, load_catalog
    from pyxbotagent.core.clock import ManualClock
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import MemoryStore, ask_request, chat_context, credentials
    from pyxbotagent.testing.turn_world import model_config
    from pyxbotagent.tools import identity
    from tests.xbot_family_read.conftest import compose_over_last, send_again, tool_answers
    from tools.offline_pilot import QUESTIONS, evaluate, world

    ng = world("not_windows")
    clock = ManualClock(ng.now)
    store = MemoryStore(clock=clock)
    ctx = chat_context()
    store.open_thread(ctx)
    runtime = Runtime(config=Config(prompt_profile=profile), clock=clock, store=store, catalog=load_catalog(),
                      ng_factory=lambda ctx, creds: ng)
    adapter = ScriptedAdapter([
        tool_calls(("list_objects", {"scope": {"kind": "server", "platforms": ["linux", "as400", "windows"]}})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
            {"axis": "column", "key": "platform", "op": "neq", "value": "windows"}]})),
        compose_over_last(), send_again,
    ], language="en")
    identity.use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    try:
        message = run_turn(ask_request(QUESTIONS["not_windows"], credentials=credentials(model=model_config())),
                           runtime, adapter_factory=lambda choice: adapter, environ={})
        [narrowed] = tool_answers(adapter, "narrow_selection")
        assert narrowed["summary"]["kept"] == 52 and narrowed["summary"]["dropped"] == 3
        assert evaluate(message, store, ctx, ng.truth) == {"fulfilled": True, "failures": [], "falsehoods": []}
        paths = {path for method, path, _payload in ng.requests if method == "GET"}
        assert {"architecture/metadata/version", "architecture/os_agents"} <= paths
    finally:
        identity.use_metadata_cache(None)


def test_review_c7_unrelated_chart_gap_cannot_authorize_filtering_the_total(store, ctx, clock, fake_ng):
    from pyxbotagent.agent.runner import better
    from pyxbotagent.core.refs import Subject
    from tests.agent.test_k7_answer_covers_the_ask import Answers

    answers = Answers(store, ctx, clock, fake_ng)
    scope = {"platform": "vmware", "kind": "vm"}
    args = {"scope": scope, "count_only": True}

    def counted(number, recipe):
        return answers.result(
            "list_objects", {"count": number, "count_only": True}, args=recipe, shape="value",
            subject=Subject(scope=scope), summary={"count": number, "count_only": True, "entity_kind": "object"})

    all_vms = counted(3, args)
    running = counted(1, {**args, "conditions": [{"key": "power_state", "op": "eq", "value": "running"}]})
    app = answers.obj("app01", "vm-1")
    cpu = answers.metric()
    value = answers.value(app, cpu, 25.0)
    series = answers.series(app, cpu)
    requested = [{"form": "count", "about": []}, {"form": "course", "about": [app.ref]}]
    first, gaps = answers.gaps(
        requested, {"kind": "count", "result_refs": [all_vms.ref]},
        {"kind": "value", "result_refs": [value.ref], "row": {"object_ref": app.ref}})
    second, left = answers.gaps(
        requested, {"kind": "count", "result_refs": [running.ref]},
        {"kind": "value", "result_refs": [series.ref], "row": {"object_ref": app.ref}})
    assert first.verified == second.verified == 2 and first.failed == second.failed == 0
    assert [gap.form for gap in gaps] == ["course"] and not left
    assert first.parts[0].claim["count"] == 3 and second.parts[0].claim["count"] == 1
    assert not better(second, left, first, gaps, env=answers.env(requested)), \
        "Fixing the CPU chart cannot replace the requested total VM count with a running-only count."
