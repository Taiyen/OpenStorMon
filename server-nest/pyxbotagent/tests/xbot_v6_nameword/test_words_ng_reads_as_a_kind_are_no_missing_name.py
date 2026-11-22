"""A phrase NG reads as a platform or a kind is not the name of an object: the empty name search on it neither replaces
the answer read on that kind (R-SUBJECT) nor is said as NG having none of them. The .40 turns replayed: network-1293
(613da753, 'access point' searched, then FortiGate's FortiAP read) and power-os-1560 (f9025776, 'Dell' searched within
ESXi). A name NG does not know still ends the answer with 'No object named'."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import passed, replies, said

ACCESS_POINT = "which access point has the most radio retries"
PERIOD = {"kind": "question", "result_refs": [], "question": {
    "text": "Which period would you like to check for radio retries?",
    "options": [{"value": "today"}, {"value": "this_week"}, {"value": "last_week"}, {"value": "this_month"}],
    "why": "missing_period", "allow_free_text": True}}
R_SUBJECT = "R-SUBJECT: reads of other objects cannot replace an explicit name not found by NG"


def compose(*claims, **more):
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en", **more}))


def access_points(*drafts):
    """The calls of turn 613da753 up to its answer, which the drafts give."""
    return [tool_calls(("platforms", {"query": "access point"})),
            tool_calls(("search_objects", {"query": "access point"})),
            tool_calls(("list_objects", {"scope": {"class": "lan", "kind": "accesspoint"}})),
            tool_calls(("list_objects", {"scope": {"class": "lan", "kind": "managedap"}})),
            tool_calls(("capabilities", {"scope": {"class": "lan", "kind": "managedap"}, "query": "radio retries"})),
            compose(*drafts)]


def test_the_period_asked_over_the_access_points_read_stands(ask):
    message, model = ask(ACCESS_POINT, access_points(PERIOD))
    told = replies(model)
    assert told[2]["error"]["code"] == "unknown_scope_value"
    assert told[3]["summary"]["by_kind"] == {"managedap": 3}
    assert [one["kind"] for one in message["claims"]] == ["question"]
    assert passed(message, "question")
    assert "No object named" not in said(message)
    assert R_SUBJECT not in str(message)


def test_a_count_of_the_access_points_read_stands(ask):
    message, _ = ask(ACCESS_POINT, access_points({"kind": "count", "result_refs": ["r_2"]}))
    [count] = passed(message, "count")
    assert count["count"] == 3
    assert "No object named" not in said(message)


def test_counterexample_an_access_point_ng_does_not_know_is_still_missing(ask):
    message, _ = ask("how many radio retries does AP-DC1-09 have", [
        tool_calls(("search_objects", {"query": "AP-DC1-09"})),
        tool_calls(("list_objects", {"scope": {"class": "lan", "kind": "managedap"}})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    assert not passed(message, "count")
    [absence] = passed(message, "absence")
    assert absence["text"].startswith('No object named "AP-DC1-09"')


DELL = ("We have a Dell with 12 cores, 256 GB RAM and about ten VMs and some of them feel slow. Where can I see host "
        "and guest CPU and memory together, and which guests are above 70%?")
HOST = {"kind": "question", "result_refs": [], "question": {
    "text": "You mentioned a Dell with 12 cores and 256 GB RAM. I found esxi-02.production.lab.local with 40 cores "
            "and 256 GiB memory, which has 10 VMs. Is this the host you're asking about?",
    "options": [{"object_ref": "o_2", "label": "esxi-02.production.lab.local"}], "why": "ambiguous_object",
    "allow_free_text": True}}
ASKED = [{"form": "which", "about": ["o_2"], "quantity": "host CPU and memory with guest CPU and memory above 70%",
          "evidence": None}]


def dell(fake_ng):
    """The calls of turn f9025776 that read objects, up to its two answers."""
    fake_ng.children("esxi-02.production.lab.local", "vm")
    return [tool_calls(("search_objects", {"query": "Dell", "scope": {"kind": "esxi"}})),
            tool_calls(("list_objects", {"scope": {"kind": "esxi"}})),
            tool_calls(("read_properties", {"subject": {"object_refs": ["o_1", "o_2", "o_3"]},
                                            "properties": ["hw_numCpuCores", "host_memorySize_gb"]})),
            tool_calls(("relations", {"object_ref": "o_2", "direction": "children", "kind": "vm"})),
            compose(HOST, asked=ASKED),
            compose({"kind": "count", "result_refs": ["r_2"]}, HOST, asked=ASKED)]


def test_dell_searched_within_esxi_is_said_as_ngs_dell_platforms(ask, fake_ng):
    _message, model = ask(DELL, dell(fake_ng))
    search = replies(model)[0]
    read_as = search["summary"]["words_read_as"]
    assert {one["platform"] for one in read_as} == {"compellent", "dellome", "didrac"}
    assert all(one["read_as"] == "platform" for one in read_as)
    assert "reads as the platforms Dell Compellent, Dell OpenManage Enterprise and Dell iDRAC" in json_of(search)


def test_the_answer_read_on_the_esxi_hosts_stands_beside_dell(ask, fake_ng):
    message, _ = ask(DELL, dell(fake_ng))
    assert R_SUBJECT not in str(message)
    assert "No object named" not in said(message) and "names no object" not in said(message)
    [count] = passed(message, "count")
    assert count["count"] == 3 and count["source"]["result_refs"] == ["r_2"]


def test_counterexample_dell_quoted_as_a_name_is_still_missing(ask, fake_ng):
    message, _ = ask('How many VMs are running on "Dell"?', [
        tool_calls(("search_objects", {"query": "Dell"})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    assert not passed(message, "count")
    absence = passed(message, "absence")[0]
    assert message["claims"][0] is absence and absence["source"]["result_refs"] == ["r_1"]
    assert absence["text"].startswith('XorMon names no object "Dell"; "Dell" reads as the platforms Dell Compellent')


def json_of(value) -> str:
    import json

    return json.dumps(value)



# backup-tape-hw-0003 (5 Oct, beh9): 'veeam repo' searched as a name, then Veeam's repositories read and the fullest
# one found; the empty search replaced it all with 'No object named "veeam repo"'
VEEAM_REPO = "my veeam repo is allmost full, how much is left and which one is it"


def test_a_platform_and_a_shortened_kind_name_the_kind_read_not_an_object(ask):
    message, _ = ask(VEEAM_REPO, [tool_calls(("search_objects", {"query": "veeam repo"})),
                                  tool_calls(("list_objects", {"scope": {"platform": "veeambr", "kind": "repository"}})),
                                  compose({"kind": "count", "result_refs": ["r_2"]})])
    [count] = passed(message, "count")
    assert count["count"] == 4
    assert "No object named" not in said(message)
    assert R_SUBJECT not in str(message)


def test_a_plural_of_the_kinds_label_names_the_kind_too(ask):
    message, _ = ask("how many veeam jobs do we have", [
        tool_calls(("search_objects", {"query": "veeam jobs"})),
        tool_calls(("list_objects", {"scope": {"platform": "veeambr", "kind": "job"}})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    [count] = passed(message, "count")
    assert count["count"] == 2
    assert R_SUBJECT not in str(message)


def test_counterexample_a_name_whose_words_begin_no_label_read_is_still_missing(ask):
    message, _ = ask("how full is the veeam repo XR-9 now", [
        tool_calls(("search_objects", {"query": "veeam repo XR-9"})),
        tool_calls(("list_objects", {"scope": {"platform": "veeambr", "kind": "repository"}})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    assert not passed(message, "count")
    [absence] = passed(message, "absence")
    assert absence["text"].startswith('No object named "veeam repo XR-9"')


# review of 5 Oct: 'data' begins EMC Datadomain, and a Solaris pool is named datapool
def test_counterexample_a_platform_word_is_never_shortened(ask):
    message, _ = ask("how full is Data Pool", [tool_calls(("search_objects", {"query": "Data Pool"})),
                                               tool_calls(("list_objects", {"scope": {"kind": "pool"}})),
                                               compose({"kind": "count", "result_refs": ["r_2"]})])
    assert not passed(message, "count")
    assert said(message).startswith('No object named "Data Pool"'), said(message)


def test_counterexample_a_close_name_with_the_same_letters_keeps_the_name_missing(ask):
    message, _ = ask("is morpheus data running out of space", [
        tool_calls(("search_objects", {"query": "morpheus data"})),
        tool_calls(("list_objects", {"scope": {"platform": "morpheus", "kind": "datastore"}})),
        compose({"kind": "count", "result_refs": ["r_2"]})])
    assert not passed(message, "count")
    assert said(message).startswith('No object named "morpheus data"'), said(message)


# backup-tape-hw-0087 (5 Oct, beh9): 'vCenter Production' searched as a cluster's name, then the clusters listed and
# the person asked which of the three named Production is meant; the empty search replaced the question
PRODUCTION = "list every VM in vCenter Production that has no backup job"
WHICH = {"kind": "question", "result_refs": [], "question": {
    "text": "Which Production cluster do you mean? There are three VMware clusters named Production.",
    "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}, {"object_ref": "o_3"}], "why": "ambiguous_object",
    "allow_free_text": False}}


def test_asking_which_object_wearing_part_of_the_missing_name_keeps_the_question(ask, fake_ng):
    for n in (1, 2, 3):
        for params in ({"direction": "children"}, {"direction": "parents"}, {"depth": "3", "direction": "ancestry"}):
            fake_ng.add("GET", f"architecture/relations/cl-prod-{n}", params=params,
                        response={"item": {"item_id": f"cl-prod-{n}"}, "direction": params["direction"],
                                  "items": [] if params["direction"] == "children" else [
                                      {"item_id": f"vc-{n}", "label": f"SIM - vmware - {n}", "hw_type": "vmware",
                                       "subsystem": "vcenter", "depth": 1, "is_root": True}],
                                  "items_dropped": 0})
    message, _ = ask(PRODUCTION, [tool_calls(("search_objects", {"query": "vCenter Production",
                                                                  "scope": {"kind": "cluster"}})),
                                  tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "cluster"}})),
                                  compose(WHICH)])
    assert [claim["kind"] for claim in message["claims"]] == ["absence", "question"]
    assert said(message).startswith('No object named "vCenter Production"')
    assert R_SUBJECT not in str(message)


# network-1161 (5 Oct, beh9): 'ports' listed as kind port under FSW-DC1-01 was refused with "NG does not keep Port
# objects under FSW-DC1-01", while its ports are FortiSwitch's Port, kind physical
def test_a_kind_of_another_class_under_a_switch_names_the_switchs_own_kind_of_that_label(ask, fake_ng):
    switch = [row for row in fake_ng.items if row["label"] == "FSW-DC1-01"]
    fake_ng.add("POST", "architecture/items", body={"limit": 50, "page": 1, "subject": {"names": ["FSW-DC1-01"]}},
                response={"count": 1, "page": 1, "limit": 50, "items": switch})
    fake_ng.add("POST", "architecture/items", body={"limit": 1000, "page": 1, "subject": {
        "container": {"item_id": "FSW-DC1-01"}, "subsystem": "port"}}, response={"count": 0, "page": 1, "limit": 1000,
                                                                              "items": []})
    _message, adapter = ask("list ports on FSW-DC1-01 with errors", [
        tool_calls(("list_objects", {"scope": {"platform": "fortiswitch", "kind": "device"}})),
        tool_calls(("list_objects", {"scope": {"kind": "port", "container_ref": "o_1"}})),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"})])
    refused = replies(adapter)[1]
    told = json_of(refused)
    assert "kind 'port' (Port)" in told and "NG does not keep Port objects" not in told, told
    assert "On FortiSwitch, NG labels Port the objects of kind 'physical'" in told, told


def test_a_filtered_listing_of_that_kind_under_the_switch_is_refused_the_same_never_said_as_no_ports(ask, fake_ng):
    # network-1161 (5 Oct, morning): with "health not ok" the empty listing was said as "NG lists none of the ports
    # under FSW-DC1-01 now"
    switch = [row for row in fake_ng.items if row["label"] == "FSW-DC1-01"]
    fake_ng.add("POST", "architecture/items", body={"limit": 50, "page": 1, "subject": {"names": ["FSW-DC1-01"]}},
                response={"count": 1, "page": 1, "limit": 50, "items": switch})
    fake_ng.add("POST", "architecture/items", body={"limit": 1000, "page": 1, "subject": {
        "container": {"item_id": "FSW-DC1-01"}, "subsystem": "port"}}, response={"count": 0, "page": 1, "limit": 1000,
                                                                              "items": []})
    fake_ng.add("POST", "architecture/items", body={
        "conditions": [{"key": "health", "op": "ne", "value": "ok"}], "limit": 1000, "page": 1,
        "subject": {"container": {"item_id": "FSW-DC1-01"}, "subsystem": "port"}},
                response={"count": 0, "page": 1, "limit": 1000, "items": []})
    message, adapter = ask("list ports on FSW-DC1-01 with errors", [
        tool_calls(("list_objects", {"scope": {"platform": "fortiswitch", "kind": "device"}})),
        tool_calls(("list_objects", {"scope": {"kind": "port", "container_ref": "o_1"},
                                     "conditions": [{"key": "health", "op": "neq", "value": "ok"}]})),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"})])
    told = json_of(replies(adapter)[1])
    assert "On FortiSwitch, NG labels Port the objects of kind 'physical'" in told, told
    assert "none of the ports" not in said(message)
