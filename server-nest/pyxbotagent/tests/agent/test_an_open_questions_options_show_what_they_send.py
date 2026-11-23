"""F21 (factory navigation round, 11 Oct): "how do reports work?" asked "Which feature? 1) Reporter;
2) Historical Reporting; 3) Users" with each page's file as the option's value; the next turn's state showed the
labels only, so a model reading it could never send the page picked. An option shows what it sends beside its label:
its ref, or a value that is not just its label."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.agent.prompt import _question_line


def _record(options):
    claim = {"why": "other", "question": "Which feature do you mean?", "options": options}
    return SimpleNamespace(question_id="q_1", claim=claim)


def test_a_value_option_shows_its_value_and_a_ref_option_its_ref():
    line = _question_line(_record([
        {"id": 1, "label": "Reporter", "value": "pages/reporter.md"},
        {"id": 2, "label": "Historical Reporting", "value": "pages/historical-reporting.md"},
        {"id": 3, "label": "vm01", "object_ref": "o_4", "value": "o_4"}]))
    assert line == ("q_1 (other): Which feature do you mean? 1) Reporter = pages/reporter.md; "
                    "2) Historical Reporting = pages/historical-reporting.md; 3) vm01 = o_4")


def test_a_value_that_is_its_label_is_not_said_twice():
    line = _question_line(_record([{"id": 1, "label": "SAN All", "value": "SAN All"}, {"id": 2, "label": "Users"}]))
    assert line.endswith("1) SAN All; 2) Users")
