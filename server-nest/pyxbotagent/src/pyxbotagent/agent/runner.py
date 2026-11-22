"""run_turn: one user turn of the chat, from the ask to the assistant's Message. Picks the model, makes the NG
client, resolves a click/answer, runs the model/tool loop to compose_answer, then verifies and composes the
claims - giving the model one chance to fix drafts that fail a meaning check - inside the book of turns (a new
turn cancels the running one; nothing is written until it commits)."""

from __future__ import annotations

import copy
import json
import logging
import math
import re
import threading
from dataclasses import dataclass, replace
from typing import Any, Callable, Iterable, Mapping

from ..adapters import ADAPTERS, ChatAdapter, ModelChoice, ModelUnusable, choose_model, make_adapter, model_config_for
from ..adapters import fit
from ..adapters.base import reasoning_override
from ..adapters.profiles import is_local
from ..compose import (COMPOSED_KINDS, COVER_MESSAGE, FIX_MESSAGE, ComposeEnv, Composed, DisplayNames, Gap, Part,
                       SeenRefusal, build_message, compose_answer, coverage_gaps, fixable_failures, gap_badges,
                       grains_in, known_names, model_ended_answer, names_from, question_again, resolve_answer,
                       supersede_open_questions, unavailable_answer)
from ..compose.claims import CALL_WORD_CODES
from ..compose.links import keeping_pages
from ..compose.sentences import MODEL_ENDED, listed_names, measure_name, plural_of
from ..core.ask import AskRequest, PageContext
from ..core import turnlog
from ..core.deadline import TimedNg
from ..core.bounds import sha256_of
from ..core.errors import EARLIER_PART_NOT_HELD, ConversationNotHeld, NgError, Refusal
from ..core.language import is_english, language_code
from ..core.ids import is_ref, refs_in
from ..core.period import TurnWindow
from ..core.protocols import NgClient, RefStore, Store, ToolCtx
from ..core.refs import ObjectRef, Origin, Result
from ..core.scope_ask import ScopeWord as AskedWord
from ..core.scope_ask import ScopeAsk
from ..core.words import says
from ..core.runtime import Runtime
from ..core.threads import ModelCall, Usage
from ..store.access import NotConfirmed, ask_access
from ..tools.registry import REGISTRY, Registry, load_tool_modules
from .composer import composer_rows, picks_in_turn
from .declared import Declaration
from .declared import offered as with_question_card
from .loop import (COMPOSE_RESERVE_S, MIN_SECONDS_FOR_A_CALL, CodeCalls, LoopLimits, LoopResult, ToolRefusal,
                   TurnBinding, _add_usage, _call_usage, _connections, check_logged, refusal_message, rows_read_of,
                   run_loop, standing_period)
from .prompt import (COMPOSE_TOOL, chat_message, conversation_messages, instructions, offered_tools, page_note,
                     tool_schemas)
from . import trained_prompt
from .translation import SAY_TOOL, TRANSLATING_NOTE, Translation, translate
from .turns import TurnHandle, TurnOutput, TurnStopped, book_for, turn_progress

LOG = logging.getLogger("pyxbotagent.agent")

AdapterFactory = Callable[[ModelChoice], ChatAdapter]

#: What the model reads in place of a sentence when the person only clicked an option.
CLICK_ONLY = "(no text: the person answered the question above with a click)"
#: The round in which the model puts its drafts right: at most this many model calls and tool calls.
PUT_RIGHT_MODEL_CALLS = 3
PUT_RIGHT_TOOL_CALLS = 4
#: What a tool call the model made beside compose_answer in the same step is answered with: it did not run.
NOT_RUN = "This call did not run: compose_answer in the same step ended the turn first."
#: The runner's own progress-bar steps, beside the loop's (loop.STEP_NOTES).
PAGE_OBJECT_NOTE = "Reading the object of this page from XorMon…"
CHECKING_NOTE = "Checking the answer against the data…"
#: What the person reads while a model on the installation's own server is asked, with the turn's limit in minutes.
LOCAL_MODEL_NOTE = ("Waiting for the local model, which answers more slowly than a cloud one; this question can take "
                    "up to {minutes} min…")
RUNNER_NOTES = (PAGE_OBJECT_NOTE, CHECKING_NOTE, LOCAL_MODEL_NOTE, TRANSLATING_NOTE)


#: How many results of the turn the answer to failed drafts names.
MAX_RESULTS_NAMED = 20
#: The trace line of the read code makes when the model stopped one step short of it (agent.code_read).
CODE_READ_NOTE = ("Nothing read answers what the sentence asks of the {count} objects this turn listed; code reads "
                  "the measures it names over them, as one table.")
#: The trace line when that read is not the answer's: it is set aside, so nothing the answer says rests on it.
CODE_READ_SET_ASIDE = "The table code read is set aside, and nothing this answer says rests on it:"
#: The trace line of the ranking code reads when the model kept ranking a read by hand (compose R-ORDER).
RANKED_READ_NOTE = "The objects were picked one by one instead of ranked; code reads them ranked."
#: The read_table call an R-ORDER failure names.
RANKED_CALL = re.compile(r"call read_table (\{.*\}) and draft")
#: The trace line when code lists what a draft read wider than an object the person named is put right over.
LISTED_FOR_REPAIR = ("A draft was read over more {kinds} than those of {names}; code lists the ones the put-right "
                     "reads and joins them into one set.")
#: At most this many calls list and join what such a put-right reads.
MAX_REPAIR_CALLS = 8
#: What the answer to failed drafts adds when the turn has read nothing a draft could rest on.
NOTHING_READ_YET = (" No result was read in this turn yet, so no draft can rest on one: read first, then draft over "
                    "the result_ref that read gives.")


def answer_open_calls(messages: list[dict[str, Any]], problems: list[str],
                      results: list[dict[str, str]] | None = None, *, message: str = FIX_MESSAGE) -> None:
    """Answer every unanswered tool call of the model's last step: compose_answer with the failed checks and the
    turn's results, any other call with the fact it didn't run (a provider needs every call in a step answered)."""
    step = next((at for at in range(len(messages) - 1, -1, -1) if messages[at].get("role") == "assistant"), None)
    if step is None:
        return
    answered = {one.get("tool_call_id") for one in messages[step + 1:] if one.get("role") == "tool"}
    for call in messages[step].get("tool_calls") or []:
        if call.get("id") in answered:
            continue
        name = str(call.get("name") or "")
        if name == COMPOSE_TOOL:
            held = list(results or [])[:MAX_RESULTS_NAMED]
            said = refusal_message(COMPOSE_TOOL, "malformed_request",
                                   f"{message}{'' if held else NOTHING_READ_YET} First: {problems[0]}",
                                   {"errors": problems, "results_of_this_turn": held})
        else:
            said = refusal_message(name, "malformed_request", NOT_RUN)
        messages.append(chat_message("tool", said, tool_call_id=call.get("id")))

_LOAD_LOCK = threading.Lock()
_TOOLS_LOADED = False


class _NoCatalog:
    """Stands in when no catalog is installed: it knows no word, which says nothing about what is monitored."""

    def platform_families(self) -> dict[str, list[str]]:
        return {}

    def platforms_by_word(self, word: str) -> list[str]:
        return []

    def kinds_by_word(self, word: str) -> list[tuple[str, str]]:
        return []

    def family_direction(self, family: str) -> None:
        return None

    def default_measure(self, platform: str, kind: str) -> None:
        return None

    def catalog_version(self) -> None:
        return None


def default_registry() -> Registry:
    """The service's tool registry with every tool module of pyxbotagent.tools loaded (once per process)."""
    global _TOOLS_LOADED
    with _LOAD_LOCK:
        if not _TOOLS_LOADED:
            load_tool_modules()
            _TOOLS_LOADED = True
    return REGISTRY


def _store_of(runtime: Runtime) -> Store:
    """The store of the turn; a turn cannot run without one (refs, results and messages need somewhere to go)."""
    if runtime.store is None:
        raise Refusal("unsupported", "No store is running in this service, so no conversation can be kept.")
    return runtime.store


def refuse_if_not_held(store: Store, request: AskRequest) -> None:
    """Raise ConversationNotHeld when the request continues a conversation the store no longer holds: an unknown
    thread that answers a question or claims to be ended, or a question numbered before this run started."""
    ctx = request.context
    answer = request.answer_to
    if store.get_thread(ctx) is None:
        if answer is not None or store.thread_ended(ctx):
            raise ConversationNotHeld()
        return
    if answer is not None and store.issued_before_start(ctx, answer.question_id):
        raise ConversationNotHeld(EARLIER_PART_NOT_HELD)


#: What the model reads when the page's object is not held: NG does not show it to this user, or did not answer.
PAGE_NOT_VISIBLE = ("The chat was opened from the page of an object NG does not show to this user here, so no "
                    "object of the page is held and none stands in for it.")
PAGE_NOT_READ = ("The chat was opened from the page of an object that could not be read from NG just now, so no "
                 "object of the page is held and none stands in for it.")
PAGE_NOT_SUBJECT = ("The sentence names its own scope. The page is not the subject or a filter for this question; "
                    "read the scope named in the sentence.")


def _page_overridden(tctx: ToolCtx, store: RefStore, ng: NgClient, *, name: str, platform: str,
                     kind: str) -> bool:
    if not tctx.sentence or (name and says(tctx.sentence, name)):
        return False
    from ..tools.identity import asked_scope, ng_metadata

    try:
        meta = ng_metadata(tctx, ng)
        # Cold and warm conversations must read the same vocabulary; the user-scoped metadata cache owns it.
        meta.all_kinds()
        words = asked_scope(tctx, meta, leave_out=[name, *[one.name for one in store.list_object_refs(tctx.call)]])
    except (NgError, Refusal):
        return False
    first_kind = min((tctx.sentence.casefold().find(word.word.casefold()) for word in words
                      if word.as_ == "kind"), default=len(tctx.sentence))
    pointer = re.search(r"\bits\b", tctx.sentence, re.I)
    parent_pointer = re.search(r"\b(?:on|under|of|in) (?:it|this device|this host|this storage)\b", tctx.sentence, re.I)
    named_before_pointer = False
    if parent_pointer:
        for word in words:
            if word.as_ != "kind":
                continue
            start = tctx.sentence.casefold().find(word.word.casefold())
            tail = tctx.sentence[start + len(word.word):parent_pointer.start()]
            if re.match(r"\s+[^\s,;?.]+\s*(?:and\b|,|;)", tail, re.I):
                named_before_pointer = True
    if ((pointer is not None and pointer.start() < first_kind)
            or (parent_pointer is not None and not named_before_pointer)):
        return False
    return ScopeAsk(words=words).overrides_page(platform=platform, kind=kind, class_=meta.class_of(platform))


def _rows(data: Any) -> list[dict[str, Any]]:
    """The rows of an NG answer: a bare list, or the data of its {statusCode, data} wrapper."""
    if isinstance(data, dict) and "data" in data:
        data = data["data"]
    return [row for row in data if isinstance(row, dict)] if isinstance(data, list) else []


def page_object(tctx: ToolCtx, store: RefStore, ng: NgClient, page: PageContext | None,
                *, turn_seq: int) -> tuple[ObjectRef | None, str | None]:
    """The object of the page the chat was opened from, and what the model is told about it. Decided by item id
    alone (never the label); no ref is made when NG won't show the object or doesn't answer."""
    item_id = page.item_id if page is not None else None
    if not item_id:
        return None, page_note(page)
    from ..tools.identity import hit_of, keep_object_ref  # the tools load with the registry, not with this module

    ctx = tctx.call
    origin = Origin(turn_seq=turn_seq, how="page")
    held = store.object_refs_for_item(ctx, item_id)
    if held:
        obj = held[0]
        if _page_overridden(tctx, store, ng, name=obj.name, platform=obj.platform, kind=obj.kind):
            return None, PAGE_NOT_SUBJECT
        if obj.origin.how != "page" and obj.status != "confirmed":
            obj = obj.model_copy(update={"status": "determined", "origin": origin})
            store.put_object_ref(ctx, obj)
        return obj, f"The chat was opened from the page of {obj.ref}; the page determines that object."
    try:
        # the one access check every read goes through: it confirms the user may see the object and answers its row
        data = ask_access(ng, [item_id])
    except NotConfirmed:
        # NG answers alike for an object this user may not see and for one it does not know
        return None, PAGE_NOT_VISIBLE
    except Refusal as exc:
        return None, PAGE_NOT_VISIBLE if exc.code == "unknown_item" else PAGE_NOT_READ
    finally:
        ng.take_calls()
    row = next((one for one in _rows(data) if str(one.get("item_id") or "") == item_id), None)
    hit = hit_of(row) if row is not None else None
    if hit is None:
        return None, PAGE_NOT_READ
    if _page_overridden(tctx, store, ng, name=hit.name, platform=hit.platform, kind=hit.kind):
        return None, PAGE_NOT_SUBJECT
    obj = keep_object_ref(tctx, store, hit, status="determined", candidates_found=1, origin=origin,
                          verified_by="page")
    obj = obj.model_copy(update={"access_checked_at": tctx.now_ms()})
    store.put_object_ref(ctx, obj)
    return obj, f"The chat was opened from the page of {obj.ref}; the page determines that object."


#: At most this many stored rows of the turn's own reads are looked at for the page paths NG gave.
MAX_ROWS_FOR_PATHS = 2_000


def turn_names(tctx: ToolCtx, store: RefStore, fresh: Iterable[str]) -> DisplayNames:
    """NG's labels for what this turn speaks of, fixed before composing so it never waits on the network: from the
    metadata cache and from the labels tools already wrote into rows/objects. Nothing is asked of NG here; a label
    neither holds falls back to its key."""
    from ..tools.identity import metadata_in_cache  # the tools load with the registry, not with this module

    rows: list[dict[str, Any]] = []
    for ref in sorted(fresh):
        if len(rows) >= MAX_ROWS_FOR_PATHS:
            break
        try:
            result = store.get_result(tctx.call, ref)
            if result.shape not in ("rows", "relations"):
                continue
            data = store.read_result_data(tctx.call, ref)
        except Refusal:
            continue
        held = data.get("rows") if isinstance(data, dict) else data
        if isinstance(held, list):
            rows += [row for row in held[:MAX_ROWS_FOR_PATHS - len(rows)]
                     if isinstance(row, dict) and (row.get("ui_path") or _carries_labels(row))]
    meta = metadata_in_cache(tctx)
    try:
        measures = store.list_measure_refs(tctx.call) if meta is not None else []
    except Refusal:
        measures = []
    names = names_from(meta.view if meta is not None else None,
                       grains_in(store, tctx.call) if meta is not None else (), rows, measures)
    try:
        held_objects = store.list_object_refs(tctx.call)
    except Refusal:
        held_objects = []
    return with_row_labels(names, rows, held_objects)


#: The key fields of a stored row and the label NG gives each one, written beside it.
ROW_LABEL_FIELDS = (("class", "class_label"), ("platform", "platform_label"), ("kind", "kind_label"))


def _turn_rows(tctx: ToolCtx, store: RefStore, fresh: Iterable[str]) -> list[tuple[Any, Any, list[dict[str, Any]]]]:
    """The results this turn's reads made that hold rows, with their data and the rows in it."""
    out = []
    for ref in sorted(fresh):
        try:
            result = store.get_result(tctx.call, ref)
            if result.shape not in ("rows", "relations"):
                continue
            data = store.read_result_data(tctx.call, ref)
        except Refusal:
            continue
        rows = data.get("rows") if isinstance(data, dict) else data
        if isinstance(rows, list):
            out.append((result, data, [row for row in rows[:MAX_ROWS_FOR_PATHS] if isinstance(row, dict)]))
    return out


def _unlabelled(row: dict[str, Any]) -> tuple[set[str], set[tuple[str, str]]]:
    """The platforms whose names a row still says by key, and the grain whose metric it says by key."""
    platform, kind = row.get("platform"), row.get("kind")
    if not isinstance(platform, str) or not platform:
        return set(), set()
    platforms = ({platform} if any(isinstance(row.get(key), str) and row.get(key) and not row.get(label)
                                   for key, label in ROW_LABEL_FIELDS) else set())
    metric = row.get("metric")
    grains = ({(platform, kind)} if isinstance(metric, str) and metric and "metric_label" in row
              and not row.get("metric_label") and isinstance(kind, str) and kind else set())
    return platforms, grains


def label_turn_rows(tctx: ToolCtx, store: RefStore, ng: NgClient | None, fresh: Iterable[str]) -> str | None:
    """Fills NG's labels into rows of this turn's reads that still carry bare keys, read once before composing (one
    read per kind actually named, none if cached). Returns a trace line if NG couldn't be read, else None."""
    from ..core.errors import NgError
    from ..tools.identity import ng_metadata  # the tools load with the registry, not with this module

    if ng is None:
        return None
    held = _turn_rows(tctx, store, fresh)
    platforms: set[str] = set()
    grains: set[tuple[str, str]] = set()
    for _result, _data, rows in held:
        for row in rows:
            more, metric_grains = _unlabelled(row)
            platforms |= more
            grains |= metric_grains
    if not platforms and not grains:
        return None
    try:
        meta = ng_metadata(tctx, ng)
        known = sorted((platforms | {platform for platform, _kind in grains}) & set(meta.platforms))
        meta.view.kinds_by_platform(known)  # one read per platform, side by side, none when cached
        metric_labels: dict[tuple[str, str, str], str] = {}
        for platform, kind in sorted(grains):
            if platform not in meta.platforms or kind not in meta.kind_keys(platform):
                continue
            for one in meta.view.metrics(platform, kind):
                key, label = str(one.get("metric") or ""), " ".join(str(one.get("label") or "").split())
                if key and label:
                    metric_labels[(platform, kind, key)] = label
    except (NgError, Refusal):
        return "labels: NG's definitions could not be read, so the keys are said in their place"
    for result, data, rows in held:
        changed = False
        for row in rows:
            needs, metric_grains = _unlabelled(row)
            platform, kind = row.get("platform"), row.get("kind")
            if (not needs and not metric_grains) or platform not in meta.platforms:
                continue
            class_ = row.get("class") if isinstance(row.get("class"), str) else meta.class_of(platform)
            for key, label in ROW_LABEL_FIELDS:
                if not isinstance(row.get(key), str) or not row.get(key) or row.get(label):
                    continue
                # only the platforms read above are asked for a kind's label, so this reads the cache alone
                said = (meta.class_label(class_) if key == "class" else meta.platform_label(platform)
                        if key == "platform" else meta.view.kind_label(platform, kind) if platform in known
                        else None)
                if said:
                    row[label] = said
                    changed = True
            metric = row.get("metric")
            said = metric_labels.get((platform, kind, metric)) if isinstance(metric, str) else None
            if said and "metric_label" in row and not row.get("metric_label"):
                row["metric_label"] = said
                changed = True
        if changed:
            store.put_result(tctx.call, result, data)
    return None


def _carries_labels(row: dict[str, Any]) -> bool:
    return any(isinstance(row.get(label), str) and row[label].strip()
               for label in ("class_label", "platform_label", "kind_label"))


def with_row_labels(names: DisplayNames, rows: Iterable[dict[str, Any]], objects: Iterable[Any] = ()) -> DisplayNames:
    """The turn's names, filled in from what NG's rows/objects carry wherever the metadata said nothing."""
    classes, platforms = dict(names.classes), dict(names.platforms)
    kinds, platform_classes = dict(names.kinds), dict(names.platform_classes)

    def label(value: Any) -> str | None:
        said = " ".join(value.split()) if isinstance(value, str) else ""
        return said[:200] or None

    for row in rows:
        class_, platform, kind = row.get("class"), row.get("platform"), row.get("kind")
        if isinstance(class_, str) and label(row.get("class_label")):
            classes.setdefault(class_, label(row.get("class_label")))
        if isinstance(platform, str) and label(row.get("platform_label")):
            platforms.setdefault(platform, label(row.get("platform_label")))
        if isinstance(platform, str) and isinstance(class_, str):
            platform_classes.setdefault(platform, class_)
        if isinstance(platform, str) and isinstance(kind, str) and label(row.get("kind_label")):
            kinds.setdefault((platform, kind), label(row.get("kind_label")))
    for obj in objects:
        said = label(getattr(obj, "kind_label", None))
        if said and isinstance(getattr(obj, "platform", None), str) and isinstance(getattr(obj, "kind", None), str):
            kinds.setdefault((obj.platform, obj.kind), said)
    if (classes, platforms, kinds, platform_classes) == (names.classes, names.platforms, names.kinds,
                                                         names.platform_classes):
        return names
    return replace(names, classes=classes, platforms=platforms, kinds=kinds, platform_classes=platform_classes)


#: The refs that name what a read is about (object or held set); a measure/property/result beside them is not the subject.
SUBJECT_REF_PREFIXES = ("o_", "s_")


def _subject_refs(refs: Any) -> set[str]:
    return {str(ref) for ref in refs or () if str(ref).startswith(SUBJECT_REF_PREFIXES)}


def _asked_the_same(refused: ToolRefusal, later: dict[str, Any], result: Any) -> bool:
    """Whether a later read asked what a refusal refused (same objects/sets, and platform/kind if the refusal named
    one); a refusal naming no subject at all is never treated as answered by another read."""
    detail = refused.detail
    named = {key: detail.get(key) for key in ("platform", "kind")
             if isinstance(detail, dict) and isinstance(detail.get(key), str)}
    asked, read = _subject_refs(refused.refs), _subject_refs(later.get("refs_in"))
    if asked != read:
        return False
    if not named:
        return bool(asked)
    scope = result.subject.scope if isinstance(result.subject.scope, dict) else None
    if scope is None and isinstance(result.recipe.args, dict) and isinstance(result.recipe.args.get("scope"), dict):
        scope = result.recipe.args["scope"]
    scope = scope or {}
    platforms = [scope.get("platform")] + list(scope.get("platforms") or [])
    if "platform" in named and named["platform"] not in platforms:
        return False
    return "kind" not in named or scope.get("kind") == named["kind"]


def _refusal_steps(trace: list[dict[str, Any]], refusals: list[ToolRefusal]) -> list[int | None]:
    """The trace index of each refusal: the step it was recorded at, else the next failed call of its tool with its
    code."""
    numbered = {step.get("step"): at for at, step in enumerate(trace) if step.get("step") is not None}
    at_step: list[int | None] = []
    position = 0
    for one in refusals:
        if one.step is not None:
            at_step.append(numbered.get(one.step))
            continue
        found = None
        while position < len(trace):
            step = trace[position]
            position += 1
            if (step.get("kind") == "tool" and not step.get("ok") and step.get("tool") == one.tool
                    and step.get("refusal_code") == one.code):
                found = position - 1
                break
        at_step.append(found)
    return at_step


#: Refusals saying a measure is not recorded for the objects asked: a later read of them shows what is.
NOT_RECORDED_CODES = frozenset({"unknown_measure", "unknown_family"})
#: Tools that read measured values or configuration from NG, not ones that derive from an earlier read.
MEASURING_TOOLS = frozenset({"read_metrics", "read_table", "read_series", "read_properties", "read_capacity_table",
                             "distribution"})


def reads_after(trace: list[dict[str, Any]], refusals: list[ToolRefusal], store: RefStore,
                tctx: ToolCtx) -> list[tuple[str, ...]]:
    """For each refusal saying a measure is not recorded, the reads of NG the turn made after it of the same
    platform and kind it named; none for any other refusal."""
    out: list[tuple[str, ...]] = []
    for one, index in zip(refusals, _refusal_steps(trace, refusals)):
        grains = _grains_refused(one, store, tctx) if one.code in NOT_RECORDED_CODES else set()
        made: list[str] = []
        for step in trace[index + 1:] if index is not None and grains else ():
            if step.get("kind") != "tool" or not step.get("ok") or step.get("tool") not in MEASURING_TOOLS:
                continue
            made += [str(ref) for ref in step.get("refs_out") or [] if str(ref).startswith("r_")
                     and _grains_read(str(ref), store, tctx) & grains]
        out.append(tuple(made))
    return out


def _grains_refused(refused: ToolRefusal, store: RefStore, tctx: ToolCtx) -> set[tuple[str, str]]:
    """The (platform, kind) a refusal named: its detail's, else those of the objects and sets its call named."""
    detail = refused.detail if isinstance(refused.detail, dict) else {}
    named = {(str(one[0]), str(one[1])) for one in detail.get("grains") or []
             if isinstance(one, (list, tuple)) and len(one) == 2}
    if isinstance(detail.get("platform"), str) and isinstance(detail.get("kind"), str):
        named.add((detail["platform"], detail["kind"]))
    return named or _grains_of_refs(refused.refs, store, tctx)


def _grains_read(ref: str, store: RefStore, tctx: ToolCtx) -> set[tuple[str, str]]:
    """The (platform, kind) a result was read for: its scope's, else those of its set and objects."""
    try:
        result = store.get_result(tctx.call, ref)
    except Refusal:
        return set()
    scope = result.subject.scope if isinstance(result.subject.scope, dict) else {}
    platforms = [one for one in [scope.get("platform"), *(scope.get("platforms") or [])] if isinstance(one, str)]
    if platforms and isinstance(scope.get("kind"), str):
        return {(platform, scope["kind"]) for platform in platforms}
    refs = [*result.subject.object_refs, *([result.subject.selection_ref] if result.subject.selection_ref else [])]
    return _grains_of_refs(refs, store, tctx)


def _grains_of_refs(refs: Iterable[str], store: RefStore, tctx: ToolCtx) -> set[tuple[str, str]]:
    out: set[tuple[str, str]] = set()
    for ref in refs:
        try:
            if is_ref(ref, "o"):
                held = store.get_object_ref(tctx.call, ref)
                out.add((held.platform, held.kind))
            elif is_ref(ref, "s"):
                out |= {(one.platform, one.kind) for one in store.get_selection(tctx.call, ref).grains}
        except Refusal:
            continue
    return out


def put_right_reads(trace: list[dict[str, Any]], refusals: list[ToolRefusal], store: RefStore,
                    tctx: ToolCtx) -> list[str | None]:
    """For each refusal, the result of a later same-tool call that read what it refused (the model put its call
    right, so that read answers instead), or None."""
    at_step = _refusal_steps(trace, refusals)
    out: list[str | None] = []
    for one, index in zip(refusals, at_step):
        read = None
        if index is not None and one.code in CALL_WORD_CODES:
            for step in trace[index + 1:]:
                if step.get("kind") != "tool" or step.get("tool") != one.tool or not step.get("ok"):
                    continue
                for ref in step.get("refs_out") or []:
                    if not str(ref).startswith("r_"):
                        continue
                    try:
                        result = store.get_result(tctx.call, str(ref))
                    except Refusal:
                        continue
                    if _asked_the_same(one, step, result):
                        read = str(ref)
                        break
                if read is not None:
                    break
        out.append(read)
    return out


def words_put_right(trace: list[dict[str, Any]], refusals: list[ToolRefusal], store: RefStore | None = None,
                    tctx: ToolCtx | None = None) -> list[bool]:
    """For each refusal of the model's own words that names no object, whether a later call of the same tool
    answered for it: a scope word that names nothing here is put right by any later answer of the tool; one about a
    platform ('hyperv has no host') only by a later read of that platform."""
    out: list[bool] = []
    position = 0
    for one in refusals:
        found = None
        while position < len(trace):
            step = trace[position]
            position += 1
            if (step.get("kind") == "tool" and not step.get("ok") and step.get("tool") == one.tool
                    and step.get("refusal_code") == one.code):
                found = position
                break
        later = [step for step in trace[found:] if step.get("kind") == "tool" and step.get("tool") == one.tool
                 and step.get("ok")] if found is not None else []
        if not later or one.code not in CALL_WORD_CODES or any(str(ref).startswith("o_") for ref in one.refs):
            out.append(False)
            continue
        platform = one.detail.get("platform") if isinstance(one.detail, dict) else None
        out.append(not platform or any(platform in _scope_platforms(store, tctx, step) for step in later))
    return out


def _scope_platforms(store: RefStore | None, tctx: ToolCtx | None, step: dict[str, Any]) -> set[str]:
    """The platforms the results of one tool step were read over."""
    out: set[str] = set()
    for ref in step.get("refs_out") or []:
        if store is None or tctx is None or not str(ref).startswith("r_"):
            continue
        try:
            result = store.get_result(tctx.call, str(ref))
        except Refusal:
            continue
        scope = result.subject.scope if isinstance(result.subject.scope, dict) else None
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        scope = scope or (args.get("scope") if isinstance(args.get("scope"), dict) else {}) or {}
        out |= {str(one) for one in [scope.get("platform"), *(scope.get("platforms") or [])] if one}
    return out


#: Reads whose rows are the objects themselves, as NG lists them: a table of all of them still says them.
LISTING_TOOLS = frozenset({"list_objects", "combine_selections", "narrow_selection"})


def better(second: Composed, left: list[Gap], first: Composed, gaps: list[Gap], *,
           env: ComposeEnv | None = None) -> bool:
    """A repair must improve correctness or coverage without losing verified parts or adding failures/gaps."""
    first_failed = sum(not part.claim["verification"]["passed"] for part in first.parts)
    second_failed = sum(not part.claim["verification"]["passed"] for part in second.parts)
    def roots(ref: str, visited: frozenset[str] = frozenset()) -> frozenset[str]:
        if env is None or ref in visited:
            return frozenset([ref])
        try:
            parents = env.store.get_selection(env.ctx, ref).origin.derived_from
        except Refusal:
            return frozenset([ref])
        return frozenset(one for parent in parents for one in roots(parent, visited | {ref})) if parents else frozenset([ref])

    def evidence(composed: Composed) -> list[dict[str, Any]]:
        from ..compose.asked import _gives
        from ..compose.declared import off_card

        out = []
        for part in composed.parts:
            claim = part.claim
            if not claim["verification"]["passed"] or claim["kind"] in ("unavailable", "question"):
                continue
            if composed is first and env is not None and env.asked and not any(
                    _gives(env, item, part) for item in env.asked):
                continue  # A true GHz value does not discharge the request for a core total.
            if composed is first and off_card(env, part):
                continue  # a ranking by another measure than the card's answers another question
            kind = ("measurement" if claim["kind"] in ("value", "comparison") else
                    "set" if claim["kind"] in ("count", "none_passed", "absence") else claim["kind"])
            refs = refs_in({key: claim.get(key) for key in ("subject", "measure_ref", "property")})
            sources = set(claim["source"]["result_refs"])
            scopes = set()
            recipes = []
            if env is not None:
                for ref in sources:
                    result = env.store.get_result(env.ctx, ref)
                    recipes.append((result.tool, result.recipe.args))
                    if result.subject.scope is not None:
                        scopes.add(sha256_of(result.subject.scope))
            common = {"kind": kind, "refs": {ref for ref in refs if not ref.startswith("s_")},
                        "sets": {ref for ref in refs if ref.startswith("s_")},
                        "roots": {one for ref in refs if ref.startswith("s_") for one in roots(ref)},
                        "sources": sources, "scopes": scopes,
                        "recipes": recipes,
                        "mode": claim.get("values_mode"),
                        "gaps": set(coverage_gaps(Composed(parts=[part]), env)) if env is not None else set()}
            if claim["kind"] == "comparison":
                for side in claim["sides"]:
                    window = side.get("window") or {}
                    out.append({**common, "refs": {side["object_ref"], claim["measure_ref"]},
                                "window": (window.get("from"), window.get("to"))})
            else:
                window = claim.get("window") or {}
                out.append({**common, "window": (window.get("from"), window.get("to"))})
        return out

    kept = evidence(second)
    def contains_args(old, new):
        return (isinstance(new, dict) and all(key in new and contains_args(value, new[key])
                for key, value in old.items())) if isinstance(old, dict) else old == new

    def whole_over(old_sets: set[str], new_sets: set[str]) -> bool:
        """A set read again over every member of an old one (a table of it): the old set is still said."""
        for new_ref in new_sets:
            try:
                held = env.store.get_selection(env.ctx, new_ref)
                over = [env.store.get_selection(env.ctx, ref) for ref in set(held.origin.derived_from) & old_sets]
            except Refusal:
                continue
            if any(held.complete and one.complete and held.total_count == one.total_count
                   and set(held.item_ids) == set(one.item_ids) for one in over):
                return True
        return False

    def supports(old, new):
        if (old["kind"] == new["kind"] == "set" and env is not None and old["recipes"]
                and all(tool in LISTING_TOOLS for tool, _args in old["recipes"])
                and whole_over(old["sets"], new["sets"])):
            return True  # a listing kept whole by the table read over it
        same_read = bool(old["sources"]) and old["sources"] <= new["sources"]
        if old["kind"] == "state" and new["kind"] == "set" and same_read:
            return True  # A health table/verdict contains the individual states of the same result.
        if old["kind"] != new["kind"] or old["window"] != new["window"] or not old["refs"] <= new["refs"]:
            return False
        if old["mode"] and new["mode"] and old["mode"] != new["mode"]:
            return False
        if old["kind"] != "set" or same_read:
            return True
        repaired_here = (old["gaps"] - new["gaps"]) & (set(gaps) - set(left))
        if repaired_here and old["recipes"] and all(
                any(tool == new_tool and contains_args(args, new_args) for new_tool, new_args in new["recipes"])
                for tool, args in old["recipes"]):
            return True  # The same read with the missing requested filter is a coverage repair.
        same_recipes = bool(old["recipes"]) and all(recipe in new["recipes"] for recipe in old["recipes"])
        return same_recipes and ((bool(old["roots"]) and old["roots"] <= new["roots"])
                or (bool(old["scopes"]) and old["scopes"] <= new["scopes"]))

    preserves = all(any(supports(old, new) for new in kept) for old in evidence(first))
    # One verified comparison can retain two values; a different value cannot replace a lost subject.
    return (preserves and second_failed <= first_failed
            and (len(left) <= len(gaps) or first.verified == 0)
            and (second_failed < first_failed or len(left) < len(gaps)))


#: Evidence families whose rows are records a reader found about what it was read for.
RECORD_FAMILIES = frozenset({"rule_events", "device_events", "logs", "config_changes"})
#: Claim kinds that state nothing was found, or nothing about the data.
NOTHING_FOUND = frozenset({"absence", "none_passed", "unavailable", "question", "about", "doc_answer"})


def _verified_read(env: ComposeEnv, part: Part) -> Result | None:
    """The primary read of a verified part, or None."""
    refs = part.claim["source"].get("result_refs") or []
    if not part.claim["verification"]["passed"] or not refs:
        return None
    try:
        return env.store.get_result(env.ctx, refs[0])
    except Refusal:
        return None


def _found_read(env: ComposeEnv, part: Part) -> Result | None:
    """The record read a verified part states something it found in, or None."""
    from ..compose.evidence import _TOOL_EVIDENCE

    count = part.claim.get("count")
    if (part.claim["kind"] in NOTHING_FOUND or part.nothing is not None
            or (isinstance(count, (int, float)) and count <= 0)):
        return None
    result = _verified_read(env, part)
    return result if result is not None and _TOOL_EVIDENCE.get(result.tool) in RECORD_FAMILIES else None


def repair_beside(second: Composed, first: Composed, gaps: list[Gap], env: ComposeEnv) -> Composed | None:
    """The repair's verified new parts beside the first answer, when together they close a gap the first left and lose
    nothing of it: a source read on request adds to what the first answer said, it need not replace it."""
    held = [part.claim["source"].get("result_refs") for part in first.parts]
    new = [part for part in second.parts if part.claim["verification"]["passed"]
           and part.claim["kind"] not in ("unavailable", "question")
           and part.claim["source"].get("result_refs") not in held]
    if not new:
        return None
    joined = Composed(parts=[*first.parts, *new], questions=first.questions, notes=first.notes,
                      known=[*first.known, *(one for one in second.known if one not in first.known)],
                      times=first.times)
    return joined if better(joined, coverage_gaps(joined, env), first, gaps, env=env) else None


def found_beside(second: Composed, first: Composed, gaps: list[Gap], env: ComposeEnv) -> Composed | None:
    """Asking for a missing source must not lose the records the first answer already found about the ask."""
    from ..compose.asked import _about_set, _named_refs, asked_of, order_by_ask

    items = asked_of(env.asked, env)
    if not items or not any(gap.form == "evidence" for gap in gaps):
        return None
    # what the repair says of a reader over the same subject replaces what the first answer said of it
    said = [read for part in second.parts if (read := _verified_read(env, part)) is not None]
    named = sorted(_named_refs(env))
    kept = [part for part in first.parts if (read := _found_read(env, part)) is not None
            and not any(one.tool == read.tool and one.subject == read.subject for one in said)
            and any(_about_set(env, [part], item["about"] or named) for item in items)]
    if not kept:
        return None
    times = second.times
    if times is not None and first.times is not None and times.zone is None:
        times = replace(times, zone=first.times.zone)
    extended = Composed(parts=kept + second.parts, questions=list(second.questions),
                        notes=[*second.notes, f"{len(kept)} part(s) of what the first answer found were kept beside "
                                              "the repair"],
                        known=sorted(set(first.known) | set(second.known)), times=times)
    order_by_ask(env, extended)
    return extended


#: At most this many names of rows the turn read are kept apart from the words of the sentence.
MAX_NAMES_HELD = 2_000


def held_names(tctx: ToolCtx, store: RefStore, fresh: Iterable[str],
               answered: Iterable[tuple[str, Any]] = ()) -> list[str]:
    """Names the turn holds (objects, and the rows its reads listed), and the names its searches found whole though
    they kept none (`answered`): a word said inside one is part of that name."""
    from ..compose.asked import found_names  # the composer reads the same names

    try:
        names = [one.name for one in store.list_object_refs(tctx.call) if one.name]
    except Refusal:
        names = []
    names += found_names(answered, tctx.sentence)
    for _result, _data, rows in _turn_rows(tctx, store, fresh):
        names += [str(row["name"]) for row in rows if isinstance(row.get("name"), str) and row["name"]]
        if len(names) >= MAX_NAMES_HELD:
            break
    return list(dict.fromkeys(names))[:MAX_NAMES_HELD]


def listed_under(calls: CodeCalls, obj: ObjectRef, kind: str) -> tuple[str | None, str | None]:
    """The set of the objects of the kind under the object (listed under it as its container, else its children),
    or None and what XorMon answered."""
    refused = None
    for name, args in (("list_objects", {"scope": {"kind": kind, "container_ref": obj.ref}}),
                       ("relations", {"object_ref": obj.ref, "direction": "children", "kind": kind})):
        made, said = _listed(calls, name, args)
        if made:
            return made, None
        refused = refused or said
    return None, refused


def listed_whole(calls: CodeCalls, platform: str, kind: str) -> tuple[str | None, str | None]:
    """The set of every object of the kind on the platform, or None and what XorMon answered."""
    return _listed(calls, "list_objects", {"scope": {"kind": kind, "platform": platform}})


def _listed(calls: CodeCalls, name: str, args: dict[str, Any]) -> tuple[str | None, str | None]:
    """One listing code makes: its set when it holds something, else XorMon's refusal (or that it listed none)."""
    refusals = len(calls.result.refusals)
    answer = calls.call(name, args) or {}
    ref = (answer.get("refs_out") or {}).get("selection_ref")
    if ref and (answer.get("summary") or {}).get("count", 1):
        return ref, None
    refused = calls.result.refusals[refusals:]
    return None, refused[-1].message if refused else "XorMon listed none"


def model_check_line(adapter: Any) -> str | None:
    """Trace line about the model's connection check (admitted or not, per-part results); None if there was no check."""
    check = getattr(adapter, "connection_check", None)
    verification = getattr(check, "verification", None) if check is not None else None
    if verification is None:
        return None
    verified = verification.verified if isinstance(verification.verified, dict) else {}
    parts = []
    for one in verified.get("checks") or []:
        if isinstance(one, dict) and one.get("name"):
            parts.append(f"{one['name']} {'ok' if one.get('ok') else 'failed'}")
    said = "admitted" if verification.admitted else "not admitted"
    return f"model check: {said}" + (f" ({', '.join(parts)})" if parts else "")


@dataclass
class _Setup:
    runtime: Runtime
    adapter_factory: AdapterFactory
    registry: Callable[[], Registry]
    tool_names: Iterable[str] | None
    environ: Mapping[str, str] | None


def run_turn(request: AskRequest, runtime: Runtime, *, adapter_factory: AdapterFactory | None = None,
             registry: Registry | None = None, tool_names: Iterable[str] | None = None,
             environ: Mapping[str, str] | None = None) -> dict[str, Any]:
    """Run one user turn and answer its Message. The keyword args are for tests/replays: a stand-in model, a
    registry of stand-in tools, the tools to offer, and where the dev override is read from."""
    store = _store_of(runtime)
    refuse_if_not_held(store, request)
    rows = composer_rows(runtime, request)  # confirms editor picks before any thread or turn exists
    setup = _Setup(runtime=runtime, adapter_factory=adapter_factory or make_adapter,
                   registry=(lambda: registry) if registry is not None else default_registry,
                   tool_names=list(tool_names) if tool_names is not None else None, environ=environ)
    picked = pick_model(request, environ)  # chosen before the turn starts: it runs by this model's own time limit
    limit = picked.limit("turn_timeout_s") if isinstance(picked, ModelChoice) else None
    book = book_for(store, clock=runtime.clock)
    return book.run(request, lambda handle: _TurnWork(handle, setup, picked, composer_rows=rows).run(),
                    turn_timeout_s=limit)


def pick_model(request: AskRequest, environ: Mapping[str, str] | None) -> ModelChoice | ModelUnusable:
    """The model of the turn, or why none can be used (the turn then answers that without asking any model)."""
    channel = request.context.channel
    try:
        config = model_config_for(request.credentials.model, channel, environ)
        return choose_model(config, reasoning_effort=reasoning_override(channel, environ))
    except ModelUnusable as exc:
        return exc


def waiting_note(choice: ModelChoice) -> str | None:
    """What the person reads while the model is asked: how long a local model may take; None for a hosted one."""
    if not is_local(choice.profile):
        return None
    return LOCAL_MODEL_NOTE.format(minutes=math.ceil(choice.limit("turn_timeout_s") / 60))


def prompt_profile_of(choice: ModelChoice, configured: str) -> str:
    """The turn's prompt profile: the model's own (a trained model gets the form it was trained on), else the
    configured one; the trained form has no tool descriptions, so a hosted model is never sent it."""
    own = choice.shape.get("prompt_profile")
    if own:
        return str(own)
    return "full" if configured == trained_prompt.PROFILE and not is_local(choice.profile) else configured


def form_sha256(choice: ModelChoice, configured: str, adapter: Any = None) -> str | None:
    """model_visible_sha256 (trained_prompt) of the form the model is sent under its profile; None when that is not
    the trained form."""
    if prompt_profile_of(choice, configured) != trained_prompt.PROFILE:
        return None
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry), profile=trained_prompt.PROFILE)
    request = {**first_request(tools, choice),
               "messages": [chat_message("system", instructions(COMPOSED_KINDS, profile=trained_prompt.PROFILE))]}
    return trained_prompt.model_visible_sha256(body_of_model(choice, adapter)(request))


def in_background(work: Callable[[], Any]) -> None:
    """Runs `work` on a daemon thread of its own, off the turn's time; a thread that cannot start costs nothing."""
    try:
        threading.Thread(target=work, name="keep-loaded", daemon=True).start()
    except RuntimeError as exc:
        LOG.warning("the after-turn request could not start: %s", exc)


def first_request(tools: list[dict[str, Any]], choice: ModelChoice) -> dict[str, Any]:
    """The AdapterRequest the loop sends first, without messages: tools offered, a tool call required, output ceiling."""
    return {"profile_id": choice.profile_id, "messages": [], "tools": list(tools), "tool_choice": "required",
            "max_output_tokens": choice.limit("max_output_tokens"), "stream": False,
            "metadata": {"thread_id": None, "turn_seq": None, "call_no": 1}}


def body_of_model(choice: ModelChoice, adapter: Any = None) -> Callable[[dict[str, Any]], dict[str, Any]]:
    """The request body as the provider receives it: the turn's adapter, or a fresh one of the same protocol."""
    body_of = getattr(adapter, "body_of", None)
    if callable(body_of):
        return body_of
    make = ADAPTERS.get(choice.protocol)
    if make is not None:
        return make(choice).body_of
    return lambda request: request


def chat_request_tokens(choice: ModelChoice, tools: list[dict[str, Any]], adapter: Any = None, *,
                        profile: str = "full") -> int:
    """What the chat's smallest request (instructions + tools) takes of the model's context, counted the way every
    request is counted before sending (pyxbotagent.adapters.fit)."""
    request = {**first_request(tools, choice),
               "messages": [chat_message("system", instructions(COMPOSED_KINDS, profile=profile), cache_boundary=True),
                            chat_message("user", "")]}
    return fit.needed(choice, fit.estimate(body_of_model(choice, adapter)(request)))


def question_said(request: AskRequest) -> str:
    """The turn's question for the log: the sentence, or which option a click picked."""
    if request.message:
        return request.message
    answer = request.answer_to
    if answer is None:
        return ""
    typed = f", typed {answer.free_text}" if answer.free_text else ""
    return f"(click: option {answer.option_id or '-'} of {answer.question_id}{typed})"


def model_said(picked: ModelChoice | ModelUnusable) -> str:
    return picked.summary() if isinstance(picked, ModelChoice) else f"none ({picked.code})"


def page_said(page: PageContext | None) -> str | None:
    """The kind of page the chat was opened from (never its item id), or None."""
    if page is None:
        return None
    return "/".join(one for one in (page.platform, page.kind) if one) or "a page"


def turn_secrets(request: AskRequest) -> list[str | None]:
    """What this turn's log lines must never show: its keys and the signed parts of its context."""
    creds, ctx = request.credentials, request.context
    return [creds.ng_api_key, creds.model.api_key if creds.model is not None else None, ctx.nonce, ctx.signature]


class _TurnWork:
    def __init__(self, handle: TurnHandle, setup: _Setup, picked: ModelChoice | ModelUnusable, *,
                 composer_rows: Mapping[str, dict[str, Any]] | None = None) -> None:
        self.handle = handle
        self.setup = setup
        #: The model of the turn, chosen before the turn started, or why none can be used.
        self.picked = picked
        #: What the person reads while the model is asked (a local model is slower).
        self.waiting_note: str | None = None
        self.ctx = handle.ctx
        self.seq = handle.seq
        self.catalog = setup.runtime.catalog or _NoCatalog()
        self.env = ComposeEnv(ctx=handle.ctx, store=handle.store, ng=None, clock=handle.clock, turn_seq=handle.seq,
                              catalog=self.catalog)
        self.trace: list[dict[str, Any]] = []
        self.usage: Usage | None = None
        self.profile_id: str | None = None
        self.keep_questions: set[str] = set()
        #: What the model reads about the page the chat was opened from.
        self.page_said: str | None = None
        #: NG's rows of the objects picked in the editor, confirmed before the turn started.
        self.composer_rows: dict[str, dict[str, Any]] = dict(composer_rows or {})
        self.picked_said: str | None = None
        #: The conversation and what was offered, kept for the one round where the model may fix its drafts.
        self.messages: list[dict[str, Any]] | None = None
        self.adapter: ChatAdapter | None = None
        self.tools: list[dict[str, Any]] = []
        self.registry: Registry | None = None
        self.window: TurnWindow | None = None
        #: What the tool calls of this turn may be about, decided once by the first round and held in the second.
        self.binding: TurnBinding | None = None
        #: The model calls made so far in this turn: a second round numbers its calls on from them.
        self.model_calls = 0
        self.put_right_done = False
        self.task_asked: list[Any] | None = None
        self.task_constraints: dict[int, dict[str, Any]] = {}
        #: Calls refused this turn for a window nobody named: the put-right round refuses them again.
        self.unnamed_refused: dict[str, Any] = {}
        self.task_plans: dict[int, dict[str, Any]] = {}
        self.aggregate_attempted = False
        #: Every refusal the tools answered in this turn, in order, across both rounds.
        self.tool_refusals: list[ToolRefusal] = []
        self.model_checked = False
        #: How the last loop round ended and what the composer noted, for the turn's end line in the log.
        self.loop_end: str | None = None
        self.composed_notes: list[str] = []
        #: The language compose_answer named for the person's sentence (the latest round's).
        self.language: str | None = None
        #: The question card of the turn, held across both rounds; None unless the switch declare_first is on.
        self.declaration: Declaration | None = None
        #: The unavailable reasons the model's drafts gave in this turn, across both rounds.
        self.reasons: list[Any] = []

    def check(self, summary: str, *, ok: bool = True, code: str | None = None,
              refs_out: list[str] | None = None) -> None:
        self.trace.append({"step": len(self.trace) + 1, "kind": "check", "tool": None, "summary": summary[:300],
                           "refs_in": [], "refs_out": list(refs_out or []), "ms": 0, "ok": ok,
                           "refusal_code": code})
        check_logged(summary, ok=ok, code=code)

    def run(self) -> TurnOutput:
        handle = self.handle
        with turnlog.turn_traced(tag=handle.message_id[:8], thread_id=self.ctx.thread_id, seq=self.seq,
                                 question=question_said(handle.request), model=model_said(self.picked),
                                 page=page_said(handle.request.page_context),
                                 secrets=turn_secrets(handle.request)):
            output = self._run()
            turnlog.turn_ended(output.message, rounds=self.model_calls, end=self.loop_end, notes=self.composed_notes)
            self.keep_model_loaded()
            return output

    def keep_model_loaded(self) -> None:
        """A model whose shape asks to stay loaded (keep_alive) is asked so once its turn is over."""
        keep = getattr(self.adapter, "keep_loaded", None)
        if callable(keep) and isinstance(self.picked, ModelChoice) and self.picked.shape.get("keep_alive"):
            in_background(keep)

    def _run(self) -> TurnOutput:
        handle, env = self.handle, self.env
        if isinstance(self.picked, ModelUnusable):
            exc = self.picked
            self.check(f"model: {exc.message}", ok=False, code=exc.code)
            return self.finish(unavailable_answer(env, exc.code, exc.message, rule="R-MODEL"))
        choice = self.picked
        self.waiting_note = waiting_note(choice)
        self.profile_id = choice.profile_id
        env.state_freshness_s = choice.limit("state_freshness_s")
        if choice.config.source == "env-override":
            self.check(f"model from the environment override: {choice.summary()}")

        factory = self.setup.runtime.ng_factory
        if factory is None:
            reason = "no NG client is installed in this service, so nothing was read"
            self.check(reason, ok=False, code="ng_not_configured")
            return self.finish(unavailable_answer(env, "ng_not_configured", reason))
        try:
            # this reserve only covers the composer's own reads; the loop holds tool calls to a larger reserve
            client = factory(self.ctx, handle.request.credentials)
            env.ng = keeping_pages(TimedNg(client, handle.remaining_s, reserve_s=COMPOSE_RESERVE_S), self.ctx)
        except Refusal as exc:
            self.check(f"NG client: {exc.message}", ok=False, code=exc.code)
            return self.finish(unavailable_answer(env, exc.code, exc.message))

        page = handle.request.page_context
        if page is not None and page.item_id:
            turn_progress().step("waiting_ng", PAGE_OBJECT_NOTE)
        obj, self.page_said = page_object(handle.tool_ctx(self.catalog), handle.store, env.ng, page,
                                          turn_seq=self.seq)
        if page is not None and page.item_id:
            # never the id: the trace is shown
            self.check("page: the sentence names its own scope" if self.page_said == PAGE_NOT_SUBJECT else
                       f"page: its object is {obj.ref}" if obj is not None else "page: its object is not held",
                       ok=obj is not None or self.page_said == PAGE_NOT_SUBJECT)
        if handle.request.bindings:
            picks = picks_in_turn(handle.tool_ctx(self.catalog), handle.store, env.ng, self.composer_rows,
                                  handle.request.bindings, turn_seq=self.seq)
            for note in picks.notes:
                self.check(note)
            for summary, refs in picks.checks:
                self.check(summary, refs_out=refs)
            self.picked_said = picks.said

        resolution = resolve_answer(store=handle.store, durable=handle.durable, ctx=self.ctx, turn_seq=self.seq,
                                    request=handle.request, catalog=self.catalog, now_ms=handle.clock())
        for note in resolution.notes:
            self.check(note)
        if resolution.answered:
            self.keep_questions.add(resolution.answered)
            if not handle.request.message:
                # a click carries no sentence, so tools read the original question's words plus the option's own
                said = [self.period_words(resolution.answered), *resolution.picked]
                handle.said_before = "\n".join(one for one in said if one) or None
        if resolution.ask_again is not None:
            env.names = self.names()  # so its options are labelled the same as any composed answer
            return self.finish(question_again(resolution.ask_again, env))

        loop = self.ask_model(choice, resolution.notes, answered=resolution.answered)
        self.take(loop)
        if self.declaration is not None and self.declaration.card is None:
            self.check("question card: none was declared, so the answer is checked as without one", ok=False)
        # only a turn with words of its own (a sentence or an answered question) picks a statistic for the composer
        env.said = self.window.said if self.window.sentence is not None else None
        env.sentence = self.window.sentence
        env.unmonitored = self.vendors_unmonitored()
        if loop.end == "composed":
            turn_progress().step("composing", CHECKING_NOTE)
            env.names = self.names()
            env.asked, env.named = loop.asked, self.scope_words()
            env.declared = self.declared(programmatic=loop.programmatic)
            composed = compose_answer(loop.drafts or [], env)
            composed = self.listed_for_repair(composed, loop.drafts or [])
            composed = self.put_right(choice, composed, programmatic=loop.programmatic)
            composed = self.ranked_read(composed)
            composed = self.complete_read(composed)
        elif loop.end == "no_compose":
            env.names = self.names()  # the reads are said by NG's labels, never by keys
            env.named = self.scope_words()
            composed = self.complete_read(model_ended_answer(env), ended=True)
        elif loop.end in ("invalid", "timeout"):
            env.names = self.names()
            env.named = self.scope_words()
            composed = model_ended_answer(env, loop.end_code or "internal_error", loop.end_reason or MODEL_ENDED,
                                          failed=[f"R-END: {loop.end}"])
            composed = self.complete_read(composed, ended=True) if loop.end == "invalid" else composed
        else:
            composed = unavailable_answer(env, loop.end_code or "internal_error",
                                          loop.end_reason or "the turn ended without a verified answer", rule="R-END",
                                          failed=[f"R-END: {loop.end}"])
        return self.finish(composed)

    def take(self, loop: LoopResult) -> None:
        """Folds a loop round into the turn: trace, usage, refusals, and results made (already access-checked)."""
        env = self.env
        if loop.task_asked is not None:
            self.task_asked = copy.deepcopy(loop.task_asked)
        self.task_constraints = copy.deepcopy(loop.task_constraints)
        self.task_plans = copy.deepcopy(loop.task_plans)
        self.unnamed_refused = dict(loop.unnamed_refused)
        self.aggregate_attempted = loop.aggregate_attempted
        self.trace += loop.trace
        self.model_calls += loop.model_calls
        self.loop_end = loop.end
        if loop.binding is not None:
            self.binding = loop.binding
        if loop.language is not None:
            self.language = loop.language
        if self.usage is None:
            self.usage = loop.usage
        else:
            for name in ("input_tokens", "cached_input_tokens", "output_tokens", "model_calls"):
                setattr(self.usage, name, getattr(self.usage, name) + getattr(loop.usage, name))
            self.usage.models_seen = list(dict.fromkeys(self.usage.models_seen + loop.usage.models_seen))
        self.tool_refusals += list(loop.refusals)
        self.reasons += [one.get("unavailable_reason") for one in loop.drafts or [] if isinstance(one, dict)]
        read = put_right_reads(self.trace, self.tool_refusals, self.handle.store,
                               self.handle.tool_ctx(self.catalog))
        words = words_put_right(self.trace, self.tool_refusals, self.handle.store, self.handle.tool_ctx(self.catalog))
        env.refusals = [SeenRefusal.of(one.tool, one.code, one.message, refs=one.refs, detail=one.detail,
                                       put_right_by=by, words_put_right=fixed, read_after=after)
                        for one, by, fixed, after in zip(self.tool_refusals, read, words,
                                                         reads_after(self.trace, self.tool_refusals,
                                                                     self.handle.store,
                                                                     self.handle.tool_ctx(self.catalog)))]
        env.answered = env.answered + list(loop.answered)
        env.fresh_results = env.fresh_results | {ref for ref in loop.refs_made if ref.startswith("r_")}
        self.note_model_check()

    def put_right(self, choice: ModelChoice, composed: Composed, *, programmatic: bool = False) -> Composed:
        """Gives the model one chance, before the person reads anything, to fix drafts that failed a meaning check or
        to give what the answer leaves out of the ask; if it sends no new drafts, the first answer stands."""
        problems = fixable_failures(composed)
        gaps = coverage_gaps(composed, self.env)
        if gaps:
            self.check(f"answer check: {len(gaps)} part(s) of the question not given ("
                       + "; ".join(f"{gap.form}: {gap.told}" for gap in gaps) + ")", ok=False)
        elif not problems:
            # the log only: a passed check is not a step the person follows
            check_logged(f"answer check: every part of the question given ({len(composed.parts)} claim(s))", ok=True)
        if not (problems or gaps) or self.messages is None or self.put_right_done:
            return composed
        self.put_right_done = True
        if problems:
            self.check(f"{len(problems)} check(s) of meaning failed; the model is asked once to put its drafts right",
                       ok=False)
        # Correct a failed draft before asking for missing coverage: the two can prescribe opposite reads.
        answer_open_calls(self.messages, problems or [gap.told for gap in gaps], self.results_of_turn(),
                          message=FIX_MESSAGE if problems else COVER_MESSAGE)
        if programmatic:
            self.messages.append(chat_message("system", json.dumps({
                "message": "The programmatic answer did not cover the unchanged request. Complete it using the tools.",
                "asked": self.env.asked, "errors": problems or [gap.told for gap in gaps],
                "results_of_this_turn": self.results_of_turn()})))
        profile = LoopLimits.of_profile(choice.profile)
        limits = LoopLimits(max_model_calls=min(PUT_RIGHT_MODEL_CALLS, profile.max_model_calls),
                            max_tool_calls=min(PUT_RIGHT_TOOL_CALLS, profile.max_tool_calls),
                            request_timeout_s=profile.request_timeout_s, max_output_tokens=profile.max_output_tokens)
        handle = self.handle
        again = run_loop(adapter=self.adapter, profile_id=choice.profile_id, messages=self.messages,
                         tools=self.tools, registry=self.registry, tctx=handle.tool_ctx(self.catalog),
                         store=handle.store, ng=self.env.ng, limits=limits, checkpoint=handle.raise_if_stopped,
                         remaining_s=handle.remaining_s, clock=handle.clock, turn_seq=self.seq,
                         thread_id=self.ctx.thread_id, first_step=len(self.trace) + 1, window=self.window,
                         binding=self.binding, first_call_no=self.model_calls + 1, waiting_note=self.waiting_note,
                         ask_language=False, task_asked=self.task_asked, task_plans=self.task_plans,
                         task_constraints=self.task_constraints, aggregate_attempted=self.aggregate_attempted,
                         unnamed_refused=self.unnamed_refused, declaration=self.declaration,
                         put_right_itself=is_local(choice.profile))
        self.take(again)
        if again.end != "composed":
            self.check(f"the model did not send new drafts ({again.end}); the first answer stands", ok=False)
            return composed
        # same turn, so its words/reads carry over; only what the first answer said/asked is left behind
        first = self.env
        fresh = first.again()
        # the card stays the one declared first; what the drafts cover now includes the round that put them right
        fresh.declared = self.declared(programmatic=again.programmatic)
        # Rewording the requirement cannot turn an incomplete answer into a complete one.
        self.env = fresh
        turn_progress().step("composing", CHECKING_NOTE)
        fresh.names = self.names()  # the second round may have read other platforms/kinds
        fresh.named = self.scope_words()
        second = compose_answer(again.drafts or [], fresh)
        extended = found_beside(second, composed, gaps, fresh)
        if extended is not None and better(extended, coverage_gaps(extended, fresh), composed, gaps, env=fresh):
            return extended
        left = coverage_gaps(second, fresh)
        if better(second, left, composed, gaps, env=fresh):
            return second
        joined = repair_beside(second, composed, gaps, fresh)
        if joined is not None:
            return joined
        self.env = first
        # what a draft sent again said it covers holds for the first answer's claim over the same read too
        first.declared = self.declared(programmatic=programmatic)
        # the log only: what each answer held, so a rule that kept the first can be judged from the trace later
        why = [one[:160] for part in second.parts if not part.claim["verification"]["passed"]
               for one in part.claim["verification"].get("failed") or []][:2]
        check_logged(f"drafts sent again: {second.verified} verified, {second.failed} failed, gaps "
                     f"{sorted({gap.form for gap in left}) or 'none'}; first answer: {composed.verified} verified, "
                     f"{composed.failed} failed, gaps {sorted({gap.form for gap in gaps}) or 'none'}"
                     + (f"; sent again failed: {' | '.join(why)}" if why else ""), ok=False)
        self.check("the drafts sent again give no more of the question; the first answer stands", ok=False)
        return composed

    def listed_for_repair(self, composed: Composed, drafts: list[Any]) -> Composed:
        """A draft failed for a read wider than an object the person named (compose.asked.wider_than_named): before
        the put-right round code lists the objects of the kind under each named object and on each other platform the
        sentence names, and joins them, so that round reads one table over the set it is told (and the code read has
        that set after it). The first answer is composed again over the same drafts; any failure leaves it as it
        stands."""
        from ..compose.asked import wider_than_named

        handle, env = self.handle, self.env
        if (self.messages is None or self.put_right_done or self.registry is None or self.window is None
                or self.binding is None or env.ng is None):
            return composed
        wider = next((found for part in composed.parts if not part.claim["verification"]["passed"]
                      and part.claim["verification"]["rule"] == "R-TOPIC"
                      and (found := wider_than_named(env, part.claim["source"]["result_refs"])) is not None), None)
        if (wider is None or wider.union is not None
                or handle.remaining_s() - COMPOSE_RESERVE_S < MIN_SECONDS_FOR_A_CALL):
            return composed
        kept = (set(env.fresh_results), list(env.refusals), list(env.answered), list(self.tool_refusals))
        calls: CodeCalls | None = None
        try:
            tctx = handle.tool_ctx(self.catalog)
            calls = CodeCalls(registry=self.registry, tools=self.tools, tctx=tctx, store=handle.store, ng=env.ng,
                              clock=handle.clock, turn_seq=self.seq, first_step=len(self.trace) + 1,
                              window=self.window, binding=self.binding, remaining_s=handle.remaining_s,
                              max_calls=MAX_REPAIR_CALLS, end=self.loop_end, task_constraints=self.task_constraints,
                              task_plans=self.task_plans, aggregate_attempted=self.aggregate_attempted)
            calls.note(LISTED_FOR_REPAIR.format(kinds=plural_of(env.names.kind_label(wider.platform, wider.kind)
                                                                or wider.kind),
                                                names=listed_names([one.name for one in wider.named])))
            sets: list[str] = []
            unlisted: dict[str, str] = {}
            # whole platforms first: a refused listing under an object would stop a later one that leaves it out
            for key, held, make in [*((f"{platform}/{kind}", held, lambda platform=platform, kind=kind: listed_whole(
                                        calls, platform, kind))
                                      for (platform, kind), held in zip(wider.others, wider.others_listed)),
                                    *((obj.ref, held, lambda obj=obj: listed_under(calls, obj, wider.kind))
                                      for obj, held in zip(wider.named, wider.under_sets))]:
                made, refused = (held, None) if held else make()
                if made:
                    sets.append(made)
                else:
                    unlisted[key] = refused or "XorMon listed none"
            joined = sets[0] if sets else None
            for other in sets[1:]:
                answer = calls.call("combine_selections", {"op": "union", "a": joined, "b": other})
                joined = ((answer or {}).get("refs_out") or {}).get("selection_ref")
                if not joined:
                    break
            self.take(calls.result)
            calls = None
            # the set code itself listed for the objects the person named: a code read may take it as the one asked
            self.repair_set = joined
            # code's own refusals are no reason of the answer: the trace keeps them, the turn does not
            self.env.refusals, self.tool_refusals = kept[1], kept[3]
            fresh = self.env.again()
            fresh.names = self.names()
            fresh.unlisted = unlisted
            again = compose_answer(drafts, fresh)
            self.env = fresh
            return again
        except TurnStopped:
            raise
        except Exception:  # noqa: BLE001 - listing for the put-right never costs the answer
            LOG.exception("listing for the put-right failed; the answer stands")
            if calls is not None:
                self.trace += calls.result.trace
        self.env = env
        env.fresh_results, env.refusals, env.answered, self.tool_refusals = kept
        return composed

    def ranked_read(self, composed: Composed) -> Composed:
        """After the put-right round, a ranking the model still made by hand is read by code with the read_table call
        R-ORDER names and composed as that ranking; any failure leaves the answer as it stands."""
        from .code_read import gave_no_data

        handle, env = self.handle, self.env
        if (not self.put_right_done or self.registry is None or self.window is None or self.binding is None
                or env.ng is None or not composed.failed):
            return composed
        found = next((match for part in composed.parts for reason in part.claim["verification"].get("failed") or []
                      if str(reason).startswith("R-ORDER") for match in [RANKED_CALL.search(str(reason))] if match),
                     None)
        if found is None or handle.remaining_s() - COMPOSE_RESERVE_S < MIN_SECONDS_FOR_A_CALL:
            return composed
        kept = (set(env.fresh_results), list(env.refusals), list(env.answered), list(self.tool_refusals))
        calls: CodeCalls | None = None
        try:
            args = json.loads(found.group(1))
            tctx = handle.tool_ctx(self.catalog)
            calls = CodeCalls(registry=self.registry, tools=self.tools, tctx=tctx, store=handle.store, ng=env.ng,
                              clock=handle.clock, turn_seq=self.seq, first_step=len(self.trace) + 1,
                              window=self.window, binding=self.binding, remaining_s=handle.remaining_s, max_calls=1,
                              end=self.loop_end, task_constraints=self.task_constraints, task_plans=self.task_plans,
                              aggregate_attempted=self.aggregate_attempted)
            calls.note(RANKED_READ_NOTE)
            self.binding.offered.update(ref for column in args.get("columns") or [] for ref in column)
            answer = calls.call("read_table", args)
            self.take(calls.result)
            calls = None
            table = ((answer or {}).get("refs_out") or {}).get("result_ref")
            if table:
                fresh = self.env.again()
                # a ref a draft named before code made it was cached as not held; code's read holds it now
                fresh._access = {ref: hit for ref, hit in fresh._access.items()
                                 if not (isinstance(hit, Refusal) and hit.code == "unknown_ref")}
                fresh.names = self.names()
                fresh.named = self.scope_words()
                again = compose_answer([{"kind": "ranking", "result_refs": [table]}], fresh)
                # the ranking stands in for the parts that ranked by hand; the answer's other parts stay
                call = found.group(1)
                rest = [part for part in composed.parts if not any(
                    str(reason).startswith("R-ORDER") and call in str(reason)
                    for reason in part.claim["verification"].get("failed") or [])]
                joined = replace(composed, parts=[*rest, *again.parts], notes=[*composed.notes, *again.notes],
                                 known=sorted(set(composed.known) | set(again.known)))
                if (not again.failed and not gave_no_data(again)
                        and better(joined, coverage_gaps(joined, fresh), composed, coverage_gaps(composed, env),
                                   env=fresh)):
                    self.env = fresh
                    return joined
                self.check(f"{CODE_READ_SET_ASIDE} it does not put the answer right.", ok=False)
        except TurnStopped:
            raise
        except Exception:  # noqa: BLE001 - the code's own read never costs the answer
            LOG.exception("the ranked read failed; the answer stands")
            if calls is not None:
                self.trace += calls.result.trace
        self.env = env
        env.fresh_results, env.refusals, env.answered, self.tool_refusals = kept
        return composed

    def complete_read(self, composed: Composed, *, ended: bool = False) -> Composed:
        """After the put-right round, or a turn the model ended with no drafts (`ended`), when the answer gives no
        data while this turn listed what the sentence scopes, code reads the measures the sentence names over it as
        one table (agent.code_read) and composes that as the model's drafts are composed; it replaces the answer only
        when better() takes it, and any failure leaves the answer as it stands."""
        from .code_read import NotMade, gave_no_data, nothing_stands, plan_read

        handle, env = self.handle, self.env
        if (not (self.put_right_done or ended) or not handle.request.message or self.registry is None
                or self.window is None or self.binding is None or env.ng is None):
            return composed
        kept = (set(env.fresh_results), list(env.refusals), list(env.answered), list(self.tool_refusals))
        calls: CodeCalls | None = None
        try:
            tctx = handle.tool_ctx(self.catalog)
            try:
                plan = plan_read(env, composed, window=self.window, tctx=tctx, ng=env.ng, reasons=self.reasons,
                                 named_set=getattr(self, "repair_set", None))
            except NotMade as exc:
                if gave_no_data(composed, env) and nothing_stands(env, composed):
                    check_logged(f"code read: not made, {exc}", ok=False)  # the log only
                return composed
            if handle.remaining_s() - COMPOSE_RESERVE_S < MIN_SECONDS_FOR_A_CALL:
                return composed
            gaps = coverage_gaps(composed, env)
            handle.raise_if_stopped()
            calls = CodeCalls(registry=self.registry, tools=self.tools, tctx=tctx, store=handle.store, ng=env.ng,
                              clock=handle.clock, turn_seq=self.seq, first_step=len(self.trace) + 1,
                              window=self.window, binding=self.binding, remaining_s=handle.remaining_s,
                              max_calls=len(plan.listings) + 1, end=self.loop_end,
                              task_constraints=self.task_constraints, task_plans=self.task_plans,
                              aggregate_attempted=self.aggregate_attempted)
            set_ref, table = self.code_table(calls, plan, tctx)
            self.take(calls.result)
            calls = None
            why = "the read was refused" if table is None else None
            if why is None and not self.read_whole(table, plan.size):
                why = "it came back incomplete"
            if why is None:
                plan.mark_assumed(handle.store, self.ctx, table)
                plan.mark_read_by_code(handle.store, self.ctx, table)
                fresh = self.env.again()
                # a ref a draft named before code made it was cached as not held; code's read holds it now
                fresh._access = {ref: hit for ref, hit in fresh._access.items()
                                 if not (isinstance(hit, Refusal) and hit.code == "unknown_ref")}
                fresh.names = self.names()
                fresh.named = self.scope_words()
                fresh.asked = [*(one for one in env.asked or [] if isinstance(one, dict)), plan.asked(set_ref)]
                third = compose_answer(plan.drafts(table), fresh)
                why = ("a check of it failed" if third.failed or gave_no_data(third) else
                       None if better(third, coverage_gaps(third, fresh), composed, gaps, env=fresh) else
                       "it gives no more of the question than the answer")
                if why is None:
                    self.env = fresh
                    return third
            self.check(f"{CODE_READ_SET_ASIDE} {why}.", ok=False)
        except TurnStopped:
            raise
        except Exception:  # noqa: BLE001 - the code's own read never costs the answer
            LOG.exception("the code read failed; the answer stands")
            if calls is not None:
                self.trace += calls.result.trace  # what code read before it failed stays in the trace
        self.env = env
        env.fresh_results, env.refusals, env.answered, self.tool_refusals = kept
        return composed

    def code_table(self, calls: CodeCalls, plan: Any, tctx: ToolCtx) -> tuple[str | None, str | None]:
        """The set code reads (the listing, the turn's union of the listings, or one code makes) and the table it
        read over it; None where a call was refused."""
        calls.note(CODE_READ_NOTE.format(count=plan.size))
        set_ref = plan.union
        if set_ref is None:
            set_ref = plan.listings[0]
            for other in plan.listings[1:]:
                answer = calls.call("combine_selections", {"op": "union", "a": set_ref, "b": other})
                set_ref = ((answer or {}).get("refs_out") or {}).get("selection_ref")
                if not set_ref:
                    return None, None
        if not self.whole_set(set_ref, plan.size):
            return set_ref, None
        refs = plan.refs(tctx, self.handle.store)
        # the sentence's own words named these measures, as a look-up of them would have offered them
        self.binding.offered.update(ref for column in refs for ref in column)
        answer = calls.call("read_table", plan.table_args(set_ref, refs))
        return set_ref, ((answer or {}).get("refs_out") or {}).get("result_ref")

    def whole_set(self, ref: str, size: int) -> bool:
        """The set code reads is held whole, of the size planned."""
        try:
            held = self.handle.store.get_selection(self.ctx, ref)
        except Refusal:
            return False
        return held.complete and held.total_count == size and len(set(held.item_ids)) == size

    def read_whole(self, ref: str, size: int) -> bool:
        """The table came back complete: every member read and every cell confirmed by NG."""
        try:
            result = self.handle.store.get_result(self.ctx, ref)
        except Refusal:
            return False
        return (result.tool == "read_table" and result.complete and result.summary.get("task_complete") is True
                and result.summary.get("count") == size)

    def declared(self, *, programmatic: bool = False) -> Any:
        """The question card and what the drafts said they cover, for the composer; None without a card."""
        return self.declaration.declared(programmatic=programmatic) if self.declaration is not None else None

    def scope_words(self) -> list[AskedWord]:
        """What the sentence says about the scope (classes, platforms and kinds), read once by the tools' own reading
        (asked_scope) from the metadata already held, so NG is not asked; a word inside a name the turn holds is that
        name."""
        from ..tools.identity import asked_scope  # tools load with the registry

        if not self.handle.request.message:
            return []
        tctx = self.handle.tool_ctx(self.catalog)
        return list(asked_scope(tctx, leave_out=held_names(tctx, self.handle.store, self.env.fresh_results,
                                                           self.env.answered)))

    def vendors_unmonitored(self) -> list[str]:
        """What the sentence names in XorMon's dictionary of vendors that this installation monitors nowhere, read
        like scope_words from the metadata already held."""
        from ..tools.identity import vendors_unmonitored  # tools load with the registry

        if not self.handle.request.message:
            return []
        tctx = self.handle.tool_ctx(self.catalog)
        return vendors_unmonitored(tctx, leave_out=lambda: held_names(tctx, self.handle.store, self.env.fresh_results,
                                                                      self.env.answered))

    def results_of_turn(self) -> list[dict[str, str]]:
        """The results this turn's tools made, oldest first, as {result_ref, tool}: what a draft may rest on."""
        held = []
        for ref in sorted(self.env.fresh_results, key=lambda one: (len(one), one)):
            try:
                held.append({"result_ref": ref, "tool": self.handle.store.get_result(self.ctx, ref).tool})
            except Refusal:
                continue
        return held

    def names(self) -> DisplayNames:
        """The frozen names the composer reads; labels the turn's results (label_turn_rows) first, so the composer
        itself never reads NG."""
        handle = self.handle
        tctx = handle.tool_ctx(self.catalog)
        failed = label_turn_rows(tctx, handle.store, self.env.ng, self.env.fresh_results)
        if failed:
            self.check(failed, ok=False)
        return turn_names(tctx, handle.store, self.env.fresh_results)

    def note_model_check(self) -> None:
        """One line in the trace about the check of the model, once per turn, when the adapter carries one."""
        if self.model_checked:
            return
        line = model_check_line(self.adapter)
        if line is not None:
            self.model_checked = True
            self.check(line, ok=line.startswith("model check: admitted"))

    def asked_in(self, answered: str | None) -> int | None:
        """The turn that asked the question the person answers in this one, or None."""
        if not answered:
            return None
        try:
            return self.handle.durable.get_question(self.ctx, answered).turn_seq
        except Refusal:
            return None

    def period_words(self, answered: str | None) -> str | None:
        """Words the turn's window is read from: this turn's sentence, plus the earlier turn's if answering its question."""
        handle, ctx = self.handle, self.ctx
        said = [handle.request.message] if handle.request.message else []
        if answered:
            try:
                asked_in = handle.durable.get_question(ctx, answered).turn_seq
            except Refusal:
                asked_in = None
            if asked_in is not None:
                said += [one.text for one in handle.durable.list_messages(ctx, after_seq=asked_in - 1)
                         if one.seq == asked_in and one.role == "user" and one.text]
        return "\n".join(said) or None

    def check_model_first(self, adapter: Any, choice: ModelChoice, tools: list[dict[str, Any]],
                          limits: LoopLimits, *, request: dict[str, Any] | None = None) -> None:
        """Runs (or reuses) the model's connection check in the first call's own time, so that call is sized by the
        context found; a stand-in model without a check is left alone."""
        prepare = getattr(getattr(adapter, "connection_check", None), "prepare", None)
        if not callable(prepare):
            return
        timeout_s = min(float(limits.request_timeout_s), self.handle.remaining_s() - COMPOSE_RESERVE_S)
        if timeout_s < MIN_SECONDS_FOR_A_CALL:
            return  # the loop ends the turn as out of time before its first call
        if self.waiting_note:
            turn_progress().step("reading", self.waiting_note)
        tokens = (fit.needed(choice, fit.estimate(body_of_model(choice, adapter)(request))) if request is not None
                  else chat_request_tokens(choice, tools, adapter,
                                           profile=prompt_profile_of(choice, self.setup.runtime.config.prompt_profile)))
        prepare(timeout_s, chat_request_tokens=tokens)
        self.handle.raise_if_stopped()

    def note_form(self, choice: ModelChoice, adapter: Any, tools: list[dict[str, Any]],
                  messages: list[dict[str, Any]]) -> None:
        """The log line that names the form the trained model is sent by the hash its training data carries."""
        body = body_of_model(choice, adapter)({**first_request(tools, choice), "messages": messages})
        sent = trained_prompt.model_visible_sha256(body)
        same = sent == trained_prompt.FROZEN_SHA256
        check_logged(f"model form {trained_prompt.PROFILE}: sha256 {sent[:12]}"
                     + ("" if same else f", not the trained {trained_prompt.FROZEN_SHA256[:12]}"), ok=same)

    def examples_said(self) -> str | None:
        """Solved questions like this sentence, when the switch names a pool (agent.examples); a click has none."""
        path = self.setup.runtime.config.examples_file
        sentence = self.handle.request.message
        if not path or not sentence:
            return None
        from .examples import examples_text, for_sentence
        found = for_sentence(path, sentence)
        return examples_text(found) if found else None

    def ask_model(self, choice: ModelChoice, notes: list[str], *, answered: str | None = None) -> LoopResult:
        handle, ctx = self.handle, self.ctx
        registry = self.setup.registry()
        names = offered_tools(registry, self.setup.tool_names)
        profile = prompt_profile_of(choice, self.setup.runtime.config.prompt_profile)
        tools = tool_schemas(registry, names, profile=profile)
        # the trained model never saw the question card
        declaring = self.setup.runtime.config.declare_first and profile != trained_prompt.PROFILE
        if declaring:
            tools = with_question_card(tools, profile=profile)
            self.declaration = Declaration()
        store = handle.store
        open_ones = [one for one in handle.durable.open_questions(ctx) if one.question_id not in self.keep_questions]
        adapter = self.setup.adapter_factory(choice)
        limits = LoopLimits.of_profile(choice.profile)
        # a click carries no sentence: the window reads the same words the tools read (the question's and the option's)
        words = (handle.said_before if not handle.request.message and handle.said_before
                 else self.period_words(answered))
        window = TurnWindow(words, standing=standing_period(store.list_results(ctx)))
        tctx = handle.tool_ctx(self.catalog)
        binding = TurnBinding.of_store(handle.request.message or None, store, tctx, self.seq,
                                       answering=self.asked_in(answered))
        planner = None
        # the card takes the turn's first request, which the planner would replace
        if (not declaring and self.setup.runtime.config.query_route == "aggregate-v1" and "aggregate_objects" in names
                and limits.max_model_calls > 1 and not open_ones and not handle.request.answer_to
                and not handle.request.bindings and not handle.request.page_context):
            from .aggregate_plan import prepare_planner
            planner = prepare_planner(tctx, store, self.env.ng, binding, window)
        self.check_model_first(adapter, choice, tools, limits,
                               request=planner.request(first_request(tools, choice)) if planner else None)
        messages = conversation_messages(
            handle.durable.list_messages(ctx), turn_seq=self.seq, kinds=COMPOSED_KINDS,
            objects=store.list_object_refs(ctx), measures=store.list_measure_refs(ctx),
            selections=store.list_selections(ctx), results=store.list_results(ctx),
            open_question=max(open_ones, key=lambda one: one.turn_seq) if open_ones else None, notes=notes,
            page="\n".join(part for part in (self.page_said, self.picked_said) if part) or None,
            now_ms=handle.clock(), timezone=ctx.timezone,
            sentence=handle.request.message or CLICK_ONLY, loaded=rows_read_of(store, ctx),
            profile=profile, declare_first=declaring, examples=self.examples_said(),
            room=fit.room(choice, first_request(tools, choice), body_of_model(choice, adapter)))
        if profile == trained_prompt.PROFILE:
            self.note_form(choice, adapter, tools, messages)
        # None (not the answered question's words) for a click, so it never re-triggers "show more"
        said = binding.said()
        if said:
            self.check(said)
        self.messages, self.adapter, self.tools, self.registry, self.window = messages, adapter, tools, registry, window
        return run_loop(adapter=adapter, profile_id=choice.profile_id, messages=messages, tools=tools,
                        registry=registry, tctx=tctx, store=store, ng=self.env.ng,
                        limits=limits, checkpoint=handle.raise_if_stopped,
                        remaining_s=handle.remaining_s, clock=handle.clock, turn_seq=self.seq,
                        thread_id=ctx.thread_id, first_step=len(self.trace) + 1,
                        model_note=choice.config.source if choice.config.source == "env-override" else None,
                        window=window, binding=binding, waiting_note=self.waiting_note, planner=planner,
                        allow_listing_recovery=not (open_ones or handle.request.answer_to
                                                    or handle.request.bindings or handle.request.page_context),
                        declaration=self.declaration, put_right_itself=is_local(choice.profile))

    def finish(self, composed: Composed) -> TurnOutput:
        handle, ctx = self.handle, self.ctx
        handle.raise_if_stopped()
        for question in composed.questions:
            handle.store.put_question(ctx, question)
            self.keep_questions.add(question.question_id)
        supersede_open_questions(store=handle.store, durable=handle.durable, ctx=ctx, turn_seq=self.seq,
                                 keep=self.keep_questions)
        for note in composed.notes:
            self.check(note)
        self.composed_notes = list(composed.notes)
        self.trace.append({"step": len(self.trace) + 1, "kind": "compose", "tool": None,
                           "summary": f"composed {len(composed.parts)} claim(s): {composed.verified} verified, "
                                      f"{composed.failed} failed", "refs_in": [], "refs_out": [], "ms": 0,
                           "ok": composed.failed == 0, "refusal_code": None})
        badges = gap_badges(coverage_gaps(composed, self.env))
        message = build_message(composed, thread_id=ctx.thread_id or "", turn_seq=self.seq,
                                created_at=handle.clock(), trace=self.trace, usage=self.usage,
                                turn_ms=handle.elapsed_ms(), extra_badges=badges, known=known_names(self.env),
                                keys={one.key: measure_name(one) for one in handle.store.list_measure_refs(ctx)
                                      if one.key and one.label},
                                message_id=handle.message_id)
        message = self.said_in_language(message)
        return TurnOutput(message=message, usage=self.usage, model_profile_id=self.profile_id)

    def turn_language(self) -> str | None:
        """The language the answer is said in: the one the model named for the sentence; a click keeps the
        language of the conversation's last answer unless the model named another."""
        if self.handle.request.message or not is_english(self.language):
            return self.language
        for record in reversed(self.handle.durable.list_messages(self.ctx)):
            if record.role == "assistant" and isinstance(record.message, dict):
                return language_code(record.message.get("language"))
        return None

    def said_in_language(self, message: dict[str, Any]) -> dict[str, Any]:
        """The finished message in the language of the question, by the turn's own model; English stays as it is,
        and any number, name, unit, time or link the translation changed keeps the English message."""
        language = self.turn_language()
        choice = self.picked
        if is_english(language) or not isinstance(choice, ModelChoice):
            return message
        said = self.translated(choice, message, language, again=False)
        if said.echoed:
            self.check(f"the model handed the texts back in English, not in {language}; asked once more", ok=False)
            said = self.translated(choice, message, language, again=True)
        self.check(said.note, ok=said.ok)
        self.composed_notes.append(said.note)
        return {**said.message, "trace": list(self.trace),
                "usage": self.usage.to_json() if self.usage is not None else None}

    def translated(self, choice: ModelChoice, message: dict[str, Any], language: str, *, again: bool) -> Translation:
        """One pass of the turn's model over the message's texts, while the turn has time for a model call."""
        handle = self.handle
        left = handle.remaining_s() - COMPOSE_RESERVE_S
        if left < MIN_SECONDS_FOR_A_CALL:
            return Translation(message, f"answer kept in English: no time was left to say it in {language}", ok=False)
        turn_progress().step("composing", TRANSLATING_NOTE)
        call_no = self.model_calls + 1
        said = translate(message, language, adapter=self.adapter or self.setup.adapter_factory(choice),
                         profile_id=choice.profile_id, max_output_tokens=choice.limit("max_output_tokens"),
                         timeout_s=min(float(choice.limit("request_timeout_s")), left),
                         metadata={"thread_id": self.ctx.thread_id, "turn_seq": self.seq, "call_no": call_no},
                         known=known_names(self.env), again=again)
        handle.raise_if_stopped()
        if said.response is not None:
            self.note_model_call(choice, said, call_no)
        return said

    def note_model_call(self, choice: ModelChoice, said: Translation, call_no: int) -> None:
        """The translation's model call in the trace, the turn's usage and the store, as the loop keeps its own."""
        response = said.response or {}
        reported = str(response.get("model") or "")
        part = response.get("usage") or {}
        self.model_calls += 1
        if self.usage is None:
            self.usage = Usage()
        _add_usage(self.usage, part)
        self.trace.append({"step": len(self.trace) + 1, "kind": "model", "tool": None,
                           "summary": f"model call {call_no}: {reported or 'model'} -> {SAY_TOOL}", "refs_in": [],
                           "refs_out": [], "ms": max(0, said.ms), "ok": bool(response.get("tool_calls")),
                           "refusal_code": None})
        self.handle.store.record_model_call(self.ctx, ModelCall(
            turn_seq=self.seq, call_no=call_no, profile_id=choice.profile_id, model_reported=reported or "unknown",
            usage=_call_usage(part, reported), finish_reason=str(response.get("finish_reason")),
            latency_ms=max(0, said.ms), request_sha256=sha256_of(said.request or {}), at=self.handle.clock(),
            connection=_connections(response.get("connection"))))
