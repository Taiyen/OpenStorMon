"""Keep an explicit but unresolved subject from disappearing behind successful reads of something else."""

from typing import Any, Callable, Iterable

from ..core.errors import Refusal
from ..core.ids import is_ref
from ..core.parts import RECORDS_ARE, RECORDS_OF
from ..core.scope_ask import MissingAnchor, ScopeAsk
from ..core.words import key_word_groups, matched_words, positions, says, words_of
from .asked import SET_KINDS, _facts, _grains, _named_refs, _read_about, _reads
from .base import OWNER_WORDS, ComposeEnv, Composed, Failed, Part, failed_part, measures_read
from .facts import absence_draft


def _explicit_name(env: ComposeEnv, name: str, summary: dict) -> bool:
    """An explicit naming cue stays binding even when the same words also label a platform."""
    sentence = env.sentence or ""
    if summary.get("name_is_object") or any(says(sentence, f"{cue} {name}") for cue in ("named", "called")):
        return True
    for left, right in (("\"", "\""), ("'", "'"), ("“", "”"), ("‘", "’")):
        after = 0
        while (start := sentence.find(left, after)) >= 0:
            end = sentence.find(right, start + 1)
            if end < 0:
                break
            if words_of(sentence[start + 1:end]) == words_of(name):
                return True
            after = end + 1
    return False


def _platform_read(env: ComposeEnv, name: str, parts: Iterable[Part]) -> bool:
    """A whole platform-label phrase can be resolved by the verified reads of that platform."""
    platforms = {platform for word in ScopeAsk(words=tuple(env.named)).settled() if word.as_ == "platform"
                 and says(name, word.word) for platform in word.platforms
                 if any(says(label, name) for label in (word.label, env.names.platform_label(platform)) if label)}
    return bool(platforms) and any(part.claim["verification"]["passed"]
                                   and part.claim["kind"] not in ("unavailable", "question", "about", "doc_answer")
                                   and any(result.tool not in ("search_objects", "find_by_address")
                                           for result, _data in _reads(env, part))
                                   and platforms & _facts(env, part)[0] for part in parts)


def _label_tokens(label: str) -> list[str]:
    """NG's label cut into its words and its run-together parts ('FortiAP' is Forti and AP)."""
    tokens, current = [], ""
    for ch in label:
        if not ch.isalnum():
            tokens, current = tokens + [current], ""
        elif current and ch.isupper() and current[-1].islower():
            tokens, current = tokens + [current], ch
        else:
            current += ch
    return [one for one in tokens + [current] if one]


def _kinds_read(env: ComposeEnv, result: Any) -> set[tuple[str, str]]:
    """The platform and kind pairs one of the turn's reads covered."""
    out = {(one.platform, one.kind) for one in (result.coverage.platforms if result.coverage else [])
           if one.kind and one.status == "covered"}
    ref = result.subject.selection_ref
    if is_ref(ref, "s"):
        try:
            out |= {(one.platform, one.kind) for one in env.store.get_selection(env.ctx, str(ref)).grains}
        except Refusal:
            pass
    return out


def _abbreviates_a_kind_read(env: ComposeEnv, name: str) -> bool:
    """Words whose initials are the capitals NG's label of a kind this turn read writes for them ('access point' and
    FortiAP) name that kind, not an object."""
    initials = "".join(word[0] for word in words_of(name))
    if len(initials) < 2:
        return False
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool in ("search_objects", "find_by_address"):
            continue
        for platform, kind in _kinds_read(env, result):
            if any(token.isupper() and token.lower() == initials
                   for token in _label_tokens(env.names.kind_label(platform, kind) or "")):
                return True
    return False


def _shortens_a_kind_read(env: ComposeEnv, name: str) -> bool:
    """Words that each begin a word of NG's label of a kind this turn read or are a whole word of its platform's label
    or key ('veeam repo' and Veeam's Repository), at least one of them the kind's, name that kind on that platform, not
    an object. A platform word is never shortened: 'data' begins Datadomain, and 'Data Pool' may be a pool's name."""
    said = [word for word in words_of(name) if len(word) >= 3]
    if len(said) < 2 or len(said) != len(words_of(name)):
        return False
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if result.tool in ("search_objects", "find_by_address"):
            continue
        for platform, kind in _kinds_read(env, result):
            kind_words = words_of(env.names.kind_label(platform, kind) or "") + words_of(kind)
            platform_words = set(words_of(env.names.platform_label(platform) or "") + words_of(platform))
            of_kind = [word for word in said if any(one.startswith(word) for one in kind_words)]
            if of_kind and all(word in of_kind or word in platform_words for word in said):
                return True
    return False


def _spelled_as_near(name: str, summary: dict) -> bool:
    """True when a close name the search found has the name's letters and digits ('morpheus data' and morpheus-data):
    the name then most likely is that object's, never a kind."""
    def letters(text: Any) -> str:
        return "".join(ch for ch in str(text or "").casefold() if ch.isalnum())

    return any(isinstance(one, dict) and letters(one.get("name")) == letters(name)
               for one in summary.get("near_names", []))


def missing_subjects(env: ComposeEnv, *, names_scope: Callable[[str], bool],
                     parts: Iterable[Part] = ()) -> ScopeAsk:
    if not env.sentence:
        return ScopeAsk()
    from ..tools.identity import WORDS_READ_AS  # the tools load with the registry, not with the composer

    latest = {}
    owners = set()
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one)):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        args = result.recipe.args
        scope = result.subject.scope or {}
        owners.update(owner["name"].casefold() for key in OWNER_WORDS
                      if isinstance(owner := scope.get(key), dict) and isinstance(owner.get("name"), str))
        if result.tool != "search_objects" or args.get("name_op", "eq") != "eq":
            continue
        name = args.get("query")
        if isinstance(name, str) and name.strip():
            latest[name.casefold()] = (name, result)
    missing = []
    # A queried fragment counts only when also mentioned outside a longer queried name.
    for key in matched_words(env.sentence, latest):
        name, result = latest[key]
        if result.empty is None or not result.complete or result.row_count != 0:
            continue
        summary = result.summary if isinstance(result.summary, dict) else {}
        explicit = _explicit_name(env, name, summary)
        # words NG's own names read as a platform or a kind are not an object's name the answer must keep
        if not explicit and (names_scope(result.ref) or _platform_read(env, name, parts)
                             or name.casefold() in owners or summary.get(WORDS_READ_AS)
                             or _abbreviates_a_kind_read(env, name)
                             or (_shortens_a_kind_read(env, name) and not _spelled_as_near(name, summary))):
            continue
        near = tuple(one["ref"] for one in summary.get("near_names", [])
                     if isinstance(one, dict) and is_ref(one.get("ref"), "o"))
        missing.append(MissingAnchor(name, result.ref, near))
    return ScopeAsk(anchors=tuple(sorted(_named_refs(env))), missing=tuple(missing),
                    source="sentence" if missing else "none")


def _name_within(env: ComposeEnv, ref: str, missing: Iterable[MissingAnchor]) -> bool:
    """True when the object's own name is a run of the words of one of the missing names."""
    try:
        own = words_of(env.store.get_object_ref(env.ctx, ref).name)
    except Refusal:
        return False
    return bool(own) and any(positions(words_of(one.name), tuple(own)) for one in missing)


def keep_missing_subjects(env: ComposeEnv, composed: Composed, *, names_scope: Callable[[str], bool]) -> None:
    ask = missing_subjects(env, names_scope=names_scope, parts=composed.parts)
    if not ask.missing:
        return
    evidence = {one.result_ref for one in ask.missing}
    choices = {ref for one in ask.missing for ref in one.near_refs}
    named = set(ask.anchors)
    independent = ScopeAsk(words=tuple(env.named)).independent_kinds(
        env.sentence or "", (one.name for one in ask.missing))

    def answers(part: Part) -> bool:
        claim = part.claim
        if not claim["verification"]["passed"] or claim["kind"] == "unavailable":
            return True
        about = _read_about(env, part)
        if claim["kind"] == "question":
            options = {one["object_ref"] for one in claim.get("options", []) if one.get("object_ref")}
            # objects whose own name is a part of the missing name ('Production' in 'vCenter Production') are what it
            # may have meant: asking which of them keeps the name, never replaces it
            return bool(options) and (options <= choices | named or all(
                _name_within(env, ref, ask.missing) for ref in options))
        if claim["kind"] in ("absence", "none_passed") and evidence & set(claim["source"]["result_refs"]):
            return True
        return bool(about & named) or (claim["kind"] in SET_KINDS
                                      and bool(independent & {kind for _platform, kind in _grains(env, part)}))

    kept = [part for part in composed.parts if answers(part)]
    if len(kept) != len(composed.parts):
        composed.notes.append("R-SUBJECT: reads of other objects cannot replace an explicit name not found by NG")
    composed.parts = kept
    question_ids = {part.claim.get("question_id") for part in kept if part.claim["kind"] == "question"}
    composed.questions = [one for one in composed.questions if one.question_id in question_ids]
    env._question_made = bool(composed.questions)
    leading = []
    for anchor in ask.missing:
        existing = [part for part in composed.parts if part.claim["kind"] in ("absence", "none_passed")
                    and anchor.result_ref in part.claim["source"]["result_refs"]
                    and part.claim["verification"]["passed"]]
        if not existing:
            # An independently composed near-name question already leads with the missing name.
            existing = [part for part in composed.parts if part.claim.get("why") == "near_name"
                        and (options := {one["object_ref"] for one in part.claim.get("options", [])
                                         if one.get("object_ref")}) and options <= set(anchor.near_refs)]
        if not existing:
            start = len(composed.parts)
            absence_draft({"kind": "absence", "result_refs": [anchor.result_ref]}, env, composed)
            existing = composed.parts[start:]
        leading += [part for part in existing if not any(part is one for one in leading)]
    composed.parts = leading + [part for part in composed.parts if not any(part is one for one in leading)]


def _measure_words(env: ComposeEnv, part: Part) -> set[str]:
    """Only occurrences inside a longer read measure name lose their competing kind interpretation."""
    sentence = words_of(env.sentence)
    phrases = set()
    for result, _data in _reads(env, part):
        for ref in measures_read(result):
            if ref != part.claim.get("measure_ref"):
                continue
            try:
                measure = env.store.get_measure_ref(env.ctx, ref)
            except Refusal:
                continue
            phrases.update(tuple(words_of(label)) for label in (measure.label, measure.long_label) if label)
            if measure.key:
                phrases.add(tuple(word for group in key_word_groups(measure.key) for word in group))
    spans = [(at, at + len(phrase)) for phrase in phrases for at in positions(sentence, phrase)]
    explained = set()
    for word in env.named:
        if word.as_ != "kind":
            continue
        phrase = tuple(words_of(word.word))
        starts = positions(sentence, phrase)
        if starts and all(any(lo <= at and at + len(phrase) <= hi and hi - lo > len(phrase)
                              for lo, hi in spans) for at in starts):
            explained.add(word.word)
    return explained



def _record_words(env: ComposeEnv, part: Part) -> set[str]:
    """Explain each record-noun occurrence, never a separately requested monitored-object occurrence."""
    reads = _reads(env, part)
    if not reads or reads[0][0].tool not in ("alerts_active", "alert_events", "alert_rules", "platform_events"):
        return set()
    # These are nouns of the NG reader's records, not catalog labels or model-supplied descriptions.
    phrases = {("alert",), ("rule",), ("event",), ("alert", "rule"), ("alert", "event"), ("rule", "alert")}
    if reads[0][0].tool == "alert_rules":
        phrases |= {("alert", "group"), ("alert", "rule", "group"), ("rule", "group"),
                    ("disabled", "group"), ("enabled", "group"), ("configured", "group")}
    sentence = [word.removesuffix("s") for word in words_of(env.sentence)]
    spans = []
    record_terms = {term for phrase in phrases for term in phrase}
    for phrase in phrases:
        for at in positions(sentence, phrase):
            # A shorter overlapping phrase cannot escape an explicit subject qualifier on the full noun.
            start, end = at, at + len(phrase)
            while start and sentence[start - 1] in record_terms:
                start -= 1
            while end < len(sentence) and sentence[end] in record_terms:
                end += 1
            before = sentence[start - 1] if start else None
            after = sentence[end] if end < len(sentence) else None
            if before in ("monitored", "inventory", "kind", "type", "named", "called") or after == "object":
                continue
            if len(phrase) == 1 and before in ("on", "for", "from", "in", "within"):
                continue
            spans.append((at, at + len(phrase)))
    explained = set()
    for word in env.named:
        if word.as_ != "kind" or _explicit_name(env, word.word, {}):
            continue
        phrase = tuple(one.removesuffix("s") for one in words_of(word.word))
        starts = positions(sentence, phrase)
        if starts and all(any(lo <= at and at + len(phrase) <= hi for lo, hi in spans) for at in starts):
            explained.add(word.word)
    return explained


def _records_explained(env: ComposeEnv, part: Part, settled: Iterable[Any]) -> set[str]:
    """The person's words a reader of records explains: a word read as the kind its records are (the events of the
    changes, health problems or log lines it read), unless the person wrote it as an explicit name or the read was
    for a platform that keeps such records as objects of their own (a TS4500's events are its event objects)."""
    out: set[str] = set()
    for result, _data in _reads(env, part):
        summary = result.summary if isinstance(result.summary, dict) else {}
        kind = summary.get(RECORDS_ARE)
        if not isinstance(kind, str):
            continue
        scoped = _platforms_read_for(env, result)
        out |= {one.word for one in settled if one.as_ == "kind" and one.kind == kind
                and not {str(platform).lower() for platform in one.platforms or ()} & scoped
                and not _explicit_name(env, one.word, {})}
    return out


def _platforms_read_for(env: ComposeEnv, result: Any) -> set[str]:
    """The platforms a read was asked for: its subject's scope, objects and set; none for a read of the whole estate."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    scope = subject.get("scope") if isinstance(subject.get("scope"), dict) else {}
    out = {str(one).lower() for one in [scope.get("platform"), *(scope.get("platforms") or [])] if one}
    for ref in [subject.get("object_ref"), *(subject.get("object_refs") or [])]:
        if is_ref(ref, "o"):
            try:
                out.add(env.store.get_object_ref(env.ctx, str(ref)).platform.lower())
            except Refusal:
                continue
    if is_ref(subject.get("selection_ref"), "s"):
        try:
            out |= {one.platform.lower() for one in env.store.get_selection(env.ctx, subject["selection_ref"]).grains}
        except Refusal:
            pass
    return out


def _records_of(env: ComposeEnv, part: Part, requested: Iterable[Any]) -> set[str]:
    """The kinds asked that the records a read kept as objects are rooted in (a library's events in the library
    device): the root's kind, on a platform of the word or of its class."""
    roots = {(str(one[0]).lower(), str(one[1])) for result, _data in _reads(env, part)
             for one in ((result.summary or {}).get(RECORDS_OF) or [] if isinstance(result.summary, dict) else [])
             if isinstance(one, (list, tuple)) and len(one) == 2}
    out: set[str] = set()
    for word in requested:
        platforms = {str(platform).lower() for platform in word.platforms or ()}
        for platform, kind in roots:
            if kind == word.kind and (platform in platforms if platforms
                                      else word.class_ is not None and env.names.class_of(platform) == word.class_):
                out.add(kind)
    return out


def _searched_as(env: ComposeEnv, grains: set[tuple[str, str]]) -> list[str]:
    """The words of this turn's empty name searches that NG's own names read as one of these kinds."""
    from ..tools.identity import WORDS_READ_AS  # the tools load with the registry, not with the composer

    out: list[str] = []
    for ref in env.fresh_results:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        summary = result.summary if isinstance(result.summary, dict) else {}
        read_as = summary.get(WORDS_READ_AS) if result.tool == "search_objects" else None
        if any(isinstance(one, dict) and (str(one.get("platform")).lower(), one.get("kind")) in grains
               for one in read_as or []):
            out.append(str(result.recipe.args.get("query") or ""))
    return out


#: Kinds a person's 'host' or 'server' stands for across the classes of hosts: hypervisors, OS agents' servers,
#: nodes; a storage node or a SAN host is no such host.
HOST_WORDS = frozenset({"host", "server"})
HOST_KINDS = frozenset({"host", "server", "esxi", "node"})
HOST_CLASSES = frozenset({"virtualization", "container"})
#: How many host kinds left out a ranking names at the most.
MAX_HOSTS_LEFT_OUT = 6


def _host_classes(env: ComposeEnv, part: Part) -> bool:
    """Every platform the part read is of a class of hosts."""
    platforms = {platform for platform, _kind in _grains(env, part)}
    return bool(platforms) and all(env.names.class_of(one) in HOST_CLASSES for one in platforms)


def _hosts_held(env: ComposeEnv) -> list[tuple[str, str, str]]:
    """(platform, kind, how XorMon names it) of every host kind NG lists in this installation, from the metadata the
    turn already holds; none when it holds none."""
    from ..core.protocols import ToolCtx
    from ..tools.identity import metadata_in_cache  # the tools load with the registry, not with the composer

    meta = metadata_in_cache(ToolCtx(call=env.ctx, sentence=None, catalog=env.catalog, now=env.clock))
    if meta is None:
        return []
    out = []
    for platform in sorted(meta.platforms):
        if meta.class_of(platform) not in HOST_CLASSES:
            continue
        try:
            kinds = meta.kinds_of(platform)
        except Exception:  # noqa: BLE001 - a platform whose kinds the cache does not hold yet is not named
            continue
        out += [(platform, row["kind"], f"{meta.name_of(platform)} {row.get('label') or row['kind']}")
                for row in kinds if row.get("kind") in HOST_KINDS]
    return out


def _say_hosts_left_out(env: ComposeEnv, part: Part) -> None:
    """A ranking of hosts read over some host kinds says so, and names the host kinds NG lists that it did not read."""
    from .sentences import plural_of

    read = _grains(env, part)
    left = [said for platform, kind, said in _hosts_held(env) if (platform, kind) not in read]
    if not left:
        return
    names = [plural_of(env.names.kind_label(platform, kind) or kind) for platform, kind in sorted(read)]
    others = [plural_of(one) for one in left[:MAX_HOSTS_LEFT_OUT]]
    more = f" and {len(left) - MAX_HOSTS_LEFT_OUT} more" if len(left) > MAX_HOSTS_LEFT_OUT else ""
    listed = ", ".join(others[:-1]) + " and " + others[-1] if len(others) > 1 else others[0]
    note = f"Only {', '.join(dict.fromkeys(names))} were ranked; other host kinds, among them {listed}{more}, were not."
    part.claim["text"] = f"{part.claim['text'].rstrip()} {note}"


#: Words that ask for things of any kind; over a tag's members they name no kind.
GENERIC_KIND_WORDS = frozenset({"device", "devices", "object", "objects", "item", "items", "thing", "things"})


def _tag_read(env: ComposeEnv, part: Part) -> str | None:
    """The tag every read of the part lists the members of; None when a read is of anything else."""
    reads = _reads(env, part)
    names = {str((result.summary.get("tag") or {}).get("name") or "")
             if result.tool == "tags" and isinstance(result.summary, dict) else "" for result, _data in reads}
    return names.pop() if len(names) == 1 and "" not in names else None


def _say_kinds_tagged(env: ComposeEnv, part: Part, tag: str, words: list[str]) -> None:
    """A tag's members are of several kinds: the members stand, and the answer says the kinds XorMon files them as."""
    from .sentences import listed_names

    kinds = sorted({env.names.kind_label(platform, kind) or kind for platform, kind in _grains(env, part)})
    note = f"XorMon files the objects tagged {tag} as {listed_names(kinds)}, not as {listed_names(words)}."
    part.claim["text"] = f"{part.claim['text'].rstrip()} {note}"
    part.claim["verification"]["checks"].append(f"R-SUBJECT: {', '.join(words)} read as any member of tag {tag}")


def keep_requested_kind(env: ComposeEnv, composed: Composed) -> None:
    """A verified set of another kind is still not an answer to the requested kind."""
    ask = ScopeAsk(words=tuple(env.named))
    kinds = ask.kinds()
    settled = ask.settled()
    # A family or an unresolved reading is not an instruction to replace all its kinds with one of them.
    if not kinds or any(one.several() or (one.as_ == "kind" and one not in settled) for one in ask.words):
        return
    named = _named_refs(env)
    for index, part in enumerate(composed.parts):
        claim = part.claim
        if not claim["verification"]["passed"] or claim["kind"] not in SET_KINDS:
            continue
        if _read_about(env, part) & named:
            continue
        if len(ask.classes()) > 1:
            platforms, classes = _facts(env, part)
            classes |= {env.names.class_of(one) for one in platforms} - {None}
            kind_classes = {one.class_ for one in settled if one.as_ == "kind"}
            if classes & (ask.classes() - kind_classes):
                continue  # e.g. databases and storage pools are two separately requested sets
        named_parts = [result.recipe.args.get("query", "") for result, _data in _reads(env, part)
                       if result.tool == "search_objects"
                       and result.recipe.args.get("name_op") in ("prefix", "suffix", "contains")]
        named_parts += _searched_as(env, _grains(env, part))
        if any(says(query, one.word) for query in named_parts for one in settled if one.as_ == "kind"):
            continue
        explained = _measure_words(env, part) | _record_words(env, part) | _records_explained(env, part, settled)
        requested = [one for one in settled if one.as_ == "kind" and one.word not in explained]
        needed = {one.kind for one in requested if one.kind}
        found = {kind for _platform, kind in _grains(env, part)}
        if not found or not needed or needed & (found | _records_of(env, part, requested)):
            continue
        if needed <= HOST_WORDS and found <= HOST_KINDS and _host_classes(env, part):
            # an ESXi, an OS agent's server or a node is a host: the answer says which hosts it read and which not
            _say_hosts_left_out(env, part)
            continue
        tag = _tag_read(env, part) if all(one.word.lower() in GENERIC_KIND_WORDS for one in requested) else None
        if tag is not None:
            # a tag carries objects of any kind, so 'devices' asking for its members is a generic word
            _say_kinds_tagged(env, part, tag, list(dict.fromkeys(one.word for one in requested)))
            continue
        labels = list(dict.fromkeys(one.label for one in requested))
        reason = (f"The request names kind(s) {', '.join(sorted(needed))}, but this read returns "
                  f"{', '.join(sorted(found))}. Read the requested kind or say why it cannot be read; "
                  "do not substitute another kind.")
        failure = Failed("R-SUBJECT", "unsupported", reason,
                         said=f"The objects read are not the requested {', '.join(labels)}.")
        draft = {"kind": claim["kind"], "result_refs": claim["source"]["result_refs"]}
        composed.parts[index] = failed_part(env, draft, failure, [])
