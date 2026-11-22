"""Words NG reads as a platform and one of its kinds that hold objects are offered no close names of other things: the
.40 turn 7345ff69 (backup-tape-hw-0019) searched 'commvault pool', offered the StoreOnce store COMMVAULT_PROD as a close
name and answered about it after the pick. A name NG reads as nothing, or as a platform that holds no object, is still
offered its close names."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity
from tools.offline_pilot import item

from .conftest import passed, replies, said

GROWING = "how fast is the commvault pool growing, will it last till christmas"


def compose(*claims):
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def test_the_commvault_pool_is_read_as_commvaults_storage_pools_never_as_a_close_name(ask, fake_ng):
    _message, model = ask(GROWING, [tool_calls(("search_objects", {"query": "commvault pool"})),
                                    compose({"kind": "absence", "result_refs": ["r_1"]}),
                                    compose({"kind": "absence", "result_refs": ["r_1"]})])
    search = replies(model)[0]
    assert search["tool"] == "search_objects"
    assert "near_names" not in search["summary"] and not search["refs_out"].get("object_refs")
    assert search["summary"]["words_read_as"] == [{"read_as": "kind", "platform": "commvault", "kind": "storagepool",
                                                   "label": "Storage Pool", "objects": 4}]
    assert search["empty"]["statement"] == ('NG names no object "commvault pool"; "commvault pool" reads as the kind '
                                            "Storage Pool (storagepool) of Commvault.")
    # the close name was looked for, and withheld once NG counted Commvault's storage pools
    assert set(identity.near_pieces("commvault pool")) <= {one["search"] for one in fake_ng.searched()}
    assert fake_ng.counted() == [{"hw_type": "commvault", "subsystem": "storagepool", "class": "backup"}]


def test_the_answer_read_on_commvaults_storage_pools_stands(ask):
    pools = {"scope": {"platform": "commvault", "kind": "storagepool"}}
    message, _ = ask(GROWING, [tool_calls(("search_objects", {"query": "commvault pool"})),
                               tool_calls(("list_objects", pools)), compose({"kind": "count", "result_refs": ["r_2"]})])
    [count] = passed(message, "count")
    assert count["count"] == 4
    assert "names no object" not in said(message) and not passed(message, "question")


def test_counterexample_a_slip_in_a_real_name_is_still_offered_its_close_name(ask):
    message, model = ask("is COMMVAULT_PRD running out of space", [
        tool_calls(("search_objects", {"query": "COMMVAULT_PRD"})),
        compose({"kind": "absence", "result_refs": ["r_1"]})])
    search = replies(model)[0]
    assert "words_read_as" not in search["summary"]
    assert [one["name"] for one in search["summary"]["near_names"]] == ["COMMVAULT_PROD"]
    assert "COMMVAULT_PROD" in str(passed(message, "question"))


def test_counterexample_a_platform_that_holds_no_object_keeps_the_close_names(ask, fake_ng):
    fake_ng.items.append(item("OpenManaje", "didrac", "system", "serversp"))
    message, model = ask("is OpenManage healthy", [tool_calls(("search_objects", {"query": "OpenManage"})),
                                                   compose({"kind": "absence", "result_refs": ["r_1"]})])
    search = replies(model)[0]
    assert search["summary"]["words_read_as"] == [{"read_as": "platform", "platform": "dellome",
                                                   "label": "Dell OpenManage Enterprise", "objects": 0}]
    assert [one["name"] for one in search["summary"]["near_names"]] == ["OpenManaje"]
    assert "OpenManaje" in str(passed(message, "question"))


def test_words_with_no_close_name_are_never_counted(ask, fake_ng):
    _message, model = ask(GROWING, [tool_calls(("search_objects", {"query": "commvault pools"})),
                                    compose({"kind": "absence", "result_refs": ["r_1"]}),
                                    compose({"kind": "absence", "result_refs": ["r_1"]})])
    search = replies(model)[0]
    assert search["summary"]["words_read_as"] == [{"read_as": "kind", "platform": "commvault", "kind": "storagepool",
                                                   "label": "Storage Pool"}]
    assert "near_names" not in search["summary"] and not fake_ng.counted()

