"""The .40 turns of 8. 10. after round 2 went live (claude-sonnet-5). edb8d17d (typed): after a question with
nothing to choose and a put-right resting on a result ref not yet read, code read the 72 x 6 table, and the table
was set aside as failed: the put-right had left 'not held' cached for that ref, which the table's read then held.
The person read 'the choice I needed to ask about had nothing to choose from'; a question with nothing to choose
now says what the turn listed and did not read. a01038ff: the E-series volumes read over SIM - eseries's container
scope, every one NG counted there, were said not to show what it holds; and the 28 volumes of one of Compellent's
two devices passed as Compellent's."""

from __future__ import annotations

import re
from typing import Any

from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import ( declaring_table,  # noqa: F401
    SIX, TYPED, chat, code_steps, columns_of, found, gave_up, gave_up_table, made, real_catalog, step, table_of, texts, world)
from tests.xbot_v3_table.test_correct_parts_and_bare_lists import (  # noqa: F401
    ASKED, NOT_HELD, PARTS, read_iops, verified)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import (  # noqa: F401
    LAST_WEEK, Ranked, checks, eseries_twice, partial)
from pyxbotagent.tools.measure import AGGREGATE_PATH

BOTH = {"kind": "volume", "platforms": ["eseries", "compellent"]}
NOTHING_TO_CHOOSE = "the choice I needed to ask about had nothing to choose from"
SET_ASIDE = "The table code read is set aside"


def next_result(seen: list[dict[str, Any]]) -> str:
    """The result ref the turn allocates next: the model's draft names it before any read made it."""
    return f"r_{max(int(one) for one in re.findall(r'r_(\d+)', repr(seen))) + 1}"


#: edb8d17d as the model made it: the array found, its volumes counted and listed, Compellent's listed, joined, a
#: look-up, a question with no option, two more look-ups, and a count over the result ref the turn makes next.
EDB8D17D = [step("search_objects", {"query": "SIM - eseries", "scope": {"kind": "volume"}}),
            step("search_objects", {"query": "SIM - eseries"}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                         "container_ref": found(seen, "SIM - eseries")},
                                               "count_only": True}),
            step("list_objects", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                         "container_ref": found(seen, "SIM - eseries")}}),
            step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}),
            step("combine_selections", lambda seen: {"op": "union", "a": made(seen, "list_objects", "selection_ref", 1),
                                                     "b": made(seen, "list_objects", "selection_ref", 2)}),
            step("capabilities", {"scope": BOTH, "query": "IOPS"}),
            step("compose_answer", declaring_table({"claims": [{"kind": "question", "result_refs": [], "question": {
                "text": "IOPS comes in read and write; no clarification needed", "options": [], "why": "other",
                "allow_free_text": False}}], "language": "en"})),
            step("capabilities", {"scope": BOTH, "query": "data"}),
            step("capabilities", {"scope": BOTH, "query": "read data write data"}),
            step("compose_answer", lambda seen: {"claims": [{
                "kind": "count", "result_refs": [next_result(seen)],
                "subject": {"selection_ref": made(seen, "combine_selections", "selection_ref")}}], "language": "en"})]


def test_edb8d17d_the_table_code_reads_stands_though_a_draft_named_its_ref_before(world):
    chat, _lab = world(eseries_twice)
    message, model = chat(TYPED, EDB8D17D + [gave_up_table("other")])
    assert not any(SET_ASIDE in one for one in checks(message)), checks(message)
    assert (verified(message), columns_of(message)) == (
        [("count", 72)], [f"{one}, avg, the last 7 days, ending now" for one in SIX]), texts(message)
    assert NOTHING_TO_CHOOSE not in texts(message) and len(model.requests) == 11


def test_a_question_with_nothing_to_choose_says_what_was_listed_and_not_read(world, monkeypatch):
    from pyxbotagent.agent import code_read

    def not_made(*args: Any, **kwargs: Any) -> Any:
        raise code_read.NotMade("left out for this test")

    monkeypatch.setattr(code_read, "plan_read", not_made)
    chat, _lab = world(eseries_twice)
    message, _model = chat(TYPED, EDB8D17D + [gave_up_table("other")])
    assert ("I listed 16 E-series Volumes on SIM - eseries and 56 Dell Compellent Volumes, but did not read their read "
            "IOPS, write IOPS, read throughput, write throughput, read latency and write latency." in texts(message)
            and NOTHING_TO_CHOOSE not in texts(message)), texts(message)


class Counted(Ranked):
    """As NG's door: a read over a scope says how many objects of each platform it counted there (coverage), whether
    or not each has a value."""

    def answer(self, method: str, path: str, payload: Any) -> Any:
        out = super().answer(method, path, payload)
        if isinstance(out, dict) and path == AGGREGATE_PATH and isinstance(payload.get("scope"), dict):
            counted: dict[str, int] = {}
            for one in self.items:
                if self._in(one, payload["scope"]):
                    counted[one["hw_type"]] = counted.get(one["hw_type"], 0) + 1
            out = {**out, "metadata": {**out["metadata"], "coverage": [
                {"platform": key, "key": payload["metric"][0], "items_count": count} for key, count in counted.items()]}}
        return out


def counted(ng, *, missing: frozenset[str] = frozenset()) -> Any:
    lab = eseries_twice(ng)
    lab.__class__ = Counted
    lab.missing = set(missing)
    return lab


def under(name: str, platform: str) -> Any:
    return lambda seen: {"scope": {"kind": "volume", "platform": platform, "container_ref": found(seen, name)}}


def offer(platform: str) -> Any:
    return step("capabilities", {"scope": {"kind": "volume", "platform": platform}, "query": "read iops"})


def a01038ff(world, *, missing: frozenset[str] = frozenset(), compellent: Any = None) -> dict[str, Any]:
    """a01038ff as the model made it: the array found, Compellent's devices listed, look-ups, the volumes read under
    the array (and under one Compellent device, or as given), a count over each read."""
    chat, _lab = world(lambda ng: counted(ng, missing=missing))
    second = [read_iops(compellent)] if compellent is not None else []

    def drafts(seen: list[dict[str, Any]]) -> dict[str, Any]:
        reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
        return {"claims": [{"kind": "count", "result_refs": [one]} for one in reads],
                "asked": [{**ASKED[0], "about": [found(seen, "SIM - eseries")]}], "language": "en"}

    message, _model = chat(PARTS, [
        step("search_objects", {"query": "SIM - eseries"}),
        step("list_objects", {"scope": {"kind": "device", "platform": "compellent"}}),
        offer("eseries"), offer("compellent"), read_iops(under("SIM - eseries", "eseries")), *second,
        step("compose_answer", drafts), gave_up_table("other"), gave_up_table("other")])
    return message


def test_a01038ff_every_volume_ng_counted_under_the_array_shows_what_it_holds(world):
    whole = a01038ff(world, compellent=lambda seen: {"scope": {"kind": "volume", "platform": "compellent"}})
    assert NOT_HELD not in partial(whole) and verified(whole)[0] == ("count", 16), partial(whole)
    # NG returns no value for two of them: those are not shown
    some = a01038ff(world, missing=frozenset({"es-1", "es-2"}),
                    compellent=lambda seen: {"scope": {"kind": "volume", "platform": "compellent"}})
    assert NOT_HELD in partial(some), partial(some)


PART_ONLY = "Only the Volumes of SIM - compellent are shown; Dell Compellent has 2 Devices."


def test_a01038ff_one_device_s_volumes_are_not_the_platform_the_sentence_names(world):
    one = a01038ff(world, compellent=under("SIM - compellent", "compellent"))
    assert PART_ONLY in partial(one), partial(one)
    # the platform read whole, or under each of its devices: covered
    whole = a01038ff(world, compellent=lambda seen: {"scope": {"kind": "volume", "platform": "compellent"}})
    assert PART_ONLY not in partial(whole), partial(whole)
