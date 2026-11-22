"""Second review of the code-read and platform fixes: a ref a draft named before code made it never verifies the
model's own drafts; a platform read under each device is no part-only answer when objects without a value are
missing, nor is a device the person chose."""
from __future__ import annotations

import re
from typing import Any

from tests.conftest import *  # noqa: F401,F403
from tests.xbot_v3_table.conftest import metadata_cache  # noqa: F401
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    WHICH, chat, checks_logged, code_steps, found, gave_up, gave_up_table, made, real_catalog, step, table_of, texts, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import (  # noqa: F401
    AEFCD899, LAST_WEEK, Ranked, checks, eseries_twice, offered, partial)
from pyxbotagent.tools.measure import AGGREGATE_PATH


def _report(label, message, model=None):
    claims = [(one["kind"], one.get("count"), one["verification"]["passed"], one["source"]["result_refs"])
              for one in message["claims"]]
    print(f"\n### {label}\n  claims={claims}\n  partial={partial(message)}"
          f"\n  checks={[c[:220] for c in checks(message)]}\n  text={texts(message)[:300]}")


def next_result(seen):
    return f"r_{max(int(one) for one in re.findall(r'r_(\d+)', repr(seen))) + 1}"



class Counted(Ranked):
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


def counted(ng, *, missing=frozenset(), one_device=False):
    lab = eseries_twice(ng)
    lab.__class__ = Counted
    lab.missing = set(missing)
    if one_device:
        lab.items = [one for one in lab.items if one["item_id"] != "sc-2"]
        for one in lab.items:
            if one["hw_type"] == "compellent" and one["subsystem"] == "volume":
                one["parent_id"] = "sc-1"
    return lab


def read_iops(over, label="IO Read", **extra):
    return step("read_metrics", lambda seen: {"subject": over(seen), "measure_ref": offered(seen, label),
                                              "period": LAST_WEEK, **extra})


def under(name, platform="compellent"):
    return lambda seen: {"scope": {"kind": "volume", "platform": platform, "container_ref": found(seen, name)}}


def offer(platform):
    return step("capabilities", {"scope": {"kind": "volume", "platform": platform}, "query": "read iops"})


def counts(seen):
    reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
    return {"claims": [{"kind": "count", "result_refs": [one]} for one in reads], "language": "en"}


DEVICES = step("list_objects", {"scope": {"kind": "device", "platform": "compellent"}})
VOLUMES = step("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}})
SENT = "Show read IOPS of the Compellent volumes last week"




def _partial_text(message):
    return " ".join(partial(message))


def test_a_draft_naming_the_ref_code_makes_next_never_verifies_a_count_it_never_read(world):
    chat, _lab = world(eseries_twice)

    def drafts(seen):
        return {"claims": [{"kind": "ranking", "result_refs": [made(seen, "read_metrics", "result_ref")], "top_n": 10},
                           {"kind": "count", "result_refs": [next_result(seen)]}],
                "asked": [{"form": "priority", "about": [], "quantity": "write latency", "evidence": "metric"}]}
    message, _model = chat(WHICH, AEFCD899[:-1] + [step("compose_answer", drafts)] + [gave_up_table("not_collected")] * 3)
    assert not [one for one in message["claims"] if one["kind"] == "count" and one["verification"]["passed"]
                and "Compellent" in (one.get("text") or "")], message["claims"]


def test_both_devices_read_with_some_volumes_without_value_is_no_part_only_answer(world):
    chat, _lab = world(lambda ng: counted(ng, missing=frozenset({"sc-v1", "sc-v30"})))
    message, _model = chat(SENT, [DEVICES, VOLUMES, offer("compellent"), read_iops(under("SIM - compellent")),
                                  read_iops(under("SIM - compellent - 2")), step("compose_answer", counts)]
                           + [gave_up_table("other")] * 2)
    assert "Only the Volumes" not in _partial_text(message), _partial_text(message)


def test_the_one_device_of_a_platform_is_no_part_only_answer(world):
    chat, _lab = world(lambda ng: counted(ng, missing=frozenset({"sc-v1", "sc-v2"}), one_device=True))
    message, _model = chat(SENT, [DEVICES, VOLUMES, offer("compellent"), read_iops(under("SIM - compellent")),
                                  step("compose_answer", counts)] + [gave_up_table("other")] * 2)
    assert "Only the Volumes" not in _partial_text(message), _partial_text(message)


def test_a_device_the_conversation_chose_before_is_no_part_only_answer(world):
    chat, _lab = world(counted)
    chat("Which Compellent devices are there?",
         [DEVICES, step("compose_answer", lambda seen: {"claims": [
             {"kind": "count", "result_refs": [made(seen, "list_objects", "result_ref")]}], "language": "en"})]
         + [gave_up_table("other")])
    message, _model = chat("Show read IOPS of the Compellent volumes of the first one last week",
                           [DEVICES, offer("compellent"), read_iops(under("SIM - compellent")),
                            step("compose_answer", counts)] + [gave_up_table("other")] * 2)
    assert "has 2 Devices" not in _partial_text(message), _partial_text(message)


def test_one_of_two_devices_read_for_the_platform_word_is_still_said(world):
    chat, _lab = world(counted)
    message, _model = chat(SENT, [DEVICES, offer("compellent"), read_iops(under("SIM - compellent")),
                                  step("compose_answer", counts)] + [gave_up_table("other")] * 2)
    assert "Only the Volumes of SIM - compellent are shown" in _partial_text(message), _partial_text(message)
