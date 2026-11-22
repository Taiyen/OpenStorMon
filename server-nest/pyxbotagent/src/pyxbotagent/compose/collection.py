"""Plain sentences of why data is missing or thin, from NG's own facts on whether it collects an object (stored by
the read that came back empty or thin, tools/collection.py): the connection lost, the data collection failing, no
connection at all, the connection switched off, or the object collected normally while one measure has no data.
NG's reason is quoted as NG's words; nothing here reads NG."""

from __future__ import annotations

from typing import Any, Iterable, Sequence

from ..core.errors import Refusal
from .base import ComposeEnv, Composed, Part, checked_read
from .sentences import end_sentence, listed_names, moment, one_line

__all__ = ["stored_facts", "fact_for", "why_sentence", "outages_sentence", "problems_beside", "names_said",
           "collection_beside", "sentence_shown", "said_with"]

#: The most connections one sentence beside an answer names; the rest are counted.
PROBLEMS_SAID = 3


def stored_facts(data: Any) -> list[dict[str, Any]]:
    held = data.get("collection") if isinstance(data, dict) else None
    return [one for one in held if isinstance(one, dict)] if isinstance(held, list) else []


def fact_for(data: Any, item_id: str | None) -> dict[str, Any] | None:
    return next((one for one in stored_facts(data) if item_id and one.get("item_id") == item_id), None)


def _at(ms: Any, timezone: str | None) -> str | None:
    return moment(int(ms), timezone) if isinstance(ms, (int, float)) and not isinstance(ms, bool) else None


def _said_by_ng(why: Any) -> str:
    text = one_line(why)
    if not text:
        return ""
    return f" NG says: {text}" + ("" if text[-1] in ".!?" else ".")


def _last_data(fact: dict[str, Any], timezone: str | None) -> str:
    at = _at(fact.get("last_good_at"), timezone)
    return f" The last data came on {at}." if at else ""


def _connection_words(fact: dict[str, Any]) -> str:
    """The connection by its name in NG, with the devices it collects when they are named otherwise."""
    conn = one_line(fact.get("connection"))
    devices = [one_line(one) for one in fact.get("devices") or [] if one_line(one)]
    if not conn:
        return listed_names(devices)
    others = [one for one in devices if one.casefold() != conn.casefold()]
    return f"{conn} ({listed_names(others)})" if others and len(others) == len(devices) else conn


#: How what NG's record is about ties to the asked objects, when it is not the object itself.
_TIES = {"connection": "the connection that collects {}", "device": "the device of {}"}


def _holder(fact: dict[str, Any]) -> tuple[str, str | None]:
    """(what NG's record is about, how it ties to the asked object): the object's connection, else the device NG
    keeps the object's own rows under; tie None when that is the object itself, or when no object was asked."""
    name = one_line(fact.get("name"))
    if not name:
        return _connection_words(fact), None
    conn, own = one_line(fact.get("connection")), one_line(fact.get("recorded_for"))
    if conn:
        return (name, None) if conn.casefold() == name.casefold() else (conn, "connection")
    if own and own.casefold() != name.casefold():
        return own, "device"
    return name, None


def _about(holder: str, tie: str | None, names: Sequence[str], *, among: bool = False) -> str:
    """The holder as a sentence names it; among others it takes brackets, since commas would run together."""
    if tie is None or not names:
        return holder
    said = _TIES[tie].format(listed_names(list(names)))
    return f"{holder} ({said})" if among else f"{holder}, {said},"


def _via(fact: dict[str, Any]) -> tuple[str, str]:
    """(the object, the connection or device as a sentence names it next to the object)."""
    holder, tie = _holder(fact)
    name = one_line(fact.get("name")) or holder
    return name, _about(holder, tie, [name])


def _since(fact: dict[str, Any], timezone: str | None) -> str:
    at = _at(fact.get("since"), timezone)
    if not at:
        return ""
    return f" since at least {at}" if fact.get("since_at_least") else f" since {at}"


def _tidy(text: str) -> str:
    # a clause that ends where the sentence ends, or before brackets, drops its closing comma
    return text.replace(",.", ".").replace(", (", " (")


def why_sentence(fact: dict[str, Any] | None, timezone: str | None, measure: str | None = None) -> str | None:
    """Why NG returned no data of one object, in NG's facts; None when NG's facts say nothing either way."""
    if not fact:
        return None
    situation = fact.get("situation")
    name, via = _via(fact)
    if not name:
        return None
    measure = one_line(measure) or "this measure"
    if situation == "not_collected":
        return f"No NG connection collects {name}, and NG has recorded no connection or data problem for it."
    if situation == "ignored":
        why = one_line(fact.get("why"))
        said = _tidy(f"NG is set to ignore the connection and data state of {via}.")
        return said + (f" The reason given in NG: {end_sentence(why)}" if why else "") + _last_data(fact, timezone)
    if situation == "switched_off":
        conn = one_line(fact.get("connection")) or name
        held = f"{conn} that collects {name}" if conn.casefold() != name.casefold() else name
        at = _at(fact.get("last_good_at"), timezone)
        if fact.get("came_since_start") and at:
            # its last data came after the window began: both facts are said, never the switch as the reason, and
            # the measure's own samples beside them (SIM - cohesity, 5 Oct: listed as switched off while its data came
            # every minute)
            said = f"NG lists the connection {held} as switched off, and its last data came on {at}."
            newest = _at(fact.get("newest_sample_at"), timezone)
            days, until = fact.get("looked_back_days"), _at(fact.get("looked_back_to"), timezone)
            if newest:
                return f"{said} The newest sample of {measure} for {name} is from {newest}."
            if isinstance(days, int) and days > 0 and until:
                return f"{said} NG holds no sample of {measure} for {name} in the {days} days up to {until}."
            return said
        return f"The connection {held} is switched off in NG." + _last_data(fact, timezone)
    if situation == "connection_lost":
        said = _tidy(f"NG cannot connect to {via}{_since(fact, timezone)}.")
        return said + _said_by_ng(fact.get("why")) + _last_data(fact, timezone)
    if situation == "data_failing":
        if fact.get("since") is not None and fact.get("since_at_least"):
            said = _tidy(f"Every data collection from {via}{_since(fact, timezone)} has failed.")
        elif fact.get("since") is not None:
            said = _tidy(f"NG has failed to collect data from {via}{_since(fact, timezone)}.")
        else:
            said = _tidy(f"NG's data collection from {via} is failing.")
        return said + _said_by_ng(fact.get("why")) + _last_data(fact, timezone)
    if situation == "collecting":
        newest = _at(fact.get("newest_sample_at"), timezone)
        days, until = fact.get("looked_back_days"), _at(fact.get("looked_back_to"), timezone)
        if via != name:
            # the connection's state is not the object's: a normal connection says nothing of the object itself
            said = f"NG's data collection from {via} works normally"
            if newest:
                return _tidy(f"{said}, but the newest sample of {measure} for {name} is from {newest}.")
            if isinstance(days, int) and days > 0 and until:
                return _tidy(f"{said}, but NG holds no sample of {measure} for {name} in the {days} days up to "
                             f"{until}.")
            return _tidy(f"{said}.")
        if newest:
            return f"NG collects {name} normally, but its newest sample of {measure} is from {newest}."
        if isinstance(days, int) and days > 0 and until:
            return (f"NG collects {name} normally, but holds no sample of {measure} for it in the {days} days up to "
                    f"{until}.")
        return f"NG collects {name} normally, so only {measure} is missing here."
    return None


def _between(outage: dict[str, Any], timezone: str | None) -> str:
    start, end = _at(outage.get("started"), timezone), _at(outage.get("ended"), timezone)
    if start and end:
        return f" from {start} to {end}"
    return f" since {start}" if start else ""


def _reason(outage: dict[str, Any]) -> str:
    text = one_line(outage.get("reason"))
    return f" ({text})" if text else ""


_OUTAGE_WORDS = {
    # (one closed, one still open, several)
    "connection": ("NG could not connect to {who}{when}{why}.", "NG cannot connect to {who}{when}{why}.",
                   "NG lost the connection to {who} {count} times in this period, the last time{when}{why}."),
    "data": ("NG could not collect data from {who}{when}{why}.", "NG has failed to collect data from {who}{when}{why}.",
             "NG failed to collect data from {who} {count} times in this period, the last time{when}{why}."),
}


def outages_sentence(fact: dict[str, Any] | None, timezone: str | None, *, who: str | None = None) -> str | None:
    """The outages NG recorded in the window read, one sentence per kind (connection, data)."""
    if not fact or fact.get("situation") == "ignored":
        return None
    outages = [one for one in fact.get("outages") or [] if isinstance(one, dict)]
    who = who or _via(fact)[1]
    total = fact.get("outages_total") if isinstance(fact.get("outages_total"), int) else len(outages)
    said = []
    for kind, (closed, still_open, several) in _OUTAGE_WORDS.items():
        own = sorted((one for one in outages if one.get("type") == kind), key=lambda one: one.get("started") or 0)
        if not own:
            continue
        # NG hands over the newest outages only; past that the count is a floor
        count = f"at least {len(own)}" if total > len(outages) else len(own)
        last = own[-1]
        template = several if len(own) > 1 else closed if last.get("ended") is not None else still_open
        said.append(_tidy(template.format(who=who, when=_between(last, timezone), why=_reason(last), count=count)))
    return " ".join(said) or None


def _open_words(fact: dict[str, Any]) -> tuple[str, Any, Any, Any] | None:
    situation = fact.get("situation")
    if situation not in ("connection_lost", "data_failing"):
        return None
    return situation, fact.get("since"), bool(fact.get("since_at_least")), one_line(fact.get("why")) or None


def _open_sentence(key: tuple[str, Any, Any, Any], holders: dict[tuple[str, str | None], list[str]],
                   timezone: str | None) -> str:
    situation, since, at_least, why = key
    when = _since({"since": since, "since_at_least": at_least}, timezone)
    among = len(holders) > 1
    who = listed_names([_about(holder, tie, names, among=among) for (holder, tie), names in holders.items()])
    reason = f" ({why})" if why else ""
    if situation == "connection_lost":
        return _tidy(f"NG has lost the connection to {who}{when}{reason}.")
    return _tidy(f"NG has failed to collect data from {who}{when}{reason}.")


def _lead(lead: str, sentence: str) -> str:
    if not lead:
        return sentence
    return lead + (sentence if sentence.startswith("NG") else sentence[:1].lower() + sentence[1:])


def problems_beside(facts: Iterable[dict[str, Any]], timezone: str | None, *, lead: str = "") -> str | None:
    """The connection and data problems NG holds, beside an answer that is not about them: problems open now,
    grouped when they share their start and NG's reason, then outages of the window that are over."""
    grouped: dict[tuple[str, Any, Any, Any], dict[tuple[str, str | None], list[str]]] = {}
    over: dict[tuple[str, str | None], tuple[dict[str, Any], list[str]]] = {}
    for fact in facts:
        holder, tie = _holder(fact)
        name = one_line(fact.get("name"))
        if not holder or fact.get("situation") == "ignored":
            continue
        key = _open_words(fact)
        # objects of one connection share its problem: it is said once, naming them all
        names = (grouped.setdefault(key, {}).setdefault((holder, tie), []) if key is not None
                 else over.setdefault((holder, tie), (fact, []))[1])
        if name and name not in names:
            names.append(name)
    said_over = [outages_sentence(fact, timezone, who=_about(holder, tie, names))
                 for (holder, tie), (fact, names) in over.items()]
    sentences = ([_open_sentence(key, holders, timezone) for key, holders in grouped.items()]
                 + [one for one in said_over if one])
    if not sentences:
        return None
    kept = sentences[:PROBLEMS_SAID]
    more = len(sentences) - len(kept)
    text = " ".join([_lead(lead, kept[0])] + kept[1:])
    if more:
        text += f" NG holds {more} more connection or data {'problem' if more == 1 else 'problems'} like these."
    return text


def names_said(facts: Iterable[dict[str, Any]]) -> list[str]:
    """Every name these sentences may say, for the plain-words gate."""
    out: list[str] = []
    for fact in facts:
        for one in [fact.get("name"), fact.get("connection"), fact.get("recorded_for"), *(fact.get("devices") or [])]:
            if one_line(one) and one_line(one) not in out:
                out.append(one_line(one))
    return out


def sentence_shown(part: Part) -> bool:
    """Whether a person sees the part's own sentence: a text block, or a sentence said above its chart."""
    return part.block == "text" or part.said_above


def said_with(part: Part, said: str) -> bool:
    """`said` joins the part's own sentence when a person sees it, else stands beside it as a note; True when it
    joined the sentence."""
    if sentence_shown(part):
        part.claim["text"] = f"{end_sentence(part.claim['text'])} {said}"
        if part.short:
            part.short = f"{end_sentence(part.short)} {said}"
        return True
    note = {"kind": "note", "text": said}
    if note not in part.badges:
        part.badges.append(note)
    return False


#: How an answer about alerts or health leads into NG's connection and data problems.
_LEADS = {"alert_events": "Not an alert, but ", "alerts_active": "Not an alert, but ",
          "health": "Beside the health status, "}


def collection_beside(env: ComposeEnv, composed: Composed) -> None:
    """R-COLLECTION: the connection and data problems an alert or health read kept are said with its answer, once
    per read - NG does not raise them as alerts, and no health row says since when."""
    seen: set[str] = set()
    for part in composed.parts:
        claim = part.claim
        if not claim["verification"]["passed"] or claim["kind"] in ("question", "unavailable"):
            continue
        for ref in claim["source"]["result_refs"]:
            if ref in seen:
                continue
            seen.add(ref)
            try:
                result = env.store.get_result(env.ctx, ref)
            except Refusal:
                continue
            if result.tool not in _LEADS:
                continue
            read = checked_read(env, ref)
            facts = stored_facts(read[1]) if not isinstance(read, Refusal) else []
            said = problems_beside(facts, env.timezone, lead=_LEADS[result.tool])
            if not said or said in claim["text"] or {"kind": "note", "text": said} in part.badges:
                continue
            where = "in its sentence, after its checks" if said_with(part, said) else "beside it"
            env.title_names.update(names_said(facts))
            claim["verification"]["checks"].append(
                f"R-COLLECTION: NG's connection and data problems kept with {ref} are said with the answer, {where}")
