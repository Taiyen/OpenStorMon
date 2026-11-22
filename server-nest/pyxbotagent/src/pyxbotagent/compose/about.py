"""The answer to "what can you do?", built by code (never a model) from the about tool's answer, saying nothing
the tool didn't provide. Long platform/kind lists are truncated to the busiest/first few plus a count of the rest.
about_block() builds the text block (markdown + plain fallback_text)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable

__all__ = ["TOP_CONNECTIONS", "TOP_KINDS", "TOP_PLATFORMS", "TITLE", "about_block", "about_config", "about_fallback",
           "about_markdown", "connections_line", "kinds_line", "platforms_line"]

#: How many platforms of one area are named before the rest is counted ("+24 more").
TOP_PLATFORMS = 4
#: How many kinds of one platform are named before the rest is counted.
TOP_KINDS = 12
#: How many connections without objects are named before the rest is counted.
TOP_CONNECTIONS = 6
TITLE = "What I can help with"


@dataclass
class _Item:
    """One line of a list: an emphasized label (or none) and what follows it."""

    label: str | None
    text: str

    def markdown(self) -> str:
        if self.label and self.text:
            return f"- **{self.label}** — {self.text}"
        return f"- **{self.label}**" if self.label else f"- {self.text}"

    def plain(self) -> str:
        if self.label and self.text:
            return f"{self.label}: {self.text}"
        return self.label or self.text


@dataclass
class _Section:
    heading: str | None = None
    lead: str | None = None
    items: list[_Item] = field(default_factory=list)


def _counted(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


def platforms_line(platforms: Iterable[dict[str, Any]], top: int = TOP_PLATFORMS) -> str:
    """'3PAR (7), Compellent (2), E-Series (2), NetApp (1), +24 more': the busiest platforms first (by devices, then
    by name), the rest counted."""
    rows = sorted(platforms, key=lambda row: (-int(row["devices"]), str(row["label"]).casefold()))
    shown = [f"{row['label']} ({row['devices']})" for row in rows[:top]]
    if len(rows) > top:
        shown.append(f"+{len(rows) - top} more")
    return ", ".join(shown)


def kinds_line(kinds: Iterable[dict[str, Any]], total: int | None = None, top: int = TOP_KINDS) -> str:
    """'VM, ESXi, vCenter, +9 more': the kinds in NG's order, the rest counted (with the ones the answer left out)."""
    labels = [str(one["label"]) for one in kinds if one.get("label")]
    shown = labels[:top]
    more = max(len(labels), int(total or 0)) - len(shown)
    if more > 0:
        shown.append(f"+{more} more")
    return ", ".join(shown)


def connections_line(connections: Iterable[dict[str, Any]], top: int = TOP_CONNECTIONS) -> str:
    """'Morphverze3 (HPE Morpheus VME), Tsmko (IBM Spectrum Protect), +2 more': the tool's order, the rest counted."""
    said = [f"{one['name']} ({one['platform_label']})" if one.get("platform_label") else str(one["name"])
            for one in connections if one.get("name")]
    shown = said[:top]
    if len(said) > top:
        shown.append(f"+{len(said) - top} more")
    return ", ".join(shown)


def _with_example(text: str, example: str | None) -> str:
    return f'{text} (e.g. "{example}")' if example else text


def _who(about: dict[str, Any]) -> str:
    """Whose view the numbers are, as the tool said it ('your account', or the shared key the service reads with)."""
    return str(about.get("seen_by") or "your account")


def _capital(text: str) -> str:
    return text[:1].upper() + text[1:]


def _scope_sections(about: dict[str, Any]) -> list[_Section]:
    """The first part: what the caller sees - the areas, the platforms of one area, or the kinds of one platform."""
    view = about.get("view")
    who = _who(about)
    if view == "platform":
        label = about.get("platform_label") or about.get("platform") or ""
        devices = int(about.get("devices_seen") or 0)
        out = [_Section(heading=f"{TITLE} on {label}")]
        if devices:
            out.append(_Section(lead=f"{_capital(who)} sees {_counted(devices, 'device', 'devices')} of {label}."))
        else:
            out.append(_Section(lead=f"{_capital(who)} sees no {label} devices."))
        line = kinds_line(about.get("kinds") or [], about.get("kinds_total"))
        if line:
            out.append(_Section(lead=f"NG records these kinds of {label} objects: {line}."))
        return out

    areas = about.get("areas") or []
    if view == "class":
        label = about.get("class_label") or about.get("class") or ""
        out = [_Section(heading=f"{TITLE} in {label}")]
        if not areas:
            out.append(_Section(lead=f"{_capital(who)} sees no devices in the {label} area, so there is nothing "
                                     "of it I can read for you."))
            return out
        platforms = sorted((one for area in areas for one in area["platforms"]),
                           key=lambda row: (-int(row["devices"]), str(row["label"]).casefold()))
        devices = sum(int(one["devices"]) for one in platforms)
        items = [_Item(one["label"], _counted(int(one["devices"]), "device", "devices")) for one in platforms]
        out.append(_Section(lead=f"{_capital(who)} sees {_counted(devices, 'device', 'devices')} in this area, on "
                                 f"{_counted(len(platforms), 'platform', 'platforms')}:", items=items))
        out.append(_Section(lead="Ask me about one of these platforms to see which kinds of objects it has."))
        return out

    out = [_Section(heading=TITLE)]
    if not areas:
        out.append(_Section(lead=f"{_capital(who)} sees no monitored devices in this installation, so there is "
                                 "nothing I can read for you yet."))
        return out
    items = [_Item(area["class_label"], platforms_line(area["platforms"])) for area in areas]
    out.append(_Section(lead=f"This installation monitors these areas (in brackets, how many devices {who} sees "
                             "on each platform):", items=items))
    return out


def _sections(about: dict[str, Any]) -> list[_Section]:
    out = _scope_sections(about)
    waiting = [one for one in about.get("connections_without_objects") or [] if one.get("name")]
    if waiting:
        them = "it" if len(waiting) == 1 else "them"
        out.append(_Section(lead=f"Also configured, but no objects from {them} yet: {connections_line(waiting)}."))
    capabilities = about.get("capabilities") or []
    ask = [_Item(None, _with_example(one["says"], one.get("example")))
           for one in capabilities if one.get("section") == "ask"]
    also = [_Item(None, _with_example(one["says"], one.get("example")))
            for one in capabilities if one.get("section") == "also"]
    if ask:
        out.append(_Section(lead="You can ask me to:", items=ask))
    if also:
        out.append(_Section(lead="I can also read:", items=also))
    limits = [_Item(None, str(one)) for one in about.get("limits") or []]
    if limits:
        out.append(_Section(lead="What I don't do:", items=limits))
    return out


def about_markdown(about: dict[str, Any]) -> str:
    """The answer as the text block's markdown: a bold heading, then each part with its list."""
    parts: list[str] = []
    for section in _sections(about):
        if section.heading:
            # a paragraph of its own: a single line break would run it into the sentence after it
            parts.append(f"**{section.heading}**")
        lines = ([section.lead] if section.lead else []) + [item.markdown() for item in section.items]
        if lines:
            parts.append("\n".join(lines))
    return "\n\n".join(parts)


def _ended(text: str) -> str:
    text = text.rstrip()
    return text if text.endswith((".", "!", "?", ":")) else text + "."


def _items_plain(items: list[_Item]) -> str:
    """A list said in one line: whole sentences one after another, anything else joined with semicolons."""
    said = [item.plain() for item in items]
    if all(one.rstrip().endswith((".", "!", "?")) for one in said):
        return " ".join(one.rstrip() for one in said)
    return "; ".join(one.rstrip().rstrip(".") for one in said) + "."


def about_fallback(about: dict[str, Any]) -> str:
    """The same facts as plain sentences on one line, for a client that cannot draw the block."""
    said: list[str] = []
    for section in _sections(about):
        if section.heading:
            said.append(_ended(section.heading))
        if section.lead and section.items:
            said.append(f"{section.lead} {_items_plain(section.items)}")
        elif section.lead:
            said.append(_ended(section.lead))
        elif section.items:
            said.append(_items_plain(section.items))
    return " ".join(said)


def about_config(about: dict[str, Any]) -> dict[str, Any]:
    """The config of a text block (message.json TextConfig)."""
    return {"markdown": about_markdown(about), "citations": []}


def about_block(about: dict[str, Any], *, block_id: str = "b_1", claim_ids: Iterable[str] = ()) -> dict[str, Any]:
    """The whole text block of a message (message.json Block, type text), ready to be drawn."""
    return {"id": block_id, "type": "text", "state": "ready", "title": None, "fallback_text": about_fallback(about),
            "claim_ids": list(claim_ids), "badges": [], "error": None, "tone": None, "config": about_config(about)}
