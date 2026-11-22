"""The catalog directory on disk: a manifest (catalog.json) plus one JSON array per file it lists. Each file is
schema-checked on read, and the manifest's version stamp (the signature tools/build_catalog.py writes after checking
the files) must match the files' digest or the read is refused (a file edited after the catalog was signed)."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..core import schemas

#: Where the catalog of this tree lives: pyxbotagent/catalog.
DEFAULT_DIR = Path(__file__).resolve().parents[3] / "catalog"
MANIFEST_NAME = "catalog.json"
SCHEMA_VERSION = "agent.catalog/1"
CATALOG_SCHEMA = "catalog"

#: Manifest file slot -> the schema type of each entry in that file.
ENTRY_TYPES: dict[str, str] = {
    "aliases": "AliasEntry",
    "scope_words": "ScopeWord",
    "family_directions": "FamilyDirection",
    "platform_families": "PlatformFamily",
    "grain_pairs": "GrainPair",
    "state_words": "StateWord",
    "conventions": "Convention",
    "concepts": "Concept",
    "bindings": "Binding",
    "gaps": "Gap",
}
REQUIRED_FILES = ("aliases", "family_directions", "platform_families")
#: How many hex characters of the digest the version stamp carries.
SHORT_DIGEST = 7


class CatalogError(RuntimeError):
    """The catalog directory cannot be used; the service does not start on a broken catalog."""


@dataclass(frozen=True)
class CatalogFiles:
    """What one catalog directory holds, checked: the manifest and the entries of each listed file."""

    directory: Path
    manifest: dict[str, Any]
    entries: dict[str, list[dict[str, Any]]]
    digest: str

    @property
    def version(self) -> str:
        return str(self.manifest["catalog_version"])


def entry_ref(slot: str) -> str:
    return f"{CATALOG_SCHEMA}#/$defs/{ENTRY_TYPES[slot]}"


def read_bytes(path: Path) -> bytes:
    """Every read of the catalog goes through here, so a test can see that nothing outside the directory is read."""
    try:
        return path.read_bytes()
    except FileNotFoundError:
        raise CatalogError(f"the catalog file {path} is missing") from None
    except OSError as exc:
        raise CatalogError(f"the catalog file {path} cannot be read: {exc}") from None


def read_json(path: Path) -> Any:
    try:
        return json.loads(read_bytes(path).decode("utf-8"))
    except ValueError as exc:
        raise CatalogError(f"the catalog file {path} is not JSON: {exc}") from None


def file_set_digest(directory: Path, files: dict[str, str]) -> str:
    """sha256 over the listed files in slot order; the signing tool and the loader compute it the same way, so a byte
    edited after signing shows."""
    digest = hashlib.sha256()
    for slot in sorted(files):
        name = files[slot]
        data = read_bytes(directory / name)
        digest.update(f"{slot}\n{name}\n{len(data)}\n".encode("utf-8"))
        digest.update(data)
        digest.update(b"\n")
    return digest.hexdigest()


def version_stamp(day: str, digest: str) -> str:
    """The catalog version: the build day (YYYYMMDD) and the first seven hex of the file-set digest."""
    if len(day) != 8 or not day.isdigit():
        raise ValueError(f"the build day must be YYYYMMDD, not {day!r}")
    return f"{day}-{digest[:SHORT_DIGEST]}"


def stamp_matches(stamp: str, digest: str) -> bool:
    """True when a version stamp signs the files of this digest; the loader and the signing tool share the rule."""
    day, _, short = stamp.partition("-")
    return len(day) == 8 and day.isdigit() and short == digest[:SHORT_DIGEST]


def check_entries(slot: str, entries: Any, where: str) -> list[dict[str, Any]]:
    """The entries of one file, each checked against its schema type."""
    if not isinstance(entries, list):
        raise CatalogError(f"{where} must be a JSON array of {ENTRY_TYPES[slot]} entries")
    ref = entry_ref(slot)
    for index, entry in enumerate(entries):
        problems = schemas.errors(entry, ref, limit=3)
        if problems:
            raise CatalogError(f"{where} entry {index} is not a {ENTRY_TYPES[slot]}: {problems[0]}")
    return entries


#: Checked catalogs by directory, manifest and file-set digest: the same signed files are checked once.
_CHECKED: dict[tuple[str, str, str], CatalogFiles] = {}


def read_catalog_files(directory: str | Path | None = None) -> CatalogFiles:
    """Read and check one catalog directory (pyxbotagent/catalog by default)."""
    root = Path(directory) if directory is not None else DEFAULT_DIR
    manifest = read_json(root / MANIFEST_NAME)
    problems = schemas.errors(manifest, f"{CATALOG_SCHEMA}#/$defs/Manifest", limit=3)
    if problems:
        raise CatalogError(f"{root / MANIFEST_NAME} is not a catalog manifest: {problems[0]}")
    files: dict[str, str] = dict(manifest["files"])
    missing = [slot for slot in REQUIRED_FILES if slot not in files]
    if missing:
        raise CatalogError(f"the catalog manifest lists no {', '.join(missing)} file")
    digest = file_set_digest(root, files)
    held = _CHECKED.get((str(root.resolve()), json.dumps(manifest, sort_keys=True), digest))
    if held is not None:
        return held
    entries: dict[str, list[dict[str, Any]]] = {}
    for slot, name in files.items():
        entries[slot] = check_entries(slot, read_json(root / name), str(root / name))
    stamp = str(manifest["catalog_version"])
    if not stamp_matches(stamp, digest):
        raise CatalogError(
            f"the catalog files in {root} do not match the manifest's version {stamp!r} (the files digest to "
            f"{digest[:SHORT_DIGEST]}): they were changed after the catalog was signed. Check and sign the edited "
            "catalog with pyxbotagent/tools/build_catalog.py.")
    checked = CatalogFiles(directory=root, manifest=manifest, entries=entries, digest=digest)
    _CHECKED[(str(root.resolve()), json.dumps(manifest, sort_keys=True), digest)] = checked
    return checked
