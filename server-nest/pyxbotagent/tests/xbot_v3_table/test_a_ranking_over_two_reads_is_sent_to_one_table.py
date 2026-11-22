"""A ranking draft over reads of two measures is sent back to one table with the share computed by code; the
composer would otherwise rank by the first read alone and answer another question."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import LAST_WEEK, call_with
from .test_a_share_of_two_columns_is_ranked_by_code import SCOPE, SHARE, _estate

TOLD = "A ranking draft ranks the rows of one read by one measure"


def _measure(answer: dict[str, Any]) -> str:
    return answer["refs_out"]["measure_refs"][0]["ref"]


def test_two_reads_ranked_as_one_are_sent_to_a_table_and_then_rank_by_the_share(fake_ng, turn):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    refs: dict[str, str] = {}
    asked = lambda: [{"form": "which", "about": [refs["set"]], "quantity": "rollback share"}]  # noqa: E731
    steps = [
        tool_calls(("capabilities", {"scope": SCOPE, "query": "rollback"})),
        call_with("capabilities", lambda answer: (refs.update(m1=_measure(answer)),
                                                  {"scope": SCOPE, "query": "commit"})[1]),
        call_with("read_metrics", lambda answer: (refs.update(m2=_measure(answer)), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m1"], "period": LAST_WEEK,
            "ordering": {"direction": "desc", "limit": 20}})[1]),
        call_with("read_metrics", lambda answer: (refs.update(set=answer["refs_out"]["selection_ref"],
                                                              first=answer["refs_out"]["result_ref"]), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m2"], "period": LAST_WEEK})[1]),
        # as on .40: both reads handed to one ranking, the share asked of the composer in words
        call_with("compose_answer", lambda answer: (refs.update(second=answer["refs_out"]["result_ref"]), {
            "claims": [{"kind": "ranking", "result_refs": [refs["first"], refs["second"]],
                        "note": "rank by rollbacks as a share of rollbacks and commits"}],
            "asked": asked(), "language": "en"})[1]),
        lambda request: tool_calls(("read_table", {
            "selection_ref": refs["set"], "columns": [[refs["m1"]], [refs["m2"]]], "period": LAST_WEEK,
            "values": "avg", "derived": SHARE, "order_by": {"column": "derived_2", "direction": "desc", "limit": 13}})),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 13}],
            "asked": asked(), "language": "en"}),
    ]
    message, _model = turn("which postgres databases rolled back the largest share of their transactions in the last week?", steps)
    told = [step for step in message["trace"] if step["tool"] == "compose_answer" and TOLD in step["summary"]]
    assert len(told) == 1 and "Rollbacks" in told[0]["summary"] and "Commits" in told[0]["summary"], message["trace"]
    replies = [json.loads(one["content"]) for one in _model.requests[-1]["messages"] if one["role"] == "tool"]
    suggested = next(reply["error"]["detail"]["suggested_call"] for reply in replies
                     if "suggested_call" in (reply.get("error") or {}).get("detail", {}))
    assert suggested["tool"] == "read_table" and suggested["arguments"]["columns"] == [[refs["m1"]], [refs["m2"]]]
    assert suggested["arguments"]["selection_ref"] == refs["set"] and suggested["arguments"]["period"] == LAST_WEEK
    ranking = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert ranking and ranking[0]["verification"]["passed"], message["claims"]
    text = ranking[0]["text"]
    assert text.index("config_store") < text.index("experiments") < text.index("payments")


def test_a_bad_form_and_a_ranking_over_two_reads_are_told_in_one_refusal(fake_ng, turn):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    refs: dict[str, str] = {}
    steps = [
        tool_calls(("capabilities", {"scope": SCOPE, "query": "rollback"})),
        call_with("capabilities", lambda answer: (refs.update(m1=_measure(answer)),
                                                  {"scope": SCOPE, "query": "commit"})[1]),
        call_with("read_metrics", lambda answer: (refs.update(m2=_measure(answer)), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m1"], "period": LAST_WEEK,
            "ordering": {"direction": "desc", "limit": 20}})[1]),
        call_with("read_metrics", lambda answer: (refs.update(set=answer["refs_out"]["selection_ref"],
                                                              first=answer["refs_out"]["result_ref"]), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m2"], "period": LAST_WEEK})[1]),
        # a form outside the list and both reads in one ranking, told together
        call_with("compose_answer", lambda answer: (refs.update(second=answer["refs_out"]["result_ref"]), {
            "claims": [{"kind": "ranking", "result_refs": [refs["first"], refs["second"]]}],
            "asked": [{"form": "table", "about": [refs["set"]], "quantity": "rollback share"}],
            "language": "en"})[1]),
        lambda request: tool_calls(("read_table", {
            "selection_ref": refs["set"], "columns": [[refs["m1"]], [refs["m2"]]], "period": LAST_WEEK,
            "values": "avg", "derived": SHARE, "order_by": {"column": "derived_2", "direction": "desc", "limit": 13}})),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 13}],
            "asked": [{"form": "which", "about": [refs["set"]], "quantity": "rollback share"}], "language": "en"}),
    ]
    message, model = turn("which postgres databases rolled back the largest share of their transactions in the last week?", steps)
    refused = [step for step in message["trace"] if step["tool"] == "compose_answer" and step.get("refusal_code")]
    assert len(refused) == 1, message["trace"]
    replies = [json.loads(one["content"]) for one in model.requests[-1]["messages"] if one["role"] == "tool"]
    told = next(reply["error"]["detail"] for reply in replies if "suggested_call" in
                (reply.get("error") or {}).get("detail", {}))
    assert any("asked/0/form" in one for one in told["errors"]) and any(TOLD in one for one in told["errors"]), told
    ranking = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert ranking and ranking[0]["verification"]["passed"], message["claims"]
