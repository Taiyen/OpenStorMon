"""The product manual: its index, the search over it and the citations.

    build.py   builds the index from the manual's source directory
    index.py   the index and its settings, read once per process
    search.py  two-stage BM25 with accept / clarify / nothing bands
    answer.py  shapes a look-up's answer: passages, or pages to choose from
    text.py    the tokenizer and markdown helpers

Nothing here reads NG or the conversation.
"""

from .answer import NO_PASSAGE, DocsAnswer, look_up
from .index import ManualUnavailable, load_manual, manual, reset_cache
from .search import Decision, Hit, decide, search

__all__ = ["NO_PASSAGE", "DocsAnswer", "look_up", "ManualUnavailable", "load_manual", "manual", "reset_cache",
           "Decision", "Hit", "decide", "search"]
