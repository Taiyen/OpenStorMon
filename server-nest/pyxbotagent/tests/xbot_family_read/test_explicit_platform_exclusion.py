"""NOT uses an exclusion over the complete source, not an enumerated complement."""

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import compose_over_last, counted, rows, tool_answers, send_again, badges


def test_not_windows_keeps_solaris_and_both_its_kinds(real_turn, estate, fake_ng):
    estate.agent_list().every_kind()
    members = [row for platform, kind in [("linux", "server"), ("as400", "server"), ("windows", "server"),
                                          ("solaris", "cdom"), ("solaris", "osagent")]
               for row in rows(platform, kind)]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [row["item_id"] for row in members],
               "typed": True, "properties": []}, response=members)
    message, model = real_turn("how many OS Agent servers are not Windows servers?", [
        tool_calls(("list_objects", {"scope": {"kind": "server", "platforms": ["linux", "as400", "windows"]}})),
        tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [
            {"axis": "column", "key": "platform", "op": "neq", "value": "windows"}]})),
        compose_over_last(),
        send_again,
    ])
    [narrowed] = tool_answers(model, "narrow_selection")
    assert narrowed["summary"]["kept"] == 52
    assert narrowed["summary"]["dropped"] == 3
    assert narrowed["summary"]["undecided"] == 0
    assert any(text.startswith("52 objects") for text in counted(message))
    assert not badges(message), badges(message)
