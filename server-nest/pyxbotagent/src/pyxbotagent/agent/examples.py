"""Solved questions shown to the model as data (Lukáš approved 4. 10. 2026: "musí to být promyšlené").

An example is a question this chat once answered well, with the reads that answered it (tool calls without their
data or numbers) and the kinds of claims of the answer. For a new sentence code picks the few most similar by words
(BM25 over the question words, no embeddings) and shows them before the first call. Code decides nothing by them:
the model may follow a path or not, and every claim is checked as always. Never shown: an example whose words are
nearly the sentence's own (the measured sentence itself).

Off unless PYXBOT_AGENT_EXAMPLES names the pool file (a JSON list of {id, question, calls, answer}); the file is read
again when it changes.
"""

from __future__ import annotations

import json
import math
import re
import threading
from collections import Counter
from pathlib import Path
from typing import Any

#: How many examples one sentence is shown.
SHOWN = 3
#: An example this close to the sentence (share of their words) is the sentence itself and is never shown.
TOO_CLOSE = 0.8
#: The words an example's calls may take in the prompt, at most.
CALLS_SAID = 6
STOP = frozenset(
    "a an the of in on at to for is are was were be by with and or not this that these those what which who how much "
    "many do does did can could should would will my our we i you it its from than then there their me us any all "
    "show give tell list".split())
HEAD = ("Solved questions like this one, with the reads that answered them (their data left out). Follow a path when "
        "it fits the person's question; the question decides, never the example.")

_LOCK = threading.Lock()
_POOL: dict[str, Any] = {"path": None, "mtime": None, "items": [], "docs": [], "df": Counter()}


def words(text: Any) -> list[str]:
    return [one for one in re.findall(r"[a-z0-9]+", str(text or "").lower()) if one not in STOP and len(one) > 1]


def _load(path: str) -> list[dict[str, Any]]:
    try:
        mtime = Path(path).stat().st_mtime
    except OSError:
        return []
    with _LOCK:
        if _POOL["path"] != path or _POOL["mtime"] != mtime:
            try:
                items = json.loads(Path(path).read_text(encoding="utf-8"))
            except (OSError, ValueError):
                items = []
            items = [one for one in items if isinstance(one, dict) and one.get("question") and one.get("calls")]
            docs = [Counter(words(one["question"])) for one in items]
            _POOL.update({"path": path, "mtime": mtime, "items": items, "docs": docs,
                          "df": Counter(word for doc in docs for word in doc)})
        return list(_POOL["items"])


def _bm25(query: list[str], docs: list[Counter], df: Counter, k1: float = 1.2, b: float = 0.75) -> list[float]:
    count = len(docs) or 1
    average = sum(sum(doc.values()) for doc in docs) / count if docs else 1.0
    scores = []
    for doc in docs:
        length = sum(doc.values()) or 1
        total = 0.0
        for word in set(query):
            if word in doc:
                idf = math.log(1 + (count - df[word] + 0.5) / (df[word] + 0.5))
                seen = doc[word]
                total += idf * seen * (k1 + 1) / (seen + k1 * (1 - b + b * length / average))
        scores.append(total)
    return scores


def said(example: dict[str, Any]) -> str:
    calls = "\n".join(f"  {at}. {one}" for at, one in enumerate(list(example["calls"])[:CALLS_SAID], 1))
    return f"Q: {example['question']}\nReads:\n{calls}\nAnswer: {example.get('answer') or ''}".rstrip()


def for_sentence(path: str | None, sentence: str | None) -> list[str]:
    """The examples a sentence is shown: the most similar solved questions of the pool, each as text."""
    if not path or not sentence:
        return []
    items = _load(path)
    query = words(sentence)
    if not items or not query:
        return []
    docs, df = _POOL["docs"], _POOL["df"]
    scores = _bm25(query, docs, df)
    asked = set(query)
    out: list[str] = []
    for at in sorted(range(len(items)), key=lambda one: -scores[one]):
        if scores[at] <= 0 or len(out) >= SHOWN:
            break
        own = set(docs[at])
        if len(asked & own) / max(1, len(asked | own)) >= TOO_CLOSE:
            continue
        out.append(said(items[at]))
    return out


def examples_text(found: list[str]) -> str:
    return "\n\n".join([HEAD] + found)


__all__ = ["HEAD", "SHOWN", "TOO_CLOSE", "examples_text", "for_sentence", "said", "words"]
