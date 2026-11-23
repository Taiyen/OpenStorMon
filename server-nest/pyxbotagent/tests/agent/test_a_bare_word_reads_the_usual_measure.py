"""A bare word whose offer NG marks with a usual measure is read as that one measure, not split into the word's
other units and variants; the sides of a pair stay together. The rule names the very fields capabilities emits."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

VM_METRICS = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"
#: One reading in three units, the percent one NG's usual, and a measure of another word.
MARKED = [
    {"metric": "cpu_utilization_cores", "label": "Usage", "shortcut": "CPU core", "unit": "cpu_core",
     "family": "cpu_consumption", "grain_default": False},
    {"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent",
     "family": "cpu_utilization", "grain_default": True},
    {"metric": "cpu_usage", "label": "Usage", "shortcut": "Hz", "unit": "hertz", "family": "cpu_frequency",
     "grain_default": False},
    {"metric": "memory_active", "label": "Active memory", "shortcut": "B", "unit": "bytes", "family": "memory",
     "grain_default": False},
]
CPU_WORDS = StaticCatalog(measure_words={"cpu": ("cpu_consumption", "cpu_frequency", "cpu_utilization")})


def _measures_rule() -> str:
    text = prompt.instructions(COMPOSED_KINDS)
    return text[text.index("\n3. Measures:"):text.index("\n4. Sets:")]


def test_a_marked_usual_measure_is_read_alone_under_a_bare_word():
    rule = _measures_rule()
    assert "names a usual_measure (marked usual: true)" in rule
    assert "read only that one and do not ask" in rule
    assert "read only when the sentence names them or asks for more than one" in rule


def test_counterexample_the_usual_mark_never_parts_the_sides_of_a_pair():
    rule = _measures_rule()
    assert "the sides of a pair (in/out, read/write) are not variants and are still sent together" in rule
    # without the mark the old rule stands: several units are asked about, never picked silently
    assert "ask which one" in rule and "never pick one silently" in rule


def test_the_rule_names_the_fields_capabilities_emits(ctx, store, fake_ng, clock):
    fake_ng.add("GET", VM_METRICS, response=MARKED)
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="vm-app01", platform="vmware", kind="vm",
                    name="app01", verified_by="search", verified_at=clock.now_ms, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="app01"))
    store.put_object_ref(ctx, obj)
    tctx = tool_ctx(call=ctx, sentence="What is the CPU of app01 today?", catalog=CPU_WORDS, clock=clock)
    answer = call_tool("capabilities", tctx, store, fake_ng,
                       {"object_ref": obj.ref, "kind_of": "metrics", "query": "cpu"}).answer
    marked = [one for one in answer.extras["measures"] if one.get("usual") is True]
    assert len(marked) == 1 and answer.summary["usual_measure"] == marked[0]["ref"]
    rule = _measures_rule()
    assert "usual_measure" in rule and "usual: true" in rule
