"""XBOT-011 as a whole turn with a scripted model, the steps of turn 89df5d82: the devices are listed, the health of
that set is read, and the model drafts a state per device with a row and an absence per device without one. The
answer is one overview of the read beside the states, never an absence per device. Every name and id is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity, state

SENTENCE = "check all health statuses. does any device have trouble?"
# hyperv and vmware are the platforms the shared stand-in world defines
PLATFORMS = ["vmware", "hyperv"]


def _devices(platform: str) -> list[dict]:
    return [{"item_id": f"{platform}-{number}", "label": f"host-{number}", "hw_type": platform, "subsystem": "vm",
             "class": "virtualization"} for number in range(5)]


def _row(platform: str, number: int, status: str, *, ignored: bool = False) -> dict:
    return {"item_id": f"{platform}-{number}", "label": f"host-{number}", "hw_type": platform, "subsystem": "vm",
            "status": status, "connection_status": "ok", "data_status": "ok", "ignored": ignored, "note": None,
            "updatedAt": None}


@pytest.mark.parametrize("platform", PLATFORMS)
def test_absences_of_a_set_read_are_one_overview_beside_the_states(turn, world, fake_ng, platform):
    world.registry.tool("devices")(identity.devices)
    world.registry.tool("health")(state.health)
    fake_ng.add("POST", "architecture/items", body={"subject": {"devices": True}, "page": 1, "limit": 1000},
                response={"count": 5, "items": _devices(platform)})
    fake_ng.add("GET", "global_status", response=[
        _row(platform, 0, "unknown"), _row(platform, 1, "ok"), _row(platform, 2, "ok", ignored=True)])
    drafts = [{"kind": "state", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"], "selection_ref": None},
               "row": {"object_ref": "o_1"}},
              {"kind": "state", "result_refs": ["r_2"], "subject": {"object_refs": ["o_2"], "selection_ref": None},
               "row": {"object_ref": "o_2"}},
              *[{"kind": "absence", "result_refs": ["r_2"],
                 "subject": {"object_refs": [f"o_{number}"], "selection_ref": None}} for number in (4, 5)]]
    message, _ = turn(SENTENCE, [tool_calls(("devices", {})),
                                 tool_calls(("health", {"subject": {"selection_ref": "s_1"}})),
                                 tool_calls(("compose_answer", {"claims": drafts, "language": "en"}))])
    assert not schemas.errors(message, "message")
    for claim in message["claims"]:
        print(claim["kind"], claim["verification"]["passed"], claim["text"])  # shown when a test fails
    kinds = [claim["kind"] for claim in message["claims"]]
    assert "absence" not in kinds and kinds.count("count") == 1, [claim["text"] for claim in message["claims"]]
    [overview] = [claim for claim in message["claims"] if claim["kind"] == "count"]
    # the listing stands for the whole status page; its devices with no row there are one line of the verdict
    assert "(1 unknown, 1 ok, 1 ignored)" in overview["text"]
    assert "XorMon's Health status page shows no row for 2 of the objects asked" in overview["text"]
    # the unknown device keeps it from a no, and the verdict leads the states
    assert message["claims"][0] is overview and "so trouble cannot be ruled out" in overview["text"]
