from __future__ import annotations

from pyxbotagent.compose.base import tools_for_kind


def test_a_map_backs_no_relation_claim_and_a_read_of_relations_does():
    relation_sources = tools_for_kind("relation")
    assert "topology" not in relation_sources
    assert "relations" in relation_sources
    assert "topology" in tools_for_kind("count")
