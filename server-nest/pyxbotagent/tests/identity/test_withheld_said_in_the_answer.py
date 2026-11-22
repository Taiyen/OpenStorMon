"""A withheld column is named by NG's label and sentence, never by its key or internals; an older NG with only the
evidence is said without it."""

from __future__ import annotations

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path

EVIDENCE = ("Not measured. The collector sets it from the VM's power state by fixed numbers (on 90, off 0).")
SAID = "An estimate set from the VM's state, not a measurement, so it is not offered as a metric."


def _asked_for_a_withheld_column(run, estate, clock, withheld_row):
    from pyxbotagent.tools import identity
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    try:
        estate.architecture().search("db01", estate.found("id-1", "db01", "vmware", "vm"))
        estate.ng.add("GET", version_path(), response={"definitions_revision": "r1"})
        estate.ng.add("GET", grain_path("virtualization", "vmware", "vm", "metrics/withheld"), response=[withheld_row])
        # an NG from before the page titles route: no titles, the answer as before
        estate.ng.add("GET", grain_path("virtualization", "vmware", "vm", "charts"), error={"status": 404})
        ref = run("search_objects", {"query": "db01"}).answer.extras["candidates"][0]["ref"]
        return run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": "readiness"}).answer
    finally:
        identity.use_metadata_cache(None)


def test_the_answer_names_the_withheld_column_by_label_and_keeps_the_evidence_in_the_data(run, estate, clock):
    answer = _asked_for_a_withheld_column(run, estate, clock, {
        "metric": "vm_readiness_estimate", "reason": EVIDENCE, "label": "VM readiness", "said": SAID})
    statement = answer.empty.statement
    assert statement.startswith("XorMon stores VM readiness for ") and statement.endswith(SAID)
    assert "vm_readiness_estimate" not in statement and "collector" not in statement
    assert answer.summary["withheld"][0]["reason"] == EVIDENCE


def test_counterexample_an_older_ng_is_said_without_its_evidence(run, estate, clock):
    answer = _asked_for_a_withheld_column(run, estate, clock, {"metric": "vm_readiness_estimate",
                                                               "reason": EVIDENCE})
    statement = answer.empty.statement
    assert statement.endswith("but does not offer it as a metric.") and "collector" not in statement
