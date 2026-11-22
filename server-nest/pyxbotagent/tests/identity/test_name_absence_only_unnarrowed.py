""""No object wears this name at all" is said only from an unnarrowed read; a scoped listing's "not found" says only
that no object of that kind/platform wears it."""

from __future__ import annotations

from pyxbotagent.core.errors import NgError


def test_a_scoped_listing_that_finds_no_name_says_so_for_its_scope_only(run, estate):
    estate.architecture()
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "names": ["SIM"], "hw_type": "vmware"}, "page": 1,
                        "limit": 1000},
                  error={"status": 404, "body": "Not Found"})
    outcome = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "names": ["SIM"]},
                  sentence="Open SIM - vmware's topology page.")
    assert outcome.refusal_code == "unknown_item"
    message = outcome.refusal.message
    assert message == "No vm object of vmware is named SIM; objects of other kinds were not asked."
    assert "in this installation" not in message
    assert "search_objects without a scope" in outcome.refusal.detail["next_step"]


def test_counterpart_an_unnarrowed_read_says_the_installation_holds_no_such_name():
    refusal = NgError(404, "architecture/items").refusal(asked_names=["SIM"])
    assert refusal.message == "No object named SIM in this installation."
