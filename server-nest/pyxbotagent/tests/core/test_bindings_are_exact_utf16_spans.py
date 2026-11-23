"""A binding is an exact span of the message, measured in UTF-16 code units the way a browser measures a string."""

from __future__ import annotations

import pytest

from pyxbotagent.core.ask import Binding
from pyxbotagent.core.bindings import check_bindings, is_well_formed, utf16_len, utf16_slice
from pyxbotagent.core.errors import BindingRefused

# shared with the Nest tests; the rocket and double-struck A are two UTF-16 units each
MESSAGE = "show 🚀 𝔸pp cpu app-prod"


def binding(start: int, end: int, text: str = "app-prod", item_id: str = "k8s-ns-app-prod-c2") -> Binding:
    return Binding.model_validate({"type": "object", "range": {"start": start, "end": end}, "text": text,
                                   "target": {"item_id": item_id, "platform": None, "kind": None}})


def reason_of(message: str, bindings: list[Binding]) -> str:
    try:
        check_bindings(message, bindings)
    except BindingRefused as exc:
        assert exc.code == "invalid_binding" and exc.status == 400
        return exc.detail["reason"]
    return "ok"


def detail_of(message: str, bindings: list[Binding]) -> dict:
    with pytest.raises(BindingRefused) as refused:
        check_bindings(message, bindings)
    return refused.value.detail


def test_the_message_is_measured_as_the_browser_measures_it():
    assert len(MESSAGE) == 23 and utf16_len(MESSAGE) == 25
    assert utf16_slice(MESSAGE, 17, 25) == "app-prod"
    # the Python index of the same name reads something else in UTF-16
    assert MESSAGE[15:23] == "app-prod" and utf16_slice(MESSAGE, 15, 23) != "app-prod"


@pytest.mark.parametrize("start, end, reason", [
    (17, 25, "ok"),
    (15, 23, "text_mismatch"),   # the Python index of the name
    (16, 24, "text_mismatch"),   # one unit off
    (6, 8, "split_surrogate"),   # starts inside the rocket
])
def test_four_bindings_over_one_message_give_the_reasons_the_nest_gives(start, end, reason):
    assert reason_of(MESSAGE, [binding(start, end)]) == reason


def test_a_span_that_ends_inside_a_pair_is_a_split_surrogate_too():
    assert reason_of(MESSAGE, [binding(5, 6, "🚀")]) == "split_surrogate"
    assert reason_of(MESSAGE, [binding(5, 7, "🚀")]) == "ok"


def test_the_detail_names_the_binding_by_its_index_and_item():
    detail = detail_of(MESSAGE, [binding(0, 4, "show", item_id="vm-show"), binding(17, 25, "app-prox",
                                                                                 item_id="vm-other")])
    assert detail == {"index": 1, "reason": "text_mismatch", "item_id": "vm-other"}


def test_a_lone_surrogate_is_not_a_well_formed_message():
    assert is_well_formed(MESSAGE) and is_well_formed("")
    assert not is_well_formed("show \ud83d cpu")
    assert not is_well_formed("tail \udc00")


def test_a_span_outside_the_message_is_out_of_range():
    assert reason_of(MESSAGE, [binding(20, 26, "prod")]) == "out_of_range"
    assert reason_of(MESSAGE, [binding(17, 17, "a")]) == "out_of_range"  # an empty span binds nothing
    assert reason_of(MESSAGE, [binding(17, 25)]) == "ok"


def test_overlapping_bindings_are_refused_and_touching_ones_are_not():
    message = "app-prod app-staging"
    first, second = binding(0, 8), binding(9, 20, "app-staging", item_id="k8s-ns-app-staging-c1")
    assert reason_of(message, [first, second]) == "ok"
    glued = "app-prodapp-staging"
    touching = [binding(0, 8), binding(8, 19, "app-staging", item_id="k8s-ns-app-staging-c1")]
    assert reason_of(glued, touching) == "ok"
    overlapping = [binding(0, 8), binding(4, 12, "prod app", item_id="k8s-other")]
    assert detail_of(message, overlapping) == {"index": 1, "reason": "overlap", "item_id": "k8s-other"}


def test_bindings_out_of_order_are_refused_as_overlapping():
    message = "app-prod app-staging"
    later_first = [binding(9, 20, "app-staging", item_id="k8s-ns-app-staging-c1"), binding(0, 8)]
    assert reason_of(message, later_first) == "overlap"


def test_two_bindings_on_the_same_span_are_a_duplicate_range():
    message = "show cpu app-prod"
    same = [binding(9, 17), binding(9, 17, item_id="k8s-ns-app-prod-c1")]
    assert detail_of(message, same) == {"index": 1, "reason": "duplicate_range", "item_id": "k8s-ns-app-prod-c1"}


def test_counterexample_one_object_bound_at_two_mentions_is_allowed():
    message = "app-prod vs app-prod"
    assert reason_of(message, [binding(0, 8), binding(12, 20)]) == "ok"


def test_a_binding_of_blanks_is_refused():
    message = "show cpu   app-prod"
    assert reason_of(message, [binding(8, 11, "   ")]) == "blank"


def test_a_binding_in_an_empty_message_is_refused_as_such():
    assert detail_of("", [binding(0, 8)]) == {"index": 0, "reason": "empty_message", "item_id": "k8s-ns-app-prod-c2"}
    assert reason_of("   ", [binding(0, 3, "   ")]) == "empty_message"


def test_counterexample_no_bindings_check_nothing():
    check_bindings("", [])
    check_bindings(MESSAGE, [])


def test_the_sentence_for_the_person_names_the_selection_and_never_an_id():
    with pytest.raises(BindingRefused) as refused:
        check_bindings(MESSAGE, [binding(16, 24)])
    said = refused.value.message
    assert "'app-prod'" in said and "k8s-ns" not in said


def _ask_body(**extra) -> dict:
    from pyxbotagent.testing import ask_request

    body = ask_request("show cpu app-prod").to_json()
    body.pop("bindings", None)
    body.update(extra)
    return body


def test_bindings_are_optional_in_the_ask_so_an_older_nest_still_passes():
    from pyxbotagent.core import schemas

    assert not schemas.errors(_ask_body(), "ask-request")
    assert not schemas.errors(_ask_body(bindings=None), "ask-request")
    one = {"type": "object", "range": {"start": 9, "end": 17}, "text": "app-prod",
           "target": {"item_id": "k8s-ns-app-prod-c1", "platform": "kubernetes", "kind": "namespace"}}
    assert not schemas.errors(_ask_body(bindings=[one]), "ask-request")


@pytest.mark.parametrize("change", [
    lambda one: one.update(confirmed=True),                                  # the client cannot confirm anything
    lambda one: one["target"].update(ref="o_1"),                             # nor name a ref
    lambda one: one.update(text=""),
    lambda one: one.update(text="x" * 201),
    lambda one: one["range"].update(end=2001),
    lambda one: one["range"].update(start=-1),
    lambda one: one.update(type="measure"),
])
def test_counterexample_a_binding_outside_its_shape_is_refused_by_the_schema_and_the_model(change):
    from pyxbotagent.core import schemas
    from pyxbotagent.core.ask import AskRequest

    one = {"type": "object", "range": {"start": 9, "end": 17}, "text": "app-prod",
           "target": {"item_id": "k8s-ns-app-prod-c1", "platform": None, "kind": None}}
    change(one)
    body = _ask_body(bindings=[one])
    assert schemas.errors(body, "ask-request")
    with pytest.raises(ValueError):
        AskRequest.model_validate(body)


def test_counterexample_more_than_sixteen_bindings_are_refused():
    from pyxbotagent.core import schemas

    many = [{"type": "object", "range": {"start": i, "end": i + 1}, "text": "a",
             "target": {"item_id": f"vm-{i}", "platform": None, "kind": None}} for i in range(17)]
    assert schemas.errors(_ask_body(bindings=many), "ask-request")
