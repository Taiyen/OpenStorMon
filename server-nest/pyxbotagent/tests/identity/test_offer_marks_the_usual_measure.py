"""An offer of measures marks the kind's usual measure (comes first, usual: true) only when NG's metadata marks it
via grain_default; older NG rows without the field, or a tie, mark nothing and the model asks."""

from __future__ import annotations

from typing import Any

HOST_METRICS = "architecture/class/virtualization/hw_type/vmware/subsystem/host/metrics"
#: An ESXi-like host: CPU in cores, in Hz and in %, the last its usual measure, and a memory metric.
MARKED = [
    {"metric": "cpu_utilization_cores", "label": "Usage", "shortcut": "CPU core", "unit": "cpu_core",
     "family": "cpu_consumption", "grain_default": False},
    {"metric": "cpu_usage", "label": "Usage", "shortcut": "Hz", "unit": "hertz", "family": "cpu_frequency",
     "grain_default": False},
    {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "memory_active", "label": "Active memory", "shortcut": "B", "unit": "bytes", "family": "memory",
     "grain_default": False},
]


def _host(run, estate, metrics: list[dict[str, Any]]) -> str:
    estate.architecture().search("esxi-04", estate.found("id-4", "esxi-04", "vmware", "host"))
    estate.ng.add("GET", HOST_METRICS, response=metrics)
    return run("search_objects", {"query": "esxi-04"}).answer.extras["candidates"][0]["ref"]


def _offer(run, ref: str, query: str | None = "cpu"):
    args = {"object_ref": ref, "kind_of": "metrics", **({"query": query} if query else {})}
    return run("capabilities", args, sentence="What is the CPU of esxi-04 today?").answer


def test_the_kinds_usual_measure_comes_first_is_marked_and_named(run, estate, store, ctx):
    answer = _offer(run, _host(run, estate, MARKED))
    measures = answer.extras["measures"]
    assert [(one["label"], one["unit"]) for one in measures] == [
        ("Usage", "percent"), ("Usage", "cpu_core"), ("Usage", "hertz")]
    usual = measures[0]
    assert usual["usual"] is True and not any("usual" in one for one in measures[1:])
    assert answer.summary["usual_measure"] == usual["ref"]
    kept = {one["ref"]: store.get_measure_ref(ctx, one["ref"]) for one in measures}
    assert [kept[one["ref"]].family for one in measures] == ["cpu_utilization", "cpu_consumption", "cpu_frequency"]
    assert kept[usual["ref"]].key == "cpu_utilization_percent"
    assert [one["family"] for one in measures] == ["cpu_utilization", "cpu_consumption", "cpu_frequency"]


def test_counterexample_rows_without_ngs_fields_are_offered_as_before(run, estate, store, ctx):
    plain = [{key: value for key, value in row.items() if key not in ("family", "grain_default")} for row in MARKED]
    answer = _offer(run, _host(run, estate, plain))
    measures = answer.extras["measures"]
    assert [one["unit"] for one in measures] == ["cpu_core", "hertz", "percent"]  # NG's order
    assert not any("usual" in one for one in measures) and "usual_measure" not in answer.summary
    assert all(one["family"] is None and store.get_measure_ref(ctx, one["ref"]).family is None for one in measures)


def test_counterexample_two_usual_measures_under_one_word_mark_none(run, estate):
    twice = [dict(row, grain_default=row["metric"] in ("cpu_usage", "cpu_utilization_percent")) for row in MARKED]
    answer = _offer(run, _host(run, estate, twice))
    assert [one["unit"] for one in answer.extras["measures"]] == ["cpu_core", "hertz", "percent"]
    assert not any("usual" in one for one in answer.extras["measures"]) and "usual_measure" not in answer.summary


def test_a_usual_measure_the_word_did_not_cover_is_not_marked_under_it(run, estate):
    ref = _host(run, estate, MARKED)
    answer = _offer(run, ref, query="memory")
    [memory] = answer.extras["measures"]
    assert "usual" not in memory and "usual_measure" not in answer.summary
    # a word that matched nothing lists the whole offer, and an offer without a word decides nothing either
    for query in ("processor", None):
        whole = _offer(run, ref, query=query)
        assert len(whole.extras["measures"]) == 4, query
        assert not any("usual" in one for one in whole.extras["measures"]) and "usual_measure" not in whole.summary


SENTENCE = "What is the CPU of esxi-04 today?"


def _kept(store, ctx, answer) -> list:
    return [store.get_measure_ref(ctx, one["ref"]) for one in answer.extras["measures"]]


def test_a_measure_held_from_an_offer_without_a_word_takes_the_word_it_is_offered_under_later(run, estate, store,
                                                                                               ctx):
    # the offered-under word is a fact of the offer call, not of the ref's own birth
    ref = _host(run, estate, MARKED)
    whole = run("capabilities", {"object_ref": ref, "kind_of": "metrics"},
                sentence="What do you know about esxi-04?").answer
    born = {one.ref: one for one in _kept(store, ctx, whole)}
    assert all(one.origin.offered_under is None for one in born.values())
    again = _offer(run, ref, query="cpu")
    for one in _kept(store, ctx, again):
        assert one.ref in born and one.origin.offered_under == "cpu"
        assert (one.origin.turn_seq, one.origin.phrase, one.origin.how) == (
            born[one.ref].origin.turn_seq, born[one.ref].origin.phrase, born[one.ref].origin.how)


def test_the_word_is_the_query_the_offer_was_sent_whether_or_not_the_sentence_says_it(run, estate, store, ctx):
    ref = _host(run, estate, MARKED)
    answer = run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": "CPU usage"},
                 sentence=SENTENCE).answer
    kept = _kept(store, ctx, answer)
    assert len(kept) == 3
    # "CPU usage" is not what the sentence says word for word, so it is not the person's phrase; it is still the
    # word this offer narrowed by
    assert all(one.origin.phrase is None and one.origin.offered_under == "CPU usage" for one in kept)


def test_counterexample_an_offer_without_a_word_or_whose_word_matched_nothing_takes_no_word_away(run, estate,
                                                                                                  store, ctx):
    ref = _host(run, estate, MARKED)
    _offer(run, ref, query="cpu")
    for query in (None, "processor"):
        answer = _offer(run, ref, query=query)
        by_key = {one.key: one for one in _kept(store, ctx, answer)}
        assert by_key["cpu_utilization_percent"].origin.offered_under == "cpu", query
        assert by_key["memory_active"].origin.offered_under is None, query


def test_a_measure_offered_again_under_its_word_is_said_with_the_others_that_word_covered(run, estate, store, ctx,
                                                                                           clock):
    from pyxbotagent.compose import ComposeEnv, compose_answer
    from pyxbotagent.core.period import periods_said, window_of
    from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
    from pyxbotagent.testing import StaticCatalog

    ref = _host(run, estate, MARKED)
    run("capabilities", {"object_ref": ref, "kind_of": "metrics"}, sentence="What do you know about esxi-04?")
    usual = store.get_measure_ref(ctx, _offer(run, ref, query="cpu").summary["usual_measure"])
    host = store.get_object_ref(ctx, ref)
    window = window_of({"kind": "calendar", "calendar": "today"}, timezone=ctx.timezone, now_ms=clock())
    read = Result(ref=store.allocate_ref(ctx, "r"), tool="read_metrics",
                  recipe=Recipe(tool="read_metrics", args={}, window=window),
                  subject=Subject(object_refs=[host.ref], measure_refs=[usual.ref]), shape="rows", row_count=1,
                  window=window, values_mode="avg", complete=True, freshness=Freshness(read_at=clock()),
                  data=pending_data(clock()), created_at=clock())
    store.put_result(ctx, read, {"rows": [{"item_id": host.item_id, "object_ref": host.ref, "name": host.name,
                                           "platform": "vmware", "kind": "host", "value": 34.0}]})
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=2, catalog=StaticCatalog(),
                     fresh_results={read.ref}, said=periods_said(SENTENCE))
    composed = compose_answer([{"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
                                "result_refs": [read.ref], "measure_ref": usual.ref,
                                "row": {"object_ref": host.ref}}], env)
    notes = [badge["text"] for part in composed.parts for badge in part.badges
             if badge["kind"] == "note" and "also records" in badge["text"]]
    assert notes == ["Shown: CPU usage (%). NG also records CPU usage (CPU core) and CPU usage (Hz); ask for one of "
                     "them by name."]
