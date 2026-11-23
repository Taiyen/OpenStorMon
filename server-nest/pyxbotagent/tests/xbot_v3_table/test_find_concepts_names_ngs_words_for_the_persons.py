"""find_concepts searches NG's whole catalogue with the model's words: platforms, kinds with their object counts, metrics
and properties handed out as refs, and keys a few objects store without NG declaring them. Every candidate comes from
NG; with nothing matched it answers the classes and platforms, never a refusal."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools import concepts  # noqa: F401 - registers find_concepts

CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "backup", "label": "Backup", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "datadomain", "label": "Dell EMC Data Domain"},
                         {"hw_type": "compellent", "label": "Dell Compellent"}],
             "backup": [{"hw_type": "veeam", "label": "Veeam Backup & Replication"}]}
KINDS = {"datadomain": [{"subsystem": "device", "label": "Device"}, {"subsystem": "mtree", "label": "MTree"}],
         "compellent": [{"subsystem": "volume", "label": "Volume"}],
         "veeam": [{"subsystem": "job", "label": "Job"}, {"subsystem": "client", "label": "Client"}]}
METRICS = {("datadomain", "device"): [{"metric": "dedup_ratio", "label": "Deduplication ratio", "unit": "ratio"},
                                      {"metric": "capacity_used", "label": "Capacity used", "unit": "bytes"}],
           ("datadomain", "mtree"): [{"metric": "original_capacity_total", "label": "Original size", "unit": "bytes"}],
           ("compellent", "volume"): [{"metric": "io_rate", "label": "IO", "unit": "iops"}],
           ("veeam", "job"): [{"metric": "duration", "label": "Duration", "unit": "seconds"}],
           ("veeam", "client"): []}
PROPERTIES = {("veeam", "job"): [{"property_name": "last_result", "label": "Last result", "unit": None,
                                  "type": "string"}],
              ("veeam", "client"): [{"property_name": "os", "label": "Operating system", "unit": None,
                                     "type": "string"}]}
COUNTS = {("datadomain", "device"): 1, ("datadomain", "mtree"): 6, ("compellent", "volume"): 0,
          ("veeam", "job"): 15, ("veeam", "client"): 4}


def _world(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, platforms in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=platforms)
        for platform in platforms:
            key = platform["hw_type"]
            grain = f"architecture/class/{class_}/hw_type/{key}"
            ng.add("GET", f"{grain}/subsystems", response=KINDS[key])
            for kind in KINDS[key]:
                sub = kind["subsystem"]
                ng.add("GET", f"{grain}/subsystem/{sub}/metrics",
                       response=[{**one, "unit_state": "stated"} for one in METRICS.get((key, sub), [])])
                ng.add("GET", f"{grain}/subsystem/{sub}/properties", params={"typed": "true"},
                       response=PROPERTIES.get((key, sub), []))
                subject = {"subsystem": sub, "hw_type": key}
                count = COUNTS[(key, sub)]
                items = [{"item_id": f"{key}-{sub}-{at}", "label": f"{sub}{at}", "hw_type": key, "subsystem": sub}
                         for at in range(count)]
                for _ in range(3):
                    ng.add("POST", "architecture/items", body={"subject": subject, "page": 1, "limit": 1},
                           response={"count": count, "items": items[:1], "page": 1, "limit": 1})
                ng.add("POST", "architecture/items", body={"subject": subject, "page": 1, "limit": 3},
                       response={"count": count, "items": items[:3], "page": 1, "limit": 3})
                if items:
                    stored = {"os": {"value": "linux", "label": "Operating system"}}
                    if (key, sub) == ("veeam", "job"):
                        stored = {"last_result": {"value": "Success", "label": "Last result"},
                                  "last_run": {"value": "2026-10-01T22:00:00Z", "label": "Last run"},
                                  "sessions": {"value": '[{"start": "2026-10-01", "result": "Success", '
                                                        '"transferred": 120}]', "label": "Sessions"}}
                    ng.add("POST", "exporter/configuration", body={"uuids": [one["item_id"] for one in items[:3]],
                                                                   "typed": True},
                           response=[{**one, "configuration": stored} for one in items[:3]])


def _rows(answer) -> list[dict[str, Any]]:
    return answer.extras["candidates"]


def test_a_dedup_box_is_found_as_ngs_data_domain_with_its_objects_and_measures(fake_ng, run):
    _world(fake_ng)
    answer = run("find_concepts", {"words": ["dedup box", "data domain", "deduplication"]})
    rows = _rows(answer)
    platforms = [row for row in rows if row["type"] == "platform"]
    assert platforms and platforms[0]["key"] == "datadomain"
    ratio = next(row for row in rows if row.get("key") == "dedup_ratio")
    assert ratio["type"] == "metric" and ratio["ref"].startswith("m_")
    assert ratio["ref"] in [one.ref for one in answer.refs_out.measure_refs]
    kinds = {row["key"]: row for row in rows if row["type"] == "kind"}
    assert all(row["platform"] == "datadomain" for row in kinds.values())


def test_a_key_objects_store_without_ng_declaring_it_is_found_with_its_record_fields(fake_ng, run):
    _world(fake_ng)
    answer = run("find_concepts", {"words": ["last backup run", "backup job sessions"], "class": "backup"})
    rows = _rows(answer)
    stored = {row["key"]: row for row in rows if row["type"] == "stored property"}
    assert "last_run" in stored and stored["last_run"]["kind"] == "job"
    assert "sessions" in stored and "start, result, transferred" in stored["sessions"]["note"]
    assert "last_result" not in stored  # declared by NG, so it is a property with a ref, not a stored key
    job = next(row for row in rows if row["type"] == "kind" and row["key"] == "job")
    assert job["objects"] == 15


def test_a_kind_without_objects_comes_after_the_ones_that_hold_objects(fake_ng, run):
    _world(fake_ng)
    rows = _rows(run("find_concepts", {"words": ["volume", "mtree"]}))
    kinds = [row for row in rows if row["type"] == "kind"]
    assert [row["key"] for row in kinds][-1] == "volume" and kinds[-1]["objects"] == 0


def test_words_nothing_matches_answer_the_classes_and_platforms_never_a_refusal(fake_ng, run):
    _world(fake_ng)
    answer = run("find_concepts", {"words": ["quantum flux capacitor"]})
    rows = _rows(answer)
    assert not answer.summary["matched"]
    assert {row["type"] for row in rows} == {"class", "platform"}
    assert any("no proof that NG does not record it" in note for note in answer.notes)


def test_a_platform_or_class_ng_does_not_have_is_refused_with_the_close_ones(fake_ng, refused):
    _world(fake_ng)
    outcome = refused("find_concepts", {"words": ["dedup"], "platform": "datadomian"})
    assert "datadomain" in outcome.to_json()["error"]["message"]


def test_a_named_platform_offers_the_records_its_objects_store_and_says_the_words_nothing_matched(fake_ng, run):
    _world(fake_ng)
    answer = run("find_concepts", {"words": ["veeam", "restore sessions history"]})
    rows = _rows(answer)
    stored = {row["key"]: row for row in rows if row["type"] == "stored property"}
    assert "sessions" in stored and "start, result, transferred" in stored["sessions"]["note"]
    assert answer.summary["unmatched_words"] == [] or "veeam" not in answer.summary["unmatched_words"]
    nothing = run("find_concepts", {"words": ["veeam", "flux capacitor"]})
    assert "flux capacitor" in nothing.summary["unmatched_words"]


def test_a_candidate_says_its_platform_so_a_platform_word_is_never_said_to_match_nothing():
    # beh10 backup-tape-hw-0053 (5 Oct): 'Veeam' beside 'job success' was told to the model as matching nothing of NG
    # once the platform's own row fell past the kinds kept; the kinds and measures kept say their platform too
    from types import SimpleNamespace

    from pyxbotagent.tools.concepts import candidate_words

    meta = SimpleNamespace(name_of=lambda key: {"veeam": "Veeam Backup & Replication"}.get(key, key))
    said = candidate_words(meta, {"type": "metric", "platform": "veeam", "kind": "job", "key": "duration",
                                  "label": "Duration"})
    assert "veeam" in said and "Veeam Backup & Replication" in said
    assert candidate_words(meta, {"type": "class", "key": "backup", "label": "Backup"}).strip() == "backup Backup"
