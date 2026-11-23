"""A name said together with the object it sits under ('brocade01 port 26 [ESXi10_01]') is found among that object's
own children; the object itself is no answer and keeps no ref, and nothing under it wearing the rest is said as that."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools import identity


def _row(item_id: str, label: str, platform: str, kind: str, class_: str = "san") -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": platform, "class": class_, "subsystem": kind}


# NG's label of the switch starts with a space, as it does live
BROCADE = _row("brc-1", " brocade01", "brocade", "switch")
BROCADE_B = _row("brc-2", "brocade01", "brocade", "switch")


def _ports(prefix: str = "p") -> list[dict[str, Any]]:
    return [_row(f"{prefix}-{number}", f"{number} [{end}]", "brocade", "port")
            for number, end in (("6", "compellent_01"), ("16", "ESXi10_02"), ("26", "ESXi10_01"),
                                ("2", "compellent_02"))]


PORTS = _ports()
PORT_26 = PORTS[2]
HOST = _row("esx-1", "ESXi10_01", "vmware", "esxi", "virtualization")
SERVER = _row("srv-1", "srv01", "linux", "server", "os")
NICS = [_row("nic-0", "eth0", "linux", "nic", "os"), _row("nic-1", "eth1", "linux", "nic", "os")]


def _metadata(estate) -> None:
    """NG's words for the kinds: a Linux NIC is labelled 'Network interfaces', never 'nic' in a sentence."""
    ng = estate.ng
    ng.add("GET", "architecture/classes", response=[{"class": "san", "label": "SAN", "active": True},
                                                    {"class": "os", "label": "OS", "active": True}])
    ng.add("GET", "architecture/class/san/hw_types", response=[{"hw_type": "brocade", "label": "Brocade"}])
    ng.add("GET", "architecture/class/os/hw_types", response=[{"hw_type": "linux", "label": "Linux"}])
    ng.add("GET", "architecture/class/san/hw_type/brocade/subsystems",
           response=[{"subsystem": "switch", "label": "Switch"}, {"subsystem": "port", "label": "Ports"}])
    ng.add("GET", "architecture/class/os/hw_type/linux/subsystems",
           response=[{"subsystem": "server", "label": "Server"}, {"subsystem": "nic", "label": "Network interfaces"}])


def _brocade(estate, query: str, *containers: dict[str, Any]) -> None:
    _metadata(estate)
    estate.search(query).contains("brocade01", *(containers or (BROCADE,)))
    for index, one in enumerate(containers or (BROCADE,)):
        estate.children(one["item_id"], *_ports("p" if index == 0 else f"p{index}"))


def _parts_read(estate) -> list[str]:
    return [payload["search"] for method, path, payload in estate.ng.requests
            if method == "GET" and path == "architecture/search" and payload.get("name_op")]


def _held(store, ctx) -> list[str]:
    return sorted(obj.item_id for obj in store.list_object_refs(ctx))


def test_a_port_said_with_its_switch_is_that_port_and_decided(run, estate, store, ctx):
    query = "brocade01 port 26 [ESXi10_01]"
    _brocade(estate, query)
    # the last word is read too: the port itself (nothing under it) and the host of that name are no container
    estate.contains("ESXi10_01", PORT_26, HOST).children("p-26").children("esx-1", _row("vm-1", "vm1", "vmware", "vm"))
    answer = run("search_objects", {"query": query},
                 sentence=f"What's the current traffic on {query}?").answer
    [found] = answer.extras["candidates"]
    assert (found["name"], found["status"], found["parent"]) == ("26 [ESXi10_01]", "determined", "brocade01")
    assert answer.empty is None
    assert answer.summary["matched"] == identity.UNDER_MATCHED
    assert answer.summary["under"] == {"container": "brocade01", "rest": "port 26 [ESXi10_01]"}
    held = store.get_object_ref(ctx, found["ref"])
    assert held.origin.matched_words == ["brocade01", "port 26 [ESXi10_01]"]
    # the switch is where the port was looked for, not an answer: no ref of it
    assert _held(store, ctx) == ["p-26"]
    # a split that found the port looks for no close names
    assert _parts_read(estate) == ["brocade01", "ESXi10_01"]


def test_a_port_number_names_that_port_never_one_whose_number_holds_it(run, estate, store, ctx):
    _brocade(estate, "brocade01 port 6")
    answer = run("search_objects", {"query": "brocade01 port 6"}, sentence="How busy is brocade01 port 6 today?").answer
    [found] = answer.extras["candidates"]
    assert (found["name"], found["status"]) == ("6 [compellent_01]", "determined")
    assert _held(store, ctx) == ["p-6"]


def test_the_switch_said_last_with_a_joining_word_before_it(run, estate):
    _metadata(estate)
    estate.search("port 6 on brocade01").contains("port").contains("brocade01", BROCADE).children("brc-1", *PORTS)
    answer = run("search_objects", {"query": "port 6 on brocade01"}, sentence="Show port 6 on brocade01").answer
    assert [(one["name"], one["status"]) for one in answer.extras["candidates"]] == [("6 [compellent_01]",
                                                                                      "determined")]


def test_an_interface_named_by_the_words_ng_gives_its_kind(run, estate):
    _metadata(estate)
    estate.search("srv01 interface eth0").contains("srv01", SERVER).contains("eth0", NICS[0]).children("srv-1", *NICS)
    estate.children("nic-0")
    answer = run("search_objects", {"query": "srv01 interface eth0"}, sentence="Traffic of srv01 interface eth0").answer
    [found] = answer.extras["candidates"]
    assert (found["name"], found["status"], found["parent"]) == ("eth0", "determined", "srv01")


def test_a_kind_said_with_the_switch_answers_the_switch_and_how_to_list_them(run, estate, store, ctx):
    _brocade(estate, "brocade01 ports")
    estate.contains("ports")
    answer = run("search_objects", {"query": "brocade01 ports"}, sentence="List brocade01 ports").answer
    [found] = answer.extras["candidates"]
    assert (found["name"], found["status"]) == ("brocade01", "determined")
    assert answer.summary["under"] == {"container": "brocade01", "rest": "ports", "kinds": ["Ports"]}
    assert any("list_objects" in note and found["ref"] in note for note in answer.notes)


def test_nothing_under_the_switch_wearing_the_rest_is_that_absence_and_looks_for_nothing_close(run, estate, store,
                                                                                               ctx):
    _brocade(estate, "brocade01 port 99")
    answer = run("search_objects", {"query": "brocade01 port 99"}, sentence="What is brocade01 port 99?").answer
    assert answer.empty is not None and answer.extras["candidates"] == []
    assert answer.summary["under"] == {"container": "brocade01", "rest": "port 99"}
    assert "near_names" not in answer.summary
    assert _parts_read(estate) == ["brocade01"]
    assert _held(store, ctx) == []
    assert store.get_result(ctx, answer.refs_out.result_ref).summary["under"]["container"] == "brocade01"


def test_two_switches_of_one_name_make_the_port_under_each_a_candidate(run, estate, store, ctx):
    _brocade(estate, "brocade01 port 6", BROCADE, BROCADE_B)
    answer = run("search_objects", {"query": "brocade01 port 6"}, sentence="How busy is brocade01 port 6?").answer
    found = answer.extras["candidates"]
    assert [(one["name"], one["status"]) for one in found] == [("6 [compellent_01]", "candidate")] * 2
    assert sorted(store.get_object_ref(ctx, one["ref"]).parent.item_id for one in found) == ["brc-1", "brc-2"]
    assert _held(store, ctx) == ["p-6", "p1-6"]
