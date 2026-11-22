"""The NG client of the agent: HTTP client, typed errors, and wide-call splitting, made per call from its context and credentials."""

from __future__ import annotations

from .errors import NgHttpError, candidates_of, meaning_of, refusal_for
from .factory import NgAddress, check_base_url, client_factory, resolve_address
from .http import (API_ROOT, DEFAULT_TIMEOUT_S, DEFAULT_WIDE_TIMEOUT_S, MAX_PARALLEL_CALLS, NgHttpClient,
                   api_root_of, clean_params, clean_path, quote_segment, unwrap)
from .split import SplitReport, WideAnswer, is_wide, merge_aggregate, post_wide_or_split, rerank, split_platforms

__all__ = [
    "API_ROOT", "DEFAULT_TIMEOUT_S", "DEFAULT_WIDE_TIMEOUT_S", "MAX_PARALLEL_CALLS",
    "NgAddress", "NgHttpClient", "NgHttpError", "SplitReport", "WideAnswer",
    "api_root_of", "candidates_of", "check_base_url", "clean_params", "clean_path", "client_factory", "is_wide",
    "meaning_of", "merge_aggregate", "post_wide_or_split", "quote_segment", "refusal_for",
    "rerank", "resolve_address", "split_platforms", "unwrap",
]
