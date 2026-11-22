"""Check and sign the agent catalog (pyxbotagent/catalog).

The catalog files are the source of truth and are edited directly. This tool reads the catalog directory, checks every
file against the catalog schema (schema/catalog.json), checks the metric families it names against NG's own family
list, and only then writes the signature (catalog_version in catalog.json) that the service verifies on start. A
catalog that fails a check is not signed, so the service keeps refusing it."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from pyxbotagent.catalog.files import (DEFAULT_DIR, ENTRY_TYPES, MANIFEST_NAME, REQUIRED_FILES,  # noqa: E402
                                       SCHEMA_VERSION, CatalogError, check_entries, file_set_digest, read_json,
                                       stamp_matches, version_stamp)
from pyxbotagent.core import schemas  # noqa: E402

SERVER_NEST = Path(__file__).resolve().parents[2]
# NG owns the family list; the catalog only names families, so it is checked against NG's table, never a copy.
NG_FAMILIES = SERVER_NEST / "src" / "service" / "metrics" / "data" / "metric-families.json"
MANIFEST_REF = "catalog#/$defs/Manifest"
#: How many problems one refusal lists.
SHOWN_PROBLEMS = 10


class SignError(RuntimeError):
    """The catalog does not pass its checks; nothing is signed."""


def fold(word: Any) -> str:
    return " ".join(str(word or "").casefold().split())


def ng_families(path: Path = NG_FAMILIES) -> set[str]:
    """The metric families NG lists (its families array, else every family its grains name)."""
    try:
        table = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise SignError(f"NG's metric-family list cannot be read at {path}: {exc}") from None
    listed = table.get("families") if isinstance(table, dict) else None
    if isinstance(listed, list) and listed:
        return {str(one) for one in listed}
    grains = (table.get("grains") if isinstance(table, dict) else None) or {}
    found = {str(family) for entries in grains.values() if isinstance(entries, dict) for family in entries}
    if not found:
        raise SignError(f"NG's metric-family table at {path} lists no family")
    return found


def read_manifest(directory: Path) -> dict[str, Any]:
    try:
        manifest = read_json(directory / MANIFEST_NAME)
    except CatalogError as exc:
        raise SignError(str(exc)) from None
    problems = schemas.errors(manifest, MANIFEST_REF, limit=3)
    if problems:
        raise SignError(f"{directory / MANIFEST_NAME} is not a catalog manifest: {problems[0]}")
    missing = [slot for slot in REQUIRED_FILES if slot not in manifest["files"]]
    if missing:
        raise SignError(f"the catalog manifest lists no {', '.join(missing)} file")
    return manifest


def read_entries(directory: Path, files: dict[str, str]) -> dict[str, list[dict[str, Any]]]:
    """Every listed file checked against its schema type; a JSON file the manifest does not list is refused, since
    the service would never read it."""
    listed = {MANIFEST_NAME, *files.values()}
    unlisted = sorted(path.name for path in directory.glob("*.json") if path.name not in listed)
    if unlisted:
        raise SignError(f"{', '.join(unlisted)} in {directory} is not a file the catalog manifest lists")
    entries: dict[str, list[dict[str, Any]]] = {}
    for slot, name in files.items():
        try:
            entries[slot] = check_entries(slot, read_json(directory / name), str(directory / name))
        except CatalogError as exc:
            raise SignError(str(exc)) from None
    return entries


def _duplicates(name: str, rows: list[dict[str, Any]], key: Callable[[dict[str, Any]], Any]) -> list[str]:
    seen: dict[Any, int] = {}
    out = []
    for index, row in enumerate(rows):
        held = seen.setdefault(key(row), index)
        if held != index:
            out.append(f"{name} entry {index} repeats entry {held}")
    return out


def cross_checks(files: dict[str, str], entries: dict[str, list[dict[str, Any]]], families: set[str]) -> list[str]:
    """What the schema cannot say: repeated rows, families NG does not list, and a family's word list that has
    drifted from the words aliases.json gives it."""
    problems: list[str] = []
    aliases = entries.get("aliases", [])
    problems += _duplicates(files["aliases"], aliases, lambda row: (fold(row["phrase"]), json.dumps(
        row["target"], sort_keys=True)))
    words_of_family: dict[str, set[str]] = {}
    for index, row in enumerate(aliases):
        family = row["target"]["family"]
        if row["target"]["kind"] == "metric_family" and not family:
            problems.append(f"{files['aliases']} entry {index} names a metric family but not which")
        if family and family not in families:
            problems.append(f"{files['aliases']} entry {index} names the family {family!r}, which NG does not list")
        if family:
            words_of_family.setdefault(family, set()).add(fold(row["phrase"]))
    directions = entries.get("family_directions", [])
    problems += _duplicates(files["family_directions"], directions, lambda row: fold(row["family"]))
    for index, row in enumerate(directions):
        family = row["family"]
        if family not in families:
            problems.append(f"{files['family_directions']} entry {index} is for the family {family!r}, which NG "
                            "does not list")
        said = {fold(word) for word in row["aliases"]}
        if said != words_of_family.get(family, set()):
            problems.append(f"{files['family_directions']} entry {index} lists the words {sorted(said)} for "
                            f"{family!r}, but {files['aliases']} gives it {sorted(words_of_family.get(family, []))}")
    platform_rows = entries.get("platform_families", [])
    problems += _duplicates(files["platform_families"], platform_rows, lambda row: row["family"])
    for index, row in enumerate(platform_rows):
        if len(set(row["members"])) != len(row["members"]) or not set(row["names"]) <= set(row["members"]):
            problems.append(f"{files['platform_families']} entry {index} repeats a member or names a platform "
                            "that is not a member")
    if "scope_words" in files:
        problems += _duplicates(files["scope_words"], entries.get("scope_words", []), lambda row: (
            fold(row["phrase"]), row["class"], row["subsystem"], row["platform"]))
    return problems


def validate(directory: Path = DEFAULT_DIR, *, families_path: Path = NG_FAMILIES
             ) -> tuple[dict[str, Any], dict[str, str], dict[str, list[dict[str, Any]]]]:
    """The manifest, its file list and the checked entries; SignError on the first file that fails its schema, or
    on every cross-check problem at once."""
    manifest = read_manifest(directory)
    files: dict[str, str] = dict(manifest["files"])
    entries = read_entries(directory, files)
    problems = cross_checks(files, entries, ng_families(families_path))
    if problems:
        more = len(problems) - SHOWN_PROBLEMS
        raise SignError("; ".join(problems[:SHOWN_PROBLEMS]) + (f"; and {more} more" if more > 0 else ""))
    return manifest, files, entries


def _signed(manifest: dict[str, Any], digest: str) -> bool:
    return stamp_matches(str(manifest["catalog_version"]), digest) and manifest["sources"] == []


def sign(directory: Path = DEFAULT_DIR, *, day: str | None = None, now: datetime | None = None,
         families_path: Path = NG_FAMILIES) -> dict[str, Any]:
    """Check the catalog and write its signature; a catalog already signed as it is keeps its manifest byte for
    byte. Answers the manifest, whether it was written, and the entry counts."""
    directory = Path(directory)
    manifest, files, entries = validate(directory, families_path=families_path)
    counts = {slot: len(rows) for slot, rows in entries.items()}
    digest = file_set_digest(directory, files)
    if _signed(manifest, digest):
        return {"manifest": manifest, "written": False, "counts": counts}
    moment = now or datetime.now(timezone.utc)
    signed = {"schema_version": SCHEMA_VERSION,
              "catalog_version": version_stamp(day or moment.strftime("%Y%m%d"), digest),
              "generated_at": moment.isoformat(timespec="seconds").replace("+00:00", "Z"),
              "sources": [], "files": files}
    schemas.validate(signed, MANIFEST_REF)
    (directory / MANIFEST_NAME).write_text(json.dumps(signed, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return {"manifest": signed, "written": True, "counts": counts}


def check(directory: Path = DEFAULT_DIR, *, families_path: Path = NG_FAMILIES) -> list[str]:
    """What stands between the catalog and a signed one: its check problems raise SignError, an edit after signing
    is listed."""
    manifest, files, _ = validate(Path(directory), families_path=families_path)
    if _signed(manifest, file_set_digest(Path(directory), files)):
        return []
    return [f"the catalog in {directory} is not signed as it is now"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--catalog", type=Path, default=DEFAULT_DIR, help="catalog directory (default: this tree's)")
    parser.add_argument("--ng-families", type=Path, default=NG_FAMILIES, help="NG's metric-family table")
    parser.add_argument("--day", help="signing day YYYYMMDD for the version stamp (default today, UTC)")
    parser.add_argument("--check", action="store_true", help="only check; exit 1 when the catalog is not signed")
    args = parser.parse_args(argv)
    try:
        if args.check:
            found = check(args.catalog, families_path=args.ng_families)
            for line in found:
                print(line)
            print("the catalog passes its checks and is signed" if not found else "sign the catalog with this script")
            return 1 if found else 0
        done = sign(args.catalog, day=args.day, families_path=args.ng_families)
    except (SignError, CatalogError, schemas.SchemaError, ValueError) as exc:
        print(f"build_catalog: not signed: {exc}", file=sys.stderr)
        return 2
    version = done["manifest"]["catalog_version"]
    print(f"catalog {version} signed in {args.catalog}" if done["written"]
          else f"catalog {version} is already signed as it is; nothing written")
    for slot, count in done["counts"].items():
        print(f"  {slot} ({ENTRY_TYPES[slot]}): {count}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
