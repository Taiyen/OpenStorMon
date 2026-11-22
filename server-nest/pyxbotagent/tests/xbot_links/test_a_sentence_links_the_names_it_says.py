"""Every block carries, beside its words (title, sentence, text, question), the names they say of objects NG gave a
page for, so the window draws them as links like a table's names; the words themselves (what the model, the checks and
every text view read) stay as they were. Owner's ask, 5 Oct: in 289 recorded turns 267 text blocks and 51 questions had
no link; the smoke run of the deployed build then found value lines without them too."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.prompt import _assistant_text
from pyxbotagent.compose import links
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.display import named_cell
from pyxbotagent.compose.links import in_app_path, remember_path
from pyxbotagent.compose.pages import Named, claimed, name_links, with_name_links
from pyxbotagent.core import schemas
from pyxbotagent.core.language import text_slots

TODAY = {"kind": "calendar", "calendar": "today"}
APP01_PAGE = "/virtualization/vmware/vm?item_id=vm-app01"


def _course_of_app01(turn, kit, store, ctx):
    """The lab's 'Show CPU of app01 today': the course's sentence stands in a text block above its chart."""
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("Show CPU of app01 today", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_1"], "measure_ref": measure,
                                                   "subject": {"object_refs": ["o_1"], "selection_ref": None},
                                                   "row": {"object_ref": "o_1", "pick": "max"}}]})),
    ])
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    return message, message["blocks"][0]


def test_a_sentence_naming_an_object_ng_gave_a_page_for_carries_that_page_beside_its_unchanged_words(
        turn, kit, store, ctx):
    links.remember_path("vm-app01", APP01_PAGE)  # NG's own word on app01's page, from an earlier answer
    message, text = _course_of_app01(turn, kit, store, ctx)
    assert text["config"]["links"] == [{"text": "app01", "item_id": "vm-app01", "link": APP01_PAGE}]
    assert schemas.errors(message, "message") == []  # the service sends no answer that breaks message.json
    # the words are the claim's own; no path or id reaches what the model, the checks or a text view read
    [claim] = message["claims"]
    assert text["config"]["markdown"] == claim["text"] and "app01" in claim["text"]
    read = [_assistant_text(message), text["fallback_text"], *(said for _path, said in text_slots(message))]
    assert all(APP01_PAGE not in one and "vm-app01" not in one and "](" not in one for one in read)


def test_a_value_card_names_its_object_by_its_page_and_its_sentence_carries_the_same_link(turn, kit, store, ctx):
    links.remember_path("vm-app01", APP01_PAGE)
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("What was the average CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_1"], "measure_ref": measure,
                                                   "subject": {"object_refs": ["o_1"], "selection_ref": None},
                                                   "row": {"object_ref": "o_1"}}]})),
    ])
    [value] = [block for block in message["blocks"] if block["type"] == "value"]
    assert value["config"]["subject"]["link"] == APP01_PAGE and "app01" in value["fallback_text"]
    assert value["config"]["links"] == [{"text": "app01", "item_id": "vm-app01", "link": APP01_PAGE}]
    assert schemas.errors(message, "message") == []
    assert APP01_PAGE not in value["fallback_text"] and APP01_PAGE not in _assistant_text(message)


def test_counterexample_an_object_ng_gave_no_page_leaves_the_sentence_without_links(turn, kit, store, ctx):
    _message, text = _course_of_app01(turn, kit, store, ctx)
    assert "app01" in text["config"]["markdown"] and "links" not in text["config"]


def test_a_question_between_objects_of_one_name_links_none_of_them_and_its_options_stay_buttons(turn, store, ctx,
                                                                                               kit):
    for item_id in ("vm-db01-a", "vm-db01-b"):
        links.remember_path(item_id, f"/virtualization/vm?item_id={item_id}")
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_9"], "measure_ref": measure,
                                                   "subject": {"object_refs": ["o_1"], "selection_ref": None},
                                                   "row": {"object_ref": "o_1"}}]})),
    ])
    [question] = [block for block in message["blocks"] if block["type"] == "question"]
    assert "db01" in question["config"]["question"] and "links" not in question["config"]
    assert all(set(option) == {"id", "label", "hint"} for option in question["config"]["options"])


def test_a_question_links_the_object_its_sentence_names_and_what_is_above_it_never_an_option():
    sentence = "No object is named \"app 01\". Did you mean app01 (VM, under cluster-a)?"
    option = {"id": "1", "label": "app01 · VM · VMware · under cluster-a", "hint": None}
    config = {"question_id": "q_1", "question": sentence, "options": [dict(option)], "allow_free_text": True}
    claim = {"id": "c_1", "kind": "question", "text": sentence, "subject": {"object_refs": ["o_1"]}}
    held = (Named("app01", "vm-app01", APP01_PAGE, "o_1"),
            Named("cluster-a", "p-cluster-a", "/virtualization/vmware/cluster?item_id=p-cluster-a", "o_1", above=True),
            Named("app02", "vm-app02", "/virtualization/vmware/vm?item_id=vm-app02", "o_2"))
    message = {"blocks": [{"id": "b_1", "type": "question", "state": "ready", "claim_ids": ["c_1"], "config": config}]}
    with_name_links(message, Composed(parts=[Part(claim=claim, block="question", config=config, pages=held)]))
    assert config["links"] == [{"text": "app01", "item_id": "vm-app01", "link": APP01_PAGE},
                               {"text": "cluster-a", "item_id": "p-cluster-a", "link": held[1].link}]
    assert config["question"] == sentence and config["options"] == [option]
    schemas.validate(message["blocks"][0]["config"], "message#/$defs/QuestionConfig")


def test_counterexample_an_object_the_block_is_not_about_is_not_linked_by_its_name_alone():
    held = (Named("app02", "vm-app02", "/virtualization/vmware/vm?item_id=vm-app02", "o_2"),)
    config = {"markdown": "CPU of app02 is not read here.", "citations": []}
    message = {"blocks": [{"id": "b_1", "type": "text", "state": "ready", "claim_ids": ["c_1"], "config": config}]}
    claim = {"id": "c_1", "kind": "unavailable", "text": config["markdown"], "subject": {"object_refs": []}}
    with_name_links(message, Composed(parts=[Part(claim=claim, block="text", config=config, pages=held)]))
    assert "links" not in config


def test_the_persons_words_in_the_quotes_of_another_language_are_never_linked_and_the_offer_is():
    pages = {"app01": ("vm-app01", APP01_PAGE), "cluster-a": ("p-cluster-a", "/virtualization/cluster?item_id=c")}
    czech = "Žádný objekt se nejmenuje „app01 old“. Mysleli jste app01 (VM, pod cluster-a)?"
    taken = claimed(czech, pages)
    assert [(czech[start:end], start) for start, end, _name in taken] == [("app01", czech.rindex("app01")),
                                                                          ("cluster-a", czech.index("cluster-a"))]
    for quoted in ("„app01“", "‚app01‘", "»app01«", "«app01»", '"app01"', "“app01”", "‘app01’"):
        assert name_links(f"Nic se nejmenuje {quoted}.", pages) == []


def test_a_name_ng_wrote_with_odd_spaces_still_holds_a_shorter_name_inside_it():
    pages = {"app01": ("vm-app01", APP01_PAGE)}
    for longer, words in (("app01  backup ", "app01 backup has no snapshot; app01 has 2."),
                          ("app01 backup", "app01  backup has no snapshot; app01 has 2.")):
        assert name_links(words, pages, [longer]) == [{"text": "app01", "item_id": "vm-app01", "link": APP01_PAGE},
                                                      {"text": "app01 backup", "item_id": None, "link": None}]


def test_one_rule_keeps_every_link_inside_ng():
    for elsewhere in ("/\t/evil.invalid/vm", "/\n/evil.invalid", "/\r\\evil.invalid", "/\\evil.invalid",
                      "//evil.invalid", "javascript:alert(1)", "https://evil.invalid/vm", " /vm", "/vm\u00a0x", "/vm\u200bx"):
        assert in_app_path(elsewhere) is None, repr(elsewhere)
        assert "link" not in named_cell("app01", link=elsewhere, item_id="vm-app01")
        assert remember_path("vm-x", elsewhere) is False
    page = "/storage/type/3par/pool?item_id=06d235c5b9"
    assert in_app_path(page) == page and named_cell("NL_r6", link=page, item_id="06d235c5b9")["link"] == page
    # a plain space a browser encodes: one NG item id holds one (power/physicalvolume on .40)
    spaced = "/virtualization/power/physicalvolume?item_id=3211000377ce-000000160ECompellent Vol08COMPELNTfcp"
    assert in_app_path(spaced) == spaced


def test_a_shorter_name_inside_a_longer_one_is_never_linked_there():
    pages = {"SIM - compellent": ("dev-1", "/storage/type/compellent/device?item_id=dev-1")}
    # the longer name is another object the conversation knows: it is sent unlinked, so the client finds it first
    said = name_links("Free of SIM - compellent - 2 and of SIM - compellent.", pages, ["SIM - compellent - 2"])
    assert said == [{"text": "SIM - compellent", "item_id": "dev-1", "link": pages["SIM - compellent"][1]},
                    {"text": "SIM - compellent - 2", "item_id": None, "link": None}]
    # a longer name no one knows, a longer token and the person's own quoted words are not the name either
    assert name_links("Free of SIM - compellent - 2.", pages) == []
    assert name_links('No object named "SIM - compellent" was found.', pages) == []
    assert name_links("Free of esxi-01.lab.local.", {"esxi-01": ("h-1", "/virtualization/esxi?item_id=h-1")}) == []


def test_counterexample_a_name_of_two_objects_or_a_page_outside_ng_is_no_link():
    assert name_links("CPU of db01.", {"db01": (None, None)}) == []
    assert name_links("CPU of db01.", {"db01": ("vm-db01-a", None)}) == []
    for elsewhere in ("https://ng.invalid/vm?item_id=vm-db01-a", "//ng.invalid/vm", "/\\ng.invalid/vm",
                      "/\t/evil.invalid/vm", "/\n/evil.invalid", "/\r\\evil.invalid", "vm?item_id=vm-db01-a"):
        assert name_links("CPU of db01.", {"db01": ("vm-db01-a", elsewhere)}) == []
