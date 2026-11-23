"""Children XorMon links to their parents only on its maps are read from those maps; maps that differ are asked about."""

from __future__ import annotations

from .relworld import RelWorld

SERVER_MAP = {"type": "server-switch-topology", "label": "SAN Switch - Server"}
ALL_MAP = {"type": "san-overview", "label": "SAN All"}
SWITCHES = {"platform": "sanbrcd", "kind": "switch"}


def _fabric(server_paths: list[tuple[str, str]], all_paths: list[tuple[str, str]]) -> RelWorld:
    """Two switches whose hosts XorMon relates to nothing; its SAN maps draw which host hangs off which switch."""
    world = RelWorld({"sanbrcd": "Brocade", "linux": "OS Agent"},
                     {("sanbrcd", "switch"): "Switch", ("linux", "server"): "Server"})
    world.obj("sw-1", "san-a-dc1-01", "sanbrcd", "switch", "san")
    world.obj("sw-2", "san-a-dc1-02", "sanbrcd", "switch", "san")
    for name in ("srv-1", "srv-2", "srv-3"):
        world.obj(name, f"db-host-{name[-1]}", "linux", "server", "server")
    world.map_types[("san", "sanbrcd")] = [SERVER_MAP, ALL_MAP]

    def drawn(paths: list[tuple[str, str]]) -> list[dict[str, str]]:
        return [{"Switch": world.objects[switch]["label"], "Switch ID": switch,
                 "Server": world.objects[server]["label"], "Server ID": server} for switch, server in paths]

    world.map_rows[SERVER_MAP["type"]] = drawn(server_paths)
    world.map_rows[ALL_MAP["type"]] = drawn(all_paths)
    return world


PATHS = [("sw-1", "srv-1"), ("sw-1", "srv-2"), ("sw-2", "srv-3")]


def test_hosts_per_switch_come_from_the_maps_that_link_the_same_hosts(related, drafted):
    world = _fabric(PATHS, PATHS)
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"},
                      sentence="how many hosts hang off each switch")

    assert outcome.ok, outcome.to_json()
    assert [(row["name"], row["children"]) for row in outcome.answer.rows] == [("san-a-dc1-01", 2),
                                                                                ("san-a-dc1-02", 1)]
    assert outcome.answer.summary["related"]["via"]["maps"] == [SERVER_MAP, ALL_MAP]
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert ("The Servers were read from XorMon's maps SAN Switch - Server and SAN All, which link them to each Switch."
            in claim["text"]), claim["text"]


def test_maps_that_link_a_switch_to_different_hosts_are_asked_about(related):
    world = _fabric(PATHS, PATHS + [("sw-2", "srv-1")])
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"})

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "ambiguous_subject", outcome.to_json()
    assert refusal.detail["why"] == "kind_on_several_maps"
    assert [one["label"] for one in refusal.detail["types"]] == [SERVER_MAP["label"], ALL_MAP["label"]]


def test_after_the_pick_the_map_the_sentence_names_answers(related):
    world = _fabric(PATHS, PATHS + [("sw-2", "srv-1")])
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"},
                      sentence=f"how many hosts hang off each switch\n{ALL_MAP['label']}")

    assert outcome.ok, outcome.to_json()
    assert [(row["name"], row["children"]) for row in outcome.answer.rows] == [("san-a-dc1-01", 2),
                                                                                ("san-a-dc1-02", 2)]
    assert outcome.answer.summary["related"]["via"]["maps"] == [ALL_MAP]


def test_children_ng_relates_are_never_looked_for_on_the_maps(related):
    world = _fabric(PATHS, PATHS)
    world.relate("sw-1", "srv-3")
    outcome = related(world, {"parent": {"scope": SWITCHES}, "child_kind": "server", "statistic": "count"})

    assert [(row["name"], row["children"]) for row in outcome.answer.rows] == [("san-a-dc1-01", 1),
                                                                                ("san-a-dc1-02", 0)]
    assert outcome.answer.summary["related"]["via"] == {"how": "relations"}
    assert world.reads("exporter/topology") == []
