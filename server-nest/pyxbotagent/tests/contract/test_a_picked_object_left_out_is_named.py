"""An object picked in the editor that nothing shown was read for is a gap said by its name when the restated ask names
no object at all; an ask that names objects says which ones the sentence is about, so a pick it leaves out stays
unsaid ("not of app-prod"). A row that is the pick, or sits under it, was read for it."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.compose.asked import SAID_UNNAMED, ScopeWord, coverage_gaps, gap_badges
from pyxbotagent.core.refs import GrainCount, ObjectRef, Order, Origin, Recipe, Selection, SelectionOrigin, Subject
from pyxbotagent.testing import MemoryStore, StaticCatalog

from .conftest import World

PICKED = "Nothing here was read for SIM - eseries."


def _device(world, how: str, candidates: int = 1) -> ObjectRef:
    made = ObjectRef(ref=world.store.allocate_ref(world.ctx, "o"), item_id="eseries-1", class_="storage",
                     platform="eseries", kind="device", name="SIM - eseries", verified_by="access_check",
                     verified_at=world.clock(), status="confirmed", candidates_found=candidates,
                     origin=Origin(turn_seq=1, how=how, phrase="SIM - eseries"))
    world.store.put_object_ref(world.ctx, made)
    return made


def _listing(world, tool: str, args: dict[str, Any], rows: list[dict[str, Any]]) -> tuple[str, str]:
    """A listing and its set, as the set tools keep them."""
    ids = [row["item_id"] for row in rows]
    ref = world.store.allocate_ref(world.ctx, "s")
    result = world.result(tool, {"rows": rows}, args=args, subject=Subject(selection_ref=ref), rows=len(rows))
    world.store.put_selection(world.ctx, Selection(
        ref=ref, recipe=Recipe(tool=tool, args=args), item_ids=ids,
        grains=[GrainCount(platform=rows[0]["platform"], kind=rows[0]["kind"], count=len(ids))],
        order=Order(label="as NG listed them"), complete=True, total_count=len(ids),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result.ref, created_at=world.clock()))
    return result.ref, ref


def _volumes(world, platform: str = "compellent", **row: Any) -> tuple[str, str]:
    """The volumes of a platform read by the platform alone: the listing and its set."""
    rows = [{"item_id": f"{platform}-vol-{n}", "name": f"Volume {n}", "platform": platform, "kind": "volume",
             "class": "storage", **row} for n in range(3)]
    return _listing(world, "list_objects", {"scope": {"kind": "volume", "platform": platform}}, rows)


def _answer(clock, ctx, how: str, asked: Any, *, shown: Any = _volumes,
            candidates: int = 1) -> tuple[list[Any], list[str]]:
    """The gaps and the badges of an answer that lists what `shown` reads beside the device, in a new thread."""
    store = MemoryStore(clock=clock)
    store.open_thread(ctx)
    world = World(store, ctx, clock)
    _device(world, how, candidates)
    listing, held = shown(world)
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names())
    env.asked = asked(world, held) if callable(asked) else asked
    composed = compose_answer([{"kind": "count", "result_refs": [listing]}], env)
    assert composed.verified == 1 and not composed.failed
    gaps = coverage_gaps(composed, env)
    return gaps, [one["text"] for one in gap_badges(gaps)]


def test_a_pick_no_part_answers_is_said_by_its_name_only_under_an_ask_about_no_object(clock, ctx):
    for asked in ([{"form": "which", "about": []}], lambda world, held: [{"form": "which", "about": [held]}]):
        gaps, badges = _answer(clock, ctx, "composer_pick", asked)
        assert [(gap.form, gap.said) for gap in gaps] == [("picked", PICKED)]
        assert gaps[0].told.startswith("o_1 (SIM - eseries) was picked in the editor for this sentence")
        assert badges == [PICKED]
    # an ask naming another object, or none at all, leaves the pick to the sentence ("not of app-prod")
    for asked in (None, lambda world, held: [{"form": "value", "about": [world.obj("app-staging", "vm-2").ref]}]):
        gaps, badges = _answer(clock, ctx, "composer_pick", asked)
        assert not [gap for gap in gaps if gap.form == "picked"] and PICKED not in badges
    gaps, _badges = _answer(clock, ctx, "named", None)
    assert [(gap.form, gap.said) for gap in gaps] == [("named", "SIM - eseries was found but not answered")]


def test_the_picks_name_replaces_the_unnamed_contents_sentence(clock, ctx):
    gaps, badges = _answer(clock, ctx, "composer_pick", [{"form": "contents", "about": []}])
    # the model is still told both; the person reads the object by its name, never the unnamed sentence
    assert {gap.said for gap in gaps} == {SAID_UNNAMED["contents"], PICKED}
    assert badges == [PICKED]


def test_a_pick_a_shown_row_is_or_sits_under_was_read_for(clock, ctx):
    asked = [{"form": "which", "about": []}]
    for shown in (lambda world: _volumes(world, "eseries", parent="SIM - eseries"),
                  lambda world: _volumes(world, "eseries", parent="SIM - eseries x", parent_id="eseries-1"),
                  lambda world: _listing(world, "list_objects", {"scope": {"kind": "device", "platform": "eseries"}},
                                         [{"item_id": "eseries-1", "name": "SIM - eseries", "platform": "eseries",
                                           "kind": "device"}])):
        gaps, badges = _answer(clock, ctx, "composer_pick", asked, shown=shown)
        assert gaps == [] and badges == []
    # a name alone on another platform is no parent of it
    gaps, _badges = _answer(clock, ctx, "composer_pick", asked,
                            shown=lambda world: _volumes(world, parent="SIM - eseries"))
    assert [(gap.form, gap.said) for gap in gaps] == [("picked", PICKED)]


def test_an_unnamed_contents_sentence_about_a_held_set_stays_beside_the_pick(clock, ctx):
    def group(world, held):
        rows = [{"item_id": f"vm-{n}", "name": f"vm{n}", "platform": "vmware", "kind": "vm"} for n in range(2)]
        _result, ref = _listing(world, "custom_groups", {"op": "members", "group": "Prod"}, rows)
        return [{"form": "contents", "about": [ref]}, {"form": "which", "about": [held]}]
    _gaps, badges = _answer(clock, ctx, "composer_pick", group)
    assert badges == [SAID_UNNAMED["contents"], PICKED]


def test_a_parent_of_the_same_name_is_the_picks_only_by_its_id(clock, ctx):
    asked = [{"form": "which", "about": []}]
    other = {"text": "SIM - eseries", "item_id": "eseries-2", "link_only": True}
    # two objects wear the name: rows under the other one, or under the name alone, were not read for the pick
    for row in ({"parent": "SIM - eseries", "parent_cell": other}, {"parent": "SIM - eseries"},
                {"parent": "SIM - eseries", "parent_id": "eseries-2"}):
        gaps, _badges = _answer(clock, ctx, "composer_pick", asked, candidates=2,
                                shown=lambda world, row=row: _volumes(world, "eseries", **row))
        assert [(gap.form, gap.said) for gap in gaps] == [("picked", PICKED)], row
    gaps, _badges = _answer(clock, ctx, "composer_pick", asked, candidates=2,
                            shown=lambda world: _volumes(world, "eseries", parent="SIM - eseries",
                                                         parent_cell={**other, "item_id": "eseries-1"}))
    assert gaps == []


def test_volumes_listed_under_the_asked_device_through_a_union_are_its_inventory(clock, ctx):
    store = MemoryStore(clock=clock)
    store.open_thread(ctx)
    world = World(store, ctx, clock)
    device = _device(world, "named")
    other = _device(world, "listed")
    store.put_object_ref(ctx, other.model_copy(update={"item_id": "eseries-2", "name": "SIM - eseries - 2"}))
    compellent = ScopeWord(word="compellent", as_="platform", label="Dell Compellent", class_="storage",
                           platforms=("compellent",))

    def held(tool: str, args: dict[str, Any], ids: list[str], derived: list[str] = ()) -> tuple[str, str]:
        result, ref = _listing(world, tool, args, [
            {"item_id": one, "name": one, "platform": "compellent" if one.startswith("cml") else "eseries",
             "kind": "volume"} for one in ids])
        if derived:
            kept = store.get_selection(ctx, ref)
            store.put_selection(ctx, kept.model_copy(update={"origin": kept.origin.model_copy(
                update={"derived_from": list(derived)})}))
        return result, ref

    def inventory_said(ref: str, named: list[ScopeWord] = ()) -> list[str]:
        env = ComposeEnv(ctx=ctx, store=store, ng=world.ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=set(world.fresh), names=world.names())
        env.asked = [{"form": "which", "about": [device.ref], "evidence": "inventory",
                      "quantity": "storage volumes of SIM - eseries and of the Compellent platform"}]
        env.named = list(named)
        composed = compose_answer([{"kind": "count", "result_refs": [ref]}], env)
        return [gap.said for gap in coverage_gaps(composed, env)]

    def union(a: str, b: str, ids: list[str], op: str = "union") -> str:
        return held("combine_selections", {"op": op, "a": a, "b": b}, ids, [a, b])

    _r1, under = held("list_objects", {"scope": {"kind": "volume", "container_ref": device.ref}}, ["es-1", "es-2"])
    _r2, platform = held("list_objects", {"scope": {"kind": "volume", "platform": "compellent"}}, ["cml-1"])
    joined, both = union(under, platform, ["es-1", "es-2", "cml-1"])
    table, _whole = held("read_table", {"selection_ref": both, "columns": []}, ["es-1", "es-2", "cml-1"], [both])
    # the .40 sentence: SIM - eseries and Compellent, the platform it names
    assert inventory_said(joined, [compellent]) == [] and inventory_said(table, [compellent]) == []
    missing = "The requested object inventory is not shown in this answer."
    _r3, theirs = held("list_objects", {"scope": {"kind": "volume", "container_ref": other.ref}}, ["e2-1", "e2-2"])
    _r4, every = held("list_objects", {"scope": {"kind": "volume", "platform": "eseries"}}, ["es-1", "es-2", "es-3"])
    # with another device's volumes, with a platform the sentence does not name, or what is left without them
    for ref in (union(under, theirs, ["es-1", "es-2", "e2-1", "e2-2"])[0], joined,
                union(every, under, ["es-3"], "subtract")[0]):
        assert missing in inventory_said(ref), ref
