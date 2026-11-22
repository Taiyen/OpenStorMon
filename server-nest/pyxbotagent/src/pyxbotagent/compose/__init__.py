"""The composer: claim drafts verified against stored results, sentences built from templates into blocks and a
Message. Nothing a model typed becomes a fact, a label or a sentence here."""

from __future__ import annotations

from .asked import Gap, ScopeWord, coverage_gaps, gap_badges
from .answers import Resolution, confirm_by_words, resolve_answer, supersede_open_questions
from .base import ComposeEnv, Composed, Part, SeenRefusal, known_names, tools_for_kind, unavailable_part
from .claims import COMPOSED_KINDS, compose_answer, model_ended_answer, unavailable_answer
from .display import DisplayNames, grains_in, names_from
from .message import blocks_of, build_message, partial_badges, standing_of
from .names import distinct_labels, measure_name, merge_views
from .plain import plain_message, program_words
from .questions import candidate_group, question_again
from .review import COVER_MESSAGE, FIX_MESSAGE, fixable_failures
from .tables import cell_of, columns_of, data_ref, page_of, points_of

__all__ = [
    "COMPOSED_KINDS", "COVER_MESSAGE", "ComposeEnv", "Composed", "DisplayNames", "FIX_MESSAGE", "Gap", "Part",
    "Resolution", "ScopeWord", "SeenRefusal", "coverage_gaps", "gap_badges",
    "blocks_of", "grains_in", "names_from",
    "build_message", "candidate_group", "cell_of", "columns_of", "compose_answer", "confirm_by_words", "data_ref",
    "distinct_labels", "fixable_failures", "known_names", "measure_name", "merge_views", "model_ended_answer",
    "page_of", "partial_badges", "plain_message", "points_of", "program_words", "question_again", "resolve_answer",
    "standing_of", "supersede_open_questions", "tools_for_kind", "unavailable_answer", "unavailable_part",
]
