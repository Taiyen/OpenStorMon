"""c8ead546 (.40, claude-sonnet-5, after round 3 went live): 'Show read IOPS of each volume of SIM - eseries and
Compellent last week'. The model listed Compellent's two devices, read the volumes of SIM - compellent alone, and
declared an ask about it beside the one about SIM - eseries. Each list then 'dropped' the other ask's object, and the
platform Compellent was taken for a noun of SIM - compellent, so its scope was never checked: the 28 volumes of one
device passed as the platform's. An object the model found itself this turn is no noun of the person's words."""

from __future__ import annotations

from typing import Any

from tests.xbot_v3_table.test_code_read_tables_and_platform_parts import (  # noqa: F401
    PART_ONLY, counted, offer, under)
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    chat, found, gave_up, real_catalog, step, texts, world)
from tests.xbot_v3_table.test_correct_parts_and_bare_lists import PARTS, read_iops, verified
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import checks, partial


def c8ead546(world, compellent: Any) -> dict[str, Any]:
    """The turn as the model made it, with an ask about each object it read under."""
    chat, _lab = world(counted)

    def drafts(seen: list[dict[str, Any]]) -> dict[str, Any]:
        reads = [one["refs_out"]["result_ref"] for one in seen if one.get("tool") == "read_metrics"]
        return {"claims": [{"kind": "count", "result_refs": [one]} for one in reads],
                "asked": [{"form": "contents", "about": [found(seen, name)], "quantity": "read IOPS per volume"}
                          for name in ("SIM - eseries", "SIM - compellent")], "language": "en"}

    message, _model = chat(PARTS, [
        step("search_objects", {"query": "SIM - eseries"}),
        step("search_objects", {"query": "Compellent", "scope": {"kind": "device"}}),
        step("list_objects", {"scope": {"kind": "device", "platform": "compellent"}}),
        step("capabilities", lambda seen: {"scope": {"kind": "volume", "platform": "eseries",
                                                     "container_ref": found(seen, "SIM - eseries")},
                                           "query": "read iops"}),
        offer("compellent"), read_iops(under("SIM - eseries", "eseries")), read_iops(compellent),
        step("compose_answer", drafts), gave_up("other"), gave_up("other")])
    return message


def test_c8ead546_one_device_read_for_the_platform_named_is_said_though_the_model_asked_about_it(world):
    one = c8ead546(world, under("SIM - compellent", "compellent"))
    assert PART_ONLY in partial(one) and any("Dell Compellent has 2 Devices" in one for one in checks(one)), (
        partial(one), checks(one))
    # the platform read whole: covered, nothing said
    whole = c8ead546(world, lambda seen: {"scope": {"kind": "volume", "platform": "compellent"}})
    assert PART_ONLY not in partial(whole) and verified(whole)[1] == ("count", 56), (partial(whole), texts(whole))
