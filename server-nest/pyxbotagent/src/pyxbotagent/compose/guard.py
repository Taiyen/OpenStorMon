"""Runs one draft's rule; a failed check or an unresolved candidate becomes its own part instead of crashing composing."""

from __future__ import annotations

import logging
from typing import Any, Callable

from ..core.refs import ObjectRef
from .base import AskInstead, ComposeEnv, Composed, Failed, Part, failed_part, subject_of
from .questions import candidate_group, candidate_question, decide_single, expired_set_question

LOG = logging.getLogger("pyxbotagent.compose")


class Attempt:
    """The checks of one draft so far and the object it is about (named in its unavailable sentence)."""

    def __init__(self, env: ComposeEnv) -> None:
        self.env = env
        self.checks: list[str] = []
        self.about: ObjectRef | None = None

    def subject(self, ref: Any) -> ObjectRef:
        if not isinstance(ref, str) or not ref:
            raise Failed("R-SUBJECT", "malformed_request", "the draft names no object it is about")
        obj = subject_of(self.env, ref, self.checks)
        self.about = self.about or obj
        return obj


def attempt(env: ComposeEnv, composed: Composed, draft: dict[str, Any],
            build: Callable[[Attempt], Part | list[Part] | None]) -> None:
    """A candidate whose words match only it is decided rather than asked about, and the draft retried."""
    run = Attempt(env)
    try:
        made = build(run)
    except AskInstead as ask:
        checks: list[str] = []
        if decide_single(env, candidate_group(env, ask.subject), checks) is not None:
            composed.notes.extend(checks)
            attempt(env, composed, draft, build)
            return
        part = candidate_question(env, composed, ask.subject)
        if part is not None:
            composed.parts.append(part)
        return
    except Failed as exc:
        if exc.code == "selection_expired":
            asked = expired_set_question(env, composed, draft, exc.reason)
            if asked is not None:
                composed.parts.append(asked)
                return
        composed.parts.append(failed_part(env, draft, exc, run.checks, about=run.about))
        return
    except Exception:  # noqa: BLE001 - one unreadable draft must not take the whole answer with it
        LOG.exception("could not compose a %s draft on %s", draft.get("kind"), draft.get("result_refs"))
        exc = Failed("R-COMPOSE", "internal_error", "the composer failed on this draft")
        composed.parts.append(failed_part(env, draft, exc, run.checks, about=run.about))
        return
    if made is None:
        return
    composed.parts.extend(made if isinstance(made, list) else [made])
