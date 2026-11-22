"""NG's own scheduled reports are not what NG records of the monitored estate: an out-of-scope draft after reading
only them, the map and the manual has read nothing for the question and goes back once.

Live, 4 Oct 2026 (Haiku, target backup-tape-hw-0037): "which job has failed the most times in the last 30 days?"
read about, the manual and the list of 4 scheduled reports, then said the question was outside what NG answers,
while NG keeps a job failure metric (the 04:04 run answered from it)."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.compose.claims import NO_DATA_TOOLS, _read_nothing_ng_records


class _Store:
    def __init__(self, results):
        self.results = results

    def get_result(self, _ctx, ref):
        return self.results[ref]


def _env(*reads):
    results = {f"r_{n}": SimpleNamespace(tool=tool, empty=empty) for n, (tool, empty) in enumerate(reads, start=1)}
    return SimpleNamespace(asked=None, answered=[(tool, {}) for tool, _empty in reads], fresh_results=set(results),
                           store=_Store(results), ctx=None)


def test_the_scheduled_reports_read_beside_the_manual_is_no_read_for_the_question():
    assert "reports" in NO_DATA_TOOLS
    env = _env(("about", None), ("search_docs", None), ("reports", None))
    assert _read_nothing_ng_records({"kind": "unavailable", "result_refs": []}, env)


def test_a_read_of_the_estate_beside_them_still_lets_out_of_scope_stand():
    env = _env(("about", None), ("reports", None), ("capabilities", None))
    assert not _read_nothing_ng_records({"kind": "unavailable", "result_refs": []}, env)
