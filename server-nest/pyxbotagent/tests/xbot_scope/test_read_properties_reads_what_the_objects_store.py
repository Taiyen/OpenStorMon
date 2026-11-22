"""read_properties reads what the objects store: a key NG's definitions do not list but the objects carry is read
(the configuration door answers it), a key no object carries is still refused with the known ones; and a scope of a
kind and a class alone is read on every platform of the class that records the kind, as a listing covers it."""

from __future__ import annotations

from typing import Any

POOLS = {"kind": "pool", "class": "storage"}
DEFINED = [{"property_name": "capacity", "label": "Capacity", "type": "number", "unit": "bytes"}]


def _cell(value: Any) -> dict[str, Any]:
    return {"value": value, "raw": str(value), "unit": None, "type": "text", "label": None}


def _row(item_id: str, platform: str, **configuration: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": item_id, "hw_type": platform, "subsystem": "pool", "parent": None,
            "configuration": {key: _cell(value) for key, value in configuration.items()}}


def _door(fake_ng, platform: str, properties: list[str] | None, *rows: dict[str, Any]) -> None:
    subject = {"subsystem": "pool", "class": "storage", "hw_type": platform}
    fake_ng.add("POST", "exporter/configuration",
                body={"subject": subject, "typed": True, **({"properties": properties} if properties else {})},
                response=list(rows))


def _defined(fake_ng, *platforms: str) -> None:
    for platform in platforms:
        fake_ng.add("GET", f"exporter/v1/props/{platform}/pool", response=DEFINED)


def test_a_key_the_objects_store_is_read_though_ngs_definitions_do_not_list_it(meta, fake_ng, run):
    _defined(fake_ng, "eseries")
    _door(fake_ng, "eseries", ["raid_level"], _row("p-1", "eseries", raid_level="RAID6"),
          _row("p-2", "eseries", raid_level="RAID1"))
    outcome = run("read_properties", {"subject": {"scope": {**POOLS, "platform": "eseries"}},
                                      "properties": ["raid_level"]})
    assert outcome.ok, outcome.to_json()
    rows = outcome.answer.rows
    assert [row["properties"]["raid_level"] for row in rows] == ["RAID6", "RAID1"]
    assert any("do not list raid_level" in note for note in outcome.answer.notes)


def test_counterexample_a_key_no_object_stores_is_refused_with_the_known_ones(meta, fake_ng, run):
    _defined(fake_ng, "eseries")
    _door(fake_ng, "eseries", ["raid_level", "colour"], _row("p-1", "eseries", raid_level="RAID6"))
    outcome = run("read_properties", {"subject": {"scope": {**POOLS, "platform": "eseries"}},
                                      "properties": ["raid_level", "colour"]})
    assert outcome.refusal is not None and outcome.refusal.code == "unknown_measure"
    assert all(payload.get("properties") for method, path, payload in fake_ng.requests
               if method == "POST" and path == "exporter/configuration")
    assert outcome.refusal.detail["unknown"] == ["colour"]
    assert outcome.refusal.detail["known"] == {"eseries/pool": ["capacity"]}


def test_a_scope_of_a_kind_and_a_class_is_read_on_every_platform_that_records_it(meta, fake_ng, run):
    # the names are checked on each platform of the class that records the kind; NG reads the scope in one call
    _defined(fake_ng, "eseries", "netapp")
    fake_ng.add("POST", "exporter/configuration",
                body={"subject": {"subsystem": "pool", "class": "storage"}, "typed": True, "properties": ["capacity"]},
                response=[_row("p-1", "eseries", capacity=100), _row("p-2", "netapp", capacity=200)])
    outcome = run("read_properties", {"subject": {"scope": POOLS}, "properties": ["capacity"]})
    assert outcome.ok, outcome.to_json()
    assert {row["name"]: row["properties"]["capacity"] for row in outcome.answer.rows} == {"p-1": "100", "p-2": "200"}
    # the definitions of the xenserver pool of the other class are not read
    assert not any(path.startswith("exporter/v1/props/xenserver") for _method, path, _payload in fake_ng.requests), \
        [path for _method, path, _payload in fake_ng.requests]


def test_a_scope_of_a_kind_alone_reads_every_property_of_the_platforms_that_record_it(meta, fake_ng, run):
    _defined(fake_ng, "eseries", "netapp")
    fake_ng.add("GET", "exporter/v1/props/xenserver/pool", response=[])
    fake_ng.add("POST", "exporter/configuration",
                body={"subject": {"subsystem": "pool"}, "typed": True, "properties": ["capacity"]},
                response=[_row("p-1", "eseries", capacity=100)])
    outcome = run("read_properties", {"subject": {"scope": {"kind": "pool"}}})
    assert outcome.ok, outcome.to_json()
    assert [row["properties"]["capacity"] for row in outcome.answer.rows] == ["100"]


def test_counterexample_a_kind_no_platform_of_the_class_records_is_refused(meta, fake_ng, run):
    outcome = run("read_properties", {"subject": {"scope": {"kind": "lpar", "class": "storage"}},
                                      "properties": ["capacity"]})
    assert outcome.refusal is not None and outcome.refusal.code == "unknown_scope_value"


RAID6 = [{"key": "raid_level", "op": "eq", "value": "RAID6"}]


def test_a_read_sent_with_conditions_is_told_the_listing_that_applies_them_first(meta, estate, fake_ng, run):
    scope = {**POOLS, "platform": "eseries"}
    refused = run("read_properties", {"subject": {"scope": scope}, "properties": ["capacity"], "conditions": RAID6})
    assert refused.refusal is not None and refused.refusal.code == "malformed_request"
    [first] = refused.refusal.detail["next_reads"]
    assert first == {"tool": "list_objects", "arguments": {"scope": scope, "conditions": RAID6}}
    # the read without its conditions would answer every pool: it is never offered as the call put right
    assert "retry_with" not in refused.refusal.detail
    # following it: the listing keeps the RAID6 pool, and the read over its set reads that pool alone
    estate.items({"subsystem": "pool", "class": "storage", "hw_type": "eseries"},
                 estate.row("p-1", "p-1", "eseries", "pool"), conditions=RAID6)
    listed = run("list_objects", first["arguments"])
    assert listed.ok, listed.to_json()
    _defined(fake_ng, "eseries")
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["p-1"], "typed": True, "properties": ["capacity"]},
                response=[_row("p-1", "eseries", capacity=100)])
    read = run("read_properties", {"subject": {"selection_ref": listed.answer.refs_out.selection_ref},
                                   "properties": ["capacity"]})
    assert read.ok, read.to_json()
    assert [row["name"] for row in read.answer.rows] == ["p-1"]


def test_counterexample_a_held_set_is_narrowed_and_another_wrong_argument_keeps_its_own_refusal(meta, run):
    refused = run("read_properties", {"subject": {"selection_ref": "s_9"}, "properties": ["capacity"],
                                      "conditions": RAID6})
    assert refused.refusal.detail["next_reads"] == [
        {"tool": "narrow_selection", "arguments": {"selection_ref": "s_9", "conditions": RAID6}}]
    other = run("read_properties", {"subject": {"scope": POOLS}, "properties": ["capacity"], "colour": "red"})
    assert other.refusal.code == "malformed_request" and "next_reads" not in other.refusal.detail
