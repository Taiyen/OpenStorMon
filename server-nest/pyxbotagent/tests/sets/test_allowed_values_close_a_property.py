"""A word outside a property's allowed_values is refused with the values it can hold; an open property has no list."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.errors import Refusal
from pyxbotagent.testing import FakeNg, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, sets

PROPS = "architecture/class/tape/hw_type/ibmts4500/subsystem/drive/properties"
OPERATION = {"property_name": "operation", "label": "Operation", "type": "string",
             "allowed_values": [{"value": "0", "meaning": "not online"}, {"value": "1", "meaning": "idle"},
                                {"value": "2", "meaning": "reading"}]}
SERIAL = {"property_name": "serial", "label": "Serial", "type": "string", "allowed_values": None}
CONFIG = {"d-1": {"item_id": "d-1", "hw_type": "ibmts4500", "subsystem": "drive"}}


@pytest.fixture
def tctx(ctx, clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": "tape", "label": "Tape", "active": True}])
    ng.add("GET", "architecture/class/tape/hw_types", response=[{"hw_type": "ibmts4500", "label": "TS4500"}])
    ng.add("GET", PROPS, params={"typed": "true"}, response=[OPERATION, SERIAL])
    held = tool_ctx(call=ctx, sentence="drives whose operation is spinning", catalog=StaticCatalog(), clock=clock)
    identity.ng_metadata(held, ng).view.properties("ibmts4500", "drive")  # held, as after capabilities
    yield held
    identity.use_metadata_cache(None)


def test_a_word_outside_the_values_ng_closes_a_property_to_is_refused_with_them(tctx):
    cond = {"key": "operation", "op": "eq", "value": "spinning"}
    vocabulary = sets._vocabulary(tctx, None, cond, CONFIG, None)
    assert vocabulary == ["0", "not online", "1", "idle", "2", "reading"]
    with pytest.raises(Refusal) as refused:
        sets.refuse_outside_vocabulary(cond, ["spinning"], vocabulary, "operation", [])
    assert refused.value.code == "unknown_scope_value" and refused.value.detail["not_a_value"] == ["spinning"]
    # counterpart: a value's meaning is a word of the list too
    sets.refuse_outside_vocabulary(cond, ["Not online"], vocabulary, "operation", [])


def test_a_property_ng_leaves_open_has_no_list(tctx):
    assert sets._vocabulary(tctx, None, {"key": "serial", "op": "eq", "value": "X1"}, CONFIG, None) is None


def test_without_the_definitions_at_hand_there_is_no_list(ctx, clock):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    try:
        cold = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
        assert sets._vocabulary(cold, None, {"key": "operation", "op": "eq", "value": "x"}, CONFIG, None) is None
    finally:
        identity.use_metadata_cache(None)
