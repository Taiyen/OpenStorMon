from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject, pending_data
from pyxbotagent.core.words import names_measure, words_of
from pyxbotagent.testing import StaticCatalog

# (key, label, unit) as an offer for "CPU" on an ESXi host would hold them: 3x Usage, 2x Total, 3 units
ESXI_CPU = [("cpu_utilization_percent", "Usage", "percent"), ("cpu_utilization_cores", "Usage", "cpu_core"),
            ("cpu_usage", "Usage", "hertz"), ("cpu_total_cores", "Total", "cpu_core"),
            ("cpu_total_hz", "Total", "hertz")]
SIBLINGS = ("CPU usage (CPU core)", "CPU usage (Hz)", "CPU total (CPU core)", "CPU total (Hz)")


# catalog word table: 'ram' names the family NG puts the memory measures in
WORDS = StaticCatalog(measure_words={"ram": ("memory",)})
# family memory, but none of the keys/labels below is spelled "ram" (tests the family match, not spelling)
ESXI_MEMORY = [("memory_active", "Active"), ("memory_granted", "Granted"), ("memory_swapin", "Swap in")]


def _measure(world, key: str, label: str, unit: str | None, *, phrase: str | None = "cpu", turn: int = 1,
             kind: str = "metric", offered_under: str | None = None, family: str | None = None) -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m" if kind == "metric" else "p"), measure_kind=kind,
                      grain=Grain(class_="virtualization", platform="vmware", kind="esxi"), key=key, unit=unit,
                      label=label, family=family, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=turn, phrase=phrase, how="capabilities",
                                           offered_under=offered_under))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _offer(world, **kwargs: Any) -> list[MeasureRef]:
    return [_measure(world, key, label, unit, **kwargs) for key, label, unit in ESXI_CPU]


def _read(world, host, measure: MeasureRef, value: float) -> Result:
    window = world.window()
    now = world.clock()
    rows = [{"item_id": host.item_id, "object_ref": host.ref, "name": host.name, "platform": "vmware",
             "kind": "esxi", "value": value}]
    result = Result(ref=world.store.allocate_ref(world.ctx, "r"), tool="read_metrics",
                    recipe=Recipe(tool="read_metrics", args={}, window=window),
                    subject=Subject(object_refs=[host.ref], measure_refs=[measure.ref]), shape="rows", row_count=1,
                    window=window, values_mode="avg", complete=True, freshness=Freshness(read_at=now),
                    data=pending_data(now), created_at=now)
    kept = world.store.put_result(world.ctx, result, {"rows": rows})
    world.fresh.add(kept.ref)
    return kept


def _draft(host, measure: MeasureRef, result: Result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": host.ref}}


def _compose(world, *drafts: dict[str, Any], turn: int = 1, catalog: StaticCatalog | None = None) -> dict[str, Any]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=turn,
                     catalog=catalog or StaticCatalog(), fresh_results=set(world.fresh), names=world.names())
    message = build_message(compose_answer(list(drafts), env), thread_id=world.ctx.thread_id, turn_seq=turn,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    assert world.ng.calls == [], world.ng.calls
    return message


def _notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "note" and "also records" in badge["text"]]


def _host(world):
    return world.obj("esxi-04", "esx-4", kind="esxi")


def test_the_measure_read_is_said_and_the_others_the_word_covered_are_offered_once(world):
    host = _host(world)
    usage, *_others = _offer(world)
    message = _compose(world, _draft(host, usage, _read(world, host, usage, 34.0)))
    [note] = _notes(message)
    assert note.startswith("Shown: CPU usage (%).")
    assert all(note.count(sibling) == 1 for sibling in SIBLINGS), note
    # the model's own word is never quoted back; NG's labels and units are
    assert "'" not in note and "percent" not in note and "cpu_core" not in note
    assert message["blocks"][0]["badges"][-1]["text"] == note  # on the first part resting on the read


def test_counterexample_nothing_is_offered_when_every_measure_the_word_covered_was_read(world):
    host = _host(world)
    offer = _offer(world)
    message = _compose(world, *[_draft(host, one, _read(world, host, one, 10.0 + index))
                                for index, one in enumerate(offer)])
    assert len(message["claims"]) == 5
    assert _notes(message) == []


def test_counterexample_a_word_that_covered_one_measure_adds_nothing(world):
    host = _host(world)
    ready = _measure(world, "cpu_ready", "CPU ready", "percent", phrase="ready")
    _offer(world)  # other measures held under another word are not what "ready" covered
    message = _compose(world, _draft(host, ready, _read(world, host, ready, 2.0)))
    assert _notes(message) == []


def test_a_measure_held_from_an_earlier_turn_under_the_same_word_is_offered(world):
    host = _host(world)
    usage, *_others = _offer(world, turn=1)
    message = _compose(world, _draft(host, usage, _read(world, host, usage, 34.0)), turn=2)
    [note] = _notes(message)
    assert all(sibling in note for sibling in SIBLINGS)


def test_a_property_with_the_word_is_not_offered_beside_a_metric(world):
    host = _host(world)
    usage, *_others = _offer(world)
    _measure(world, "cpu_model", "CPU model", None, kind="property")
    [note] = _notes(_compose(world, _draft(host, usage, _read(world, host, usage, 34.0))))
    assert "model" not in note.lower()


def test_counterexample_a_measure_without_the_persons_word_offers_nothing(world):
    host = _host(world)
    usage, *_others = _offer(world, phrase=None)
    assert _notes(_compose(world, _draft(host, usage, _read(world, host, usage, 34.0)))) == []


def test_two_claims_on_one_measure_say_the_note_once(world):
    host = _host(world)
    usage, *_others = _offer(world)
    first, second = _read(world, host, usage, 34.0), _read(world, host, usage, 35.0)
    message = _compose(world, _draft(host, usage, first), _draft(host, usage, second))
    assert len(message["claims"]) == 2 and len(_notes(message)) == 1


def test_one_walk_tells_what_a_word_covered_for_the_offer_and_for_the_answer():
    from pyxbotagent.tools import identity

    assert identity.names_measure is names_measure  # the offer narrows by the same walk, not a copy of it
    assert names_measure("cpu_utilization_percent", "Usage", "%", words_of("cpu"))
    assert names_measure("host_hz", "Total", None, words_of("cpu")) is False
    assert names_measure("cpu_usage", "Usage", None, []) is False


def test_the_word_walked_is_the_one_the_measure_was_last_offered_under(world):
    # re-offered this turn under "cpu" (was "cpu usage"); the note must use the newer word, not the older one
    host = _host(world)
    usage, *_rest = [_measure(world, key, label, unit, phrase="cpu usage", offered_under="cpu")
                     for key, label, unit in ESXI_CPU[:3]]
    for key, label, unit in ESXI_CPU[3:]:
        _measure(world, key, label, unit, turn=2, offered_under="cpu")
    [note] = _notes(_compose(world, _draft(host, usage, _read(world, host, usage, 34.0)), turn=2))
    assert "Under" not in note and "'" not in note
    assert all(note.count(sibling) == 1 for sibling in SIBLINGS), note


def test_a_measure_offered_under_words_the_sentence_did_not_say_is_said_with_the_others(world):
    # phrase=None: the assistant's own offer words ("CPU usage") still narrow it, not the person's
    host = _host(world)
    usage, *_rest = [_measure(world, key, label, unit, phrase=None, offered_under="CPU usage")
                     for key, label, unit in ESXI_CPU]
    [note] = _notes(_compose(world, _draft(host, usage, _read(world, host, usage, 34.0))))
    assert note == ("Shown: CPU usage (%). XorMon also records CPU usage (CPU core) and CPU usage (Hz); ask for one of "
                    "them by name.")


def _memory(world, **kwargs: Any) -> list[MeasureRef]:
    return [_measure(world, key, label, "bytes", phrase="ram", offered_under="ram", **kwargs)
            for key, label in ESXI_MEMORY]


def test_a_word_the_catalog_names_a_family_for_offers_the_other_measures_of_that_family(world):
    host = _host(world)
    active, *_others = _memory(world, family="memory")
    _offer(world)  # the CPU measures are of another family: not what 'ram' covered
    message = _compose(world, _draft(host, active, _read(world, host, active, 2.0e9)), catalog=WORDS)
    [note] = _notes(message)
    assert note.startswith("Shown: Memory active (B). XorMon also records") and "'ram'" not in note
    assert note.count("granted") + note.count("Granted") == 1 and note.lower().count("swap in") == 1
    assert "cpu" not in note.lower()


def test_counterexample_without_the_word_table_ram_covers_what_is_spelled_ram(world):
    host = _host(world)
    active, *_others = _memory(world, family="memory")
    assert _notes(_compose(world, _draft(host, active, _read(world, host, active, 2.0e9)))) == []


def test_counterexample_measures_ng_gives_no_family_are_covered_by_their_spelling_alone(world):
    host = _host(world)
    active, *_others = _memory(world)  # an older NG: no family on its rows
    assert _notes(_compose(world, _draft(host, active, _read(world, host, active, 2.0e9)), catalog=WORDS)) == []


def test_the_word_table_is_walked_by_the_same_function_as_the_spelling():
    assert names_measure("memory_granted", "Granted", "B", words_of("ram"), family="memory",
                         families_named=("memory",))
    assert names_measure("memory_granted", "Granted", "B", words_of("ram")) is False
    assert names_measure("cpu_ready", "CPU ready", "%", words_of("ram"), family="generic",
                         families_named=("memory",)) is False
