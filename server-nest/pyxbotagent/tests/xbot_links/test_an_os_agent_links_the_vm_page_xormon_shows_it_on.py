"""An OS agent NG's tree shows under its VM or LPAR links the page XorMon shows it on: mapped_to of the caller's list
of OS agents (os-agents.public.service.ts), applied where a page is read for a row or a name, so the page memory keeps
NG's own word and no caller's list reaches another. The list is read once per caller, only when an agent's own page
is shown, within the reading client's time; an agent NG maps to nothing, or whose VM the caller may not see, keeps
NG's page."""

from __future__ import annotations

import time
from types import SimpleNamespace
from typing import Any

from pyxbotagent.compose import links
from pyxbotagent.core.deadline import TimedNg
from pyxbotagent.testing import chat_context, tool_ctx
from pyxbotagent.tools import identity  # noqa: F401 - registers the tools
from pyxbotagent.tools import suggest
from pyxbotagent.tools.registry import REGISTRY

ITEMS = "architecture/items"
DEVICES_BODY = {"subject": {"devices": True, "class": "virtualization"}, "page": 1, "limit": 1000}
SERIES_BODY = {"uuids": ["x"], "metric": ["cpu_util"], "format": "json"}
#: A Linux agent NG maps to an LPAR (.40), one it maps to nothing, and an IBM i agent it maps to an LPAR.
MAPPED, LPAR = "power_02240441-ee9c-fac0-f79c-238a5904a95d", "02240441-ee9c-fac0-f79c-238a5904a95d"
LPAR_PAGE = f"/virtualization/power/vm?item_id={LPAR}"
UNMAPPED = "lx_app_001"
IBM_I = "as400_78581488_8"
IBM_I_PAGE = f"/virtualization/as400/server?item_id={IBM_I}"
#: A Solaris agent of an LDOM: NG's own page of it is the standalone one, its list shows it on the LDOM's.
SOLARIS, LDOM = "sol_AK00252588_ldom_0_osagent", "sol_AK00252588_ldom_0"
SOLARIS_PAGE = f"/virtualization/solaris/standalone?item_id={SOLARIS}"
LDOM_PAGE = f"/virtualization/solaris/ldom?item_id={LDOM}"
WINDOWS = {"item_id": "win_cluster_01", "label": "HV-CLUSTER01", "hw_type": "windows", "subsystem": "cluster",
           "class": "virtualization", "ui_path": "/virtualization/windows/cluster?item_id=win_cluster_01"}
ONE, TWO = ("lab-test", 7), ("lab-test", 8)


def _own(item_id: str) -> str:
    return f"/virtualization/linux/server?item_id={item_id}"


def _agent(item_id: str, label: str, **more: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": "linux", "subsystem": "server", "class": "virtualization",
            "ui_path": _own(item_id), **more}


def _object(item_id: str, label: str, platform: str, kind: str, page: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "class": "virtualization", "hw_type": platform, "subsystem": kind,
            "ui_path": page}


def _list(*, lpar_seen: bool = True) -> dict[str, Any]:
    """NG's list of OS agents as its public door answers it; mapped_to is null where the ACL hides the LPAR."""
    lpar = _object(LPAR, "app-lpar-08", "power", "vm", LPAR_PAGE)
    ibm_i_lpar = _object("06246b7b", "ci-lpar-12", "power", "vm", "/virtualization/power/vm?item_id=06246b7b")
    items = [{**_agent(MAPPED, "app-lpar-08"), "agent_type": "IBM Power", "mapped_to": lpar if lpar_seen else None},
             {**_agent(UNMAPPED, "SIM - linux"), "agent_type": "Linux", "mapped_to": None},
             {**_object(IBM_I, "ci-lpar-12", "as400", "server", IBM_I_PAGE), "agent_type": "IBM i",
              "mapped_to": ibm_i_lpar},
             {**_object(SOLARIS, "app-ldom00 (OS)", "solaris", "osagent", SOLARIS_PAGE),
              "agent_type": "Solaris (LDOM)", "mapped_to": _object(LDOM, "app-ldom00", "solaris", "ldom", LDOM_PAGE)}]
    return {"statusCode": 200, "data": {"count": len(items), "items": items}}


def _listing(fake_ng, rows: list[dict[str, Any]]) -> None:
    """NG's next device listing; the fake plays listings in the order they are recorded, the last one again."""
    fake_ng.add("POST", ITEMS, body=DEVICES_BODY, response={"count": len(rows), "page": 1, "limit": 1000,
                                                             "items": [dict(row) for row in rows]})


def _devices(store, fake_ng, tctx, rows: list[dict[str, Any]] | None = None):
    """NG's device listing (of these rows) through the devices tool: the outcome and the stored rows by id."""
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "windows", "label": "Windows"},
                          {"hw_type": "as400", "label": "IBM i"}])
    if rows is not None:
        _listing(fake_ng, rows)
    outcome = REGISTRY.call("devices", tctx, store, fake_ng, {"class": "virtualization"})
    assert outcome.ok, outcome.refusal
    stored = store.read_result_data(tctx.call, outcome.answer.refs_out.result_ref)
    return outcome, {row["item_id"]: row for row in (stored["rows"] if isinstance(stored, dict) else stored)}


def _list_reads(fake_ng) -> int:
    return sum(1 for _method, path, _payload in fake_ng.requests if path == links.OS_AGENTS_PATH)


def test_a_mapped_agent_links_the_lpar_page_and_unmapped_or_ibm_i_agents_keep_their_own(store, fake_ng, tctx):
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    ibm_i = _object(IBM_I, "ci-lpar-12", "as400", "server", IBM_I_PAGE)
    outcome, rows = _devices(store, fake_ng, tctx, [_agent(MAPPED, "app-lpar-08"), _agent(UNMAPPED, "SIM - linux"),
                                                    ibm_i, WINDOWS])
    assert {item_id: row["ui_path"] for item_id, row in rows.items()} == {
        MAPPED: LPAR_PAGE, UNMAPPED: _own(UNMAPPED), IBM_I: IBM_I_PAGE, WINDOWS["item_id"]: WINDOWS["ui_path"]}
    assert rows[MAPPED]["name"] == "app-lpar-08" and rows[MAPPED]["platform"] == "linux"
    assert _list_reads(fake_ng) == 1
    [note] = [one for one in outcome.answer.notes if "OS agent" in one]
    assert "app-lpar-08's page" in note and "XorMon" in note and "NG" not in note
    # the page memory keeps NG's own word; only a caller's links read the LPAR page from it
    assert links.path_given(MAPPED) == _own(MAPPED)


def test_two_callers_each_read_their_own_list_and_neither_leaks_into_the_other(store, fake_ng, tctx, catalog, clock):
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list(lpar_seen=False))
    _outcome, seen = _devices(store, fake_ng, tctx, [_agent(MAPPED, "app-lpar-08")])
    other = chat_context(user_id=TWO[1], thread_id="9a1d3b5f-7c2e-4f6a-8b0d-1e3c5a7b9d2f")
    store.open_thread(other)
    outcome, hidden = _devices(store, fake_ng, tool_ctx(call=other, catalog=catalog, clock=clock))
    assert seen[MAPPED]["ui_path"] == LPAR_PAGE and hidden[MAPPED]["ui_path"] == _own(MAPPED)
    assert not [one for one in outcome.answer.notes if "OS agent" in one]
    for caller, page in ((ONE, LPAR_PAGE), (TWO, _own(MAPPED)), (ONE, LPAR_PAGE)):
        with links.serving(fake_ng, caller):
            assert links.path_given(MAPPED) == page and links.kept_page(MAPPED) == page
    assert _list_reads(fake_ng) == 2


def test_a_read_without_a_caller_does_not_bring_the_dead_page_back(store, fake_ng, tctx):
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    _devices(store, fake_ng, tctx, [_agent(MAPPED, "app-lpar-08")])
    # a client without the caller reads the agent's row afterwards, NG giving its own page again
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [MAPPED]}, response=[_agent(MAPPED, "app-lpar-08")])
    links.keeping_pages(fake_ng).post("exporter/configuration", {"uuids": [MAPPED]})
    with links.serving(fake_ng, ONE):
        assert links.path_given(MAPPED) == LPAR_PAGE and links.kept_page(MAPPED) == LPAR_PAGE


def test_series_rows_without_platform_or_kind_link_the_page_xormon_shows(fake_ng):
    # NG's timeseries rows carry the object's id, name and page, never its platform or kind
    rows = [{"item_id": one, "label": "x", "parent": None, "metric": "cpu_util [%]", "timeseries": {"1": 1.0},
             "ui_path": page} for one, page in ((MAPPED, _own(MAPPED)), (SOLARIS, SOLARIS_PAGE))]
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    fake_ng.add("POST", "exporter/timeseries", body=SERIES_BODY, response={"metadata": {}, "items": rows})
    with links.serving(fake_ng, ONE) as ng:
        answer = ng.post("exporter/timeseries", SERIES_BODY)
        assert [links.row_ui_path(row) for row in answer["items"]] == [LPAR_PAGE, LDOM_PAGE]
        assert [links.kept_page(one) for one in (MAPPED, SOLARIS)] == [LPAR_PAGE, LDOM_PAGE]


def test_the_list_is_read_only_when_an_agents_own_page_is_shown_and_then_kept(store, fake_ng, tctx):
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    _listing(fake_ng, [WINDOWS, _object(IBM_I, "ci-lpar-12", "as400", "server", IBM_I_PAGE)])
    # an agent row without a page, or with a page that is not its own, asks nothing
    _listing(fake_ng, [_agent(UNMAPPED, "SIM - linux", ui_path=None), _agent(MAPPED, "app-lpar-08", ui_path=LPAR_PAGE)])
    _listing(fake_ng, [_agent(MAPPED, "app-lpar-08")])
    _devices(store, fake_ng, tctx)
    _devices(store, fake_ng, tctx)
    assert _list_reads(fake_ng) == 0
    _devices(store, fake_ng, tctx)
    _outcome, rows = _devices(store, fake_ng, tctx)
    assert rows[MAPPED]["ui_path"] == LPAR_PAGE and _list_reads(fake_ng) == 1


def test_a_budgeted_read_takes_the_budgets_time_and_one_without_time_left_is_not_kept(fake_ng, monkeypatch):
    asked: list[Any] = []
    plain = fake_ng.get

    def timed_get(path, params=None, *, timeout_s=None):
        asked.append((path, timeout_s))
        return plain(path, params, timeout_s=timeout_s)

    monkeypatch.setattr(fake_ng, "get", timed_get)
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    row = _agent(MAPPED, "app-lpar-08")
    with links.serving(TimedNg(fake_ng, lambda: 0.0, reserve_s=0.0), ONE):
        assert links.row_ui_path(row) == _own(MAPPED)  # no time left: nothing asked, NG's page stays
    with links.serving(TimedNg(fake_ng, lambda: 5.0, reserve_s=0.0), ONE):
        assert links.row_ui_path(row) == LPAR_PAGE
    assert asked == [(links.OS_AGENTS_PATH, 5.0)]


def test_suggestions_never_read_the_list_but_show_one_already_kept(fake_ng, ctx):
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    typing = object.__new__(suggest._Suggesting)
    typing.ctx, typing.ends_at = ctx, time.monotonic() + 1.0
    typing.runtime = SimpleNamespace(ng_factory=lambda _ctx, _creds: fake_ng)
    typing.request = SimpleNamespace(credentials=None)
    row = _agent(MAPPED, "app-lpar-08")
    for read_before, page in ((False, _own(MAPPED)), (True, LPAR_PAGE)):
        if read_before:
            with links.serving(fake_ng, links.caller_of(ctx)):
                links.row_ui_path(row)  # a turn of the same person reads the list
        typing._ng = None
        typing.ng()
        assert links.row_ui_path(row) == page and _list_reads(fake_ng) == int(read_before)


def test_a_failed_read_is_kept_for_five_minutes(fake_ng, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(links, "_clock", lambda: now[0])
    fake_ng.add("GET", links.OS_AGENTS_PATH, error={"status": 502, "kind": "status", "body": "Bad Gateway"})
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    row = _agent(MAPPED, "app-lpar-08")
    with links.serving(fake_ng, ONE):
        assert links.row_ui_path(row) == _own(MAPPED)
        now[0] += 120
        assert links.row_ui_path(row) == _own(MAPPED) and _list_reads(fake_ng) == 1
        now[0] += links.AGENTS_KEPT_S
        assert links.row_ui_path(row) == LPAR_PAGE and _list_reads(fake_ng) == 2


def test_a_suggestion_from_a_stored_row_leaves_ngs_word_in_the_page_memory(fake_ng):
    # only the second person reads the list, and theirs hides the LPAR
    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list(lpar_seen=False))
    links.remember_path(MAPPED, _own(MAPPED))
    stored = {"item_id": MAPPED, "name": "app-lpar-08", "class": "virtualization", "platform": "linux",
              "kind": "server", "class_label": "Server", "platform_label": "OS Agent", "kind_label": "Server",
              "ui_path": LPAR_PAGE}  # as the first person's turn stored it
    typing = object.__new__(suggest._Suggesting)
    typing.asked, typing.thread = SimpleNamespace(fragment="app"), None
    with links.serving(fake_ng, ONE):
        shown = typing.suggestion(suggest._Candidate(suggest.stored_hit(stored), "last_answer", "prefix"))
    assert shown["ui_path"] == LPAR_PAGE
    with links.serving(fake_ng, TWO):
        assert links.kept_page(MAPPED) == _own(MAPPED)


def test_a_later_page_of_a_table_links_the_agent_as_the_callers_turn_did(fake_ng, ctx, clock):
    from starlette.testclient import TestClient

    from pyxbotagent.core.config import Config
    from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.service import create_app, placeholder_run_turn
    from pyxbotagent.store import CONFIGURATION_PATH
    from pyxbotagent.testing import MemoryStore, data_request

    fake_ng.add("GET", links.OS_AGENTS_PATH, response=_list())
    with links.serving(fake_ng, links.caller_of(ctx)):
        links.row_ui_path(_agent(MAPPED, "app-lpar-08"))  # the caller's turn read the list
    store = MemoryStore(clock=clock)
    store.open_thread(ctx)
    ref, now = store.allocate_ref(ctx, "r"), clock()
    rows = [{"ref": None, "item_id": MAPPED, "name": "app-lpar-08", "ui_path": _own(MAPPED)}]
    store.put_result(ctx, Result(ref=ref, tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                                 subject=Subject(scope={"platform": "linux"}), shape="rows",
                                 columns=[Column(key="name", label="Name", kind="text")], complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": rows})
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": [MAPPED], "typed": True, "properties": []}, response=[])
    runtime = Runtime(config=Config(service_token="t-data"), clock=clock, store=store,
                      ng_factory=lambda _ctx, _creds: fake_ng)
    client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))
    response = client.post("/v1/data", json=data_request(ref, now_ms=clock()).to_json(),
                           headers={"Authorization": "Bearer t-data"})
    assert response.status_code == 200, response.text
    page = response.json()
    at = [column["key"] for column in page["columns"]].index("name")
    assert page["rows"][0][at] == {"text": "app-lpar-08", "item_id": MAPPED, "link": LPAR_PAGE}
    assert _list_reads(fake_ng) == 1
