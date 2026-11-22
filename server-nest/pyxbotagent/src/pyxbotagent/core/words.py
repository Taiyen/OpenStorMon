"""Splits a sentence into words by walking characters (no regex), and checks whether it says a word or phrase
literally, as whole words in a row without case. A hyphenated word ('SD-WAN') is one word when a measure is named."""

from __future__ import annotations

import functools
from typing import Iterable

#: The straight and the typographic apostrophe ("today's", "today’s").
APOSTROPHES = ("'", "’")
#: The hyphens that join a compound word ("SD-WAN", "Back-end") when written with no space around them.
HYPHENS = ("-", "‐", "‑")


def words_of(text: str | None) -> list[str]:
    """The words of a text, lowercase: letters and digits make a word, an apostrophe inside a word stays, a
    trailing possessive ('s) goes; everything else separates words."""
    return list(_words(text or ""))


@functools.lru_cache(maxsize=16_384)
def _words(text: str) -> tuple[str, ...]:
    # labels and keys are read again and again against every run of a sentence: split each once
    words: list[str] = []
    current: list[str] = []

    def close() -> None:
        word = "".join(current).strip("'")
        if word.endswith("'s"):
            word = word[:-2]
        if word:
            words.append(word)
        current.clear()

    for ch in text.lower():
        if ch.isalnum():
            current.append(ch)
        elif ch in APOSTROPHES and current:
            current.append("'")
        else:
            close()
    close()
    return tuple(words)


def written_words(text: str | None) -> list[str]:
    """The words of a text as words_of splits them, in the case the person wrote them ('VMs' stays 'VMs')."""
    lowered = words_of(text)
    out: list[str] = []
    current: list[str] = []

    def close() -> None:
        word = "".join(current).strip("'")
        if word.lower().endswith("'s"):
            word = word[:-2]
        if word:
            out.append(word)
        current.clear()

    for ch in text or "":
        if ch.lower().isalnum():
            current.append(ch)
        elif ch in APOSTROPHES and current:
            current.append("'")
        else:
            close()
    close()
    # a letter that lowercases to more than one letter splits otherwise: then the lowercase words stand
    return out if [one.lower() for one in out] == lowered else lowered


def abbreviated(word: str) -> bool:
    """True when a word's second letter is a capital ('VMs', 'VMS'): the person wrote an abbreviation, never the
    English word it spells otherwise ('has', or 'Has' at the start of a sentence)."""
    return word[1:2].isupper()


def compound_words(text: str | None) -> list[tuple[str, ...]]:
    """The words of a text in order (as words_of reads them), a word hyphenated with no space ('SD-WAN',
    'Off-heap') kept together as the tuple of its parts; any other word is a tuple of one."""
    out: list[tuple[str, ...]] = []
    run: list[str] = []

    def close() -> None:
        parts = tuple(words_of("".join(run)))
        if parts:
            out.append(parts)
        run.clear()

    for ch in text or "":
        if ch.isalnum() or ch in APOSTROPHES or ch in HYPHENS:
            run.append(ch)
        else:
            close()
    close()
    return out


def positions(words: list[str], phrase: tuple[str, ...]) -> list[int]:
    """Where a phrase (as words) starts in a list of words."""
    size = len(phrase)
    if not size:
        return []
    return [at for at in range(len(words) - size + 1) if tuple(words[at:at + size]) == phrase]


def says(sentence: str | None, phrase: str) -> bool:
    """True when the sentence says the phrase literally, as whole words in a row."""
    return bool(positions(words_of(sentence), tuple(words_of(phrase))))


def matched_words(sentence: str | None, candidates: Iterable[str]) -> list[str]:
    """Candidates the sentence says literally, in order, each once; one said only inside a longer match doesn't
    count."""
    words = words_of(sentence)
    spans: dict[str, list[tuple[int, int]]] = {}
    for candidate in candidates:
        phrase = tuple(words_of(candidate))
        found = [(at, at + len(phrase)) for at in positions(words, phrase)]
        if found and candidate not in spans:
            spans[candidate] = found

    def inside_longer(candidate: str) -> bool:
        return all(any(lo <= start and end <= hi and (hi - lo) > (end - start)
                       for other, others in spans.items() if other != candidate for lo, hi in others)
                   for start, end in spans[candidate])

    return [candidate for candidate in spans if not inside_longer(candidate)]


def key_word_groups(key: str | None) -> list[tuple[str, ...]]:
    """The words of an NG key, a capital after a small letter or a digit starting one ('hw_numCpuCores')."""
    text = key or ""
    spaced: list[str] = []
    for index, ch in enumerate(text):
        if index and ch.isupper() and (text[index - 1].islower() or text[index - 1].isdigit()):
            spaced.append(" ")
        spaced.append(ch)
    return compound_words("".join(spaced))


def measure_covers(key: str | None, label: str | None, shortcut: str | None, wanted: Iterable[str], *,
                   family: str | None = None, families_named: Iterable[str] = ()) -> frozenset[str]:
    """The asked words a measure's key, label or shortcut says by the rule of names_measure; all for a named family."""
    asked = list(wanted)
    if not asked:
        return frozenset()
    if family and family in set(families_named):
        return frozenset(asked)
    written = compound_words(key) + key_word_groups(key) + compound_words(label) + compound_words(shortcut)
    return frozenset(word for word in asked if _covered(word, asked, written))


def names_measure(key: str | None, label: str | None, shortcut: str | None, wanted: Iterable[str], *,
                  family: str | None = None, families_named: Iterable[str] = ()) -> bool:
    """True when a word covers a measure: its key/label/shortcut has every word asked for, or its family is one the
    catalog names for that word. A hyphenated word is one word: 'sd wan', 'sd-wan' or 'sdwan' covers 'SD-WAN',
    half of it ('wan') does not. Each side of a slash stays a word of its own ('read' covers 'Read/Write'). A word
    covers its singular and its plural ('session' covers 'Sessions'); so does each camelCase word of a key."""
    asked = list(wanted)
    covered = measure_covers(key, label, shortcut, asked, family=family, families_named=families_named)
    return bool(asked) and covered == frozenset(asked)


#: The fewest letters two words begin with alike to share a stem: 'port' and 'portal', 'data' and 'database' do not.
MIN_STEM_CHARS = 5
#: The most letters the shorter word keeps past the shared beginning ('reserv-ed' beside 'reserv-ation').
MAX_STEM_REST = 2
#: The most words in a row read as one glued name ('up time' and up_time, 'physical reads' and PHYSICALREADS).
MAX_GLUED_WORDS = 3


def _unnumbered(word: str) -> str:
    stripped = word.rstrip("0123456789")
    return stripped or word


def _stem_length(said: str, written: str) -> int:
    """How many letters the stem two words share has (0 for none), by the rule of share_stem."""
    a, b = _unnumbered(said), _unnumbered(written)
    if (a, b) != (said, written) and len(a) >= MIN_FOLDED_CHARS and same_word(a, b):
        return len(a)
    common = 0
    for one, other in zip(a, b):
        if one != other:
            break
        common += 1
    return common if common >= MIN_STEM_CHARS and min(len(a), len(b)) - common <= MAX_STEM_REST else 0


def share_stem(said: str, written: str) -> bool:
    """True when two words share a stem: they begin with the same MIN_STEM_CHARS letters or more and the shorter keeps
    at most MAX_STEM_REST letters past them, a trailing number set aside ('stack' and 'stackport1', 'reservation' and
    'reserved', 'clean' and 'cleanable'); a word and the same word numbered ('fan' and 'fan1') share one too."""
    return _stem_length(said, written) > 0


def _glued_runs(words: list[str]) -> list[tuple[int, int, str, int]]:
    # each run with the letters before its last word: a stem shared by a run reaches into that word
    return [(start, end, "".join(words[start:end]), len("".join(words[start:end - 1])))
            for start in range(len(words)) for end in range(start + 1, min(len(words), start + MAX_GLUED_WORDS) + 1)]


def stem_covers(key: str | None, label: str | None, wanted: Iterable[str]) -> frozenset[str]:
    """The asked words that share a stem (share_stem) with a word of NG's key or label of a measure, either side read
    word by word or as words in a row glued into one ('uptime' and up_time, 'physical reads' and PHYSICALREADS) whose
    shared stem reaches into the last of them. A hyphenated word stays one word ('wan' shares nothing with SD-WAN).
    Only an offer: what a word covers is names_measure's."""
    asked = list(wanted)
    if not asked:
        return frozenset()
    written = [["".join(parts) for parts in key_word_groups(key)], ["".join(parts) for parts in compound_words(label)]]
    names = [(glued, head) for words in written for _start, _end, glued, head in _glued_runs(words)]
    found: set[str] = set()
    for start, end, glued, head in _glued_runs(asked):
        if any(_stem_length(glued, name) > max(head, before) for name, before in names):
            found.update(asked[start:end])
    return frozenset(found)


def title_covers(title: str | None, wanted: Iterable[str]) -> set[str]:
    """The asked words a title on NG's page says, by the rule names_measure uses: 'wan' is a word of
    'WAN Data [b]', half of 'SD-WAN' is not."""
    asked = list(wanted)
    written = compound_words(title)
    return {word for word in asked if _covered(word, asked, written)}


#: A word folds to its plural only when what is left is this long ('io' is not 'ios').
MIN_FOLDED_CHARS = 3


def same_word(said: str, written: str) -> bool:
    """True when two words are one word in the singular or the plural: 'session' is 'Sessions', 'address' is
    'addresses'."""
    if said == written:
        return True
    short, long_ = sorted((said, written), key=len)
    return len(short) >= MIN_FOLDED_CHARS and long_ in (short + "s", short + "es")


def _covered(word: str, asked: list[str], written: list[tuple[str, ...]]) -> bool:
    return any(same_word(word, "".join(parts))
               or (any(same_word(word, part) for part in parts)
                   and all(any(same_word(one, part) for one in asked) for part in parts))
               for parts in written)
