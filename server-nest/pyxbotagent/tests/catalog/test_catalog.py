from __future__ import annotations

import importlib.util
import json
import re
import shutil
from pathlib import Path

import pytest

from pyxbotagent.catalog import CatalogError, XbotCatalog, load_catalog
from pyxbotagent.catalog import files as catalog_files
from pyxbotagent.core import schemas
from pyxbotagent.core.catalog_api import Catalog
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import build_runtime

XBOT = Path(__file__).resolve().parents[2]
CATALOG_DIR = XBOT / "catalog"
BUILD_SCRIPT = XBOT / "tools" / "build_catalog.py"


def _build_module():
    spec = importlib.util.spec_from_file_location("xbot_sign_catalog", BUILD_SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def catalog() -> XbotCatalog:
    return load_catalog(None)


def test_the_service_catalog_keeps_the_core_contract(catalog):
    assert isinstance(catalog, Catalog)
    assert re.fullmatch(r"\d{8}-[0-9a-f]{7}", catalog.catalog_version())
    runtime = build_runtime(Config())
    assert isinstance(runtime.catalog, XbotCatalog)
    assert runtime.catalog.catalog_version() == catalog.catalog_version()


def test_every_file_and_entry_matches_the_schema_and_names_its_source(catalog):
    manifest = json.loads((CATALOG_DIR / "catalog.json").read_text(encoding="utf-8"))
    schemas.validate(manifest, "catalog#/$defs/Manifest")
    for slot, name in manifest["files"].items():
        entries = json.loads((CATALOG_DIR / name).read_text(encoding="utf-8"))
        assert entries, f"{name} is empty"
        for entry in entries:
            schemas.validate(entry, f"catalog#/$defs/{catalog_files.ENTRY_TYPES[slot]}")
            assert entry["source"].strip()


def test_words_mean_what_the_sources_say(catalog):
    assert catalog.platform_families()["veeam"] == ["veeam", "veeambr"]
    assert catalog.siblings("veeambr") == ["veeam"]
    assert catalog.platforms_by_word("Veeam B&R 13") == ["veeambr"]
    assert catalog.platforms_by_word("  Hyper-V ") == ["windows"]
    assert catalog.kinds_by_word("database") == [("postgres", "db"), ("sqlserver", "db")]
    assert catalog.platforms_by_word("morpheus cluster") == []
    assert catalog.kinds_by_word("datacenter") == []
    assert [row.subsystem for row in catalog.kind_words_anywhere("datacenter")] == ["datacenter"]
    assert catalog.family_direction("Latency") == "higher_is_worse"
    assert catalog.family_direction("generic") == "unknown"
    assert catalog.family_direction("errors") is None
    assert catalog.families_by_word("RAM") == ["memory"]
    assert catalog.families_by_word("response   time") == ["latency"]
    assert catalog.direction_entry("latency").aliases == ("latency", "response time")
    cpu = {"cpu_capacity", "cpu_consumption", "cpu_frequency", "cpu_utilization"}
    assert set(catalog.families_by_word("cpu")) == cpu and len(catalog.families_by_word("cpu")) == 4
    assert set(catalog.families_by_word(" Processor ")) == cpu
    assert {"cpu", "processor"} <= set(catalog.direction_entry("cpu_utilization").aliases)
    for word in ("cpu", "processor"):
        [entry] = [one for one in catalog.aliases(word) if one.target.family == "cpu_utilization"]
        assert "measure-word-families.json" in entry.source and entry.decision
    assert catalog.families_by_word("power") == []
    assert catalog.families_by_word("memory") == ["memory"]
    assert catalog.platforms_by_word("no such platform") == []
    assert catalog.default_measure("vmware", "vm") is None


def test_the_service_reads_nothing_outside_its_catalog_directory(monkeypatch):
    seen: list[Path] = []
    real = catalog_files.read_bytes

    def spy(path: Path) -> bytes:
        seen.append(Path(path).resolve())
        return real(path)

    monkeypatch.setattr(catalog_files, "read_bytes", spy)
    load_catalog(None)
    assert seen and all(CATALOG_DIR.resolve() in path.parents for path in seen)
    package = XBOT / "src" / "pyxbotagent" / "catalog"
    for source in package.glob("*.py"):
        text = source.read_text(encoding="utf-8")
        for older in ("intent-cleanroom", "intent_cleanroom", "inputs/catalog", "metrics/data"):
            assert older not in text, f"{source.name} names {older}"


def _copy(tmp_path: Path) -> Path:
    target = tmp_path / "catalog"
    shutil.copytree(CATALOG_DIR, target)
    return target


def test_a_file_changed_after_signing_stops_the_start(tmp_path, monkeypatch):
    copy = _copy(tmp_path)
    words = copy / "scope-words.json"
    words.write_text(words.read_text(encoding="utf-8") + " ", encoding="utf-8")
    with pytest.raises(CatalogError, match="build_catalog"):
        load_catalog(directory=copy)
    # the service start itself refuses it, with no fallback
    monkeypatch.setattr(catalog_files, "DEFAULT_DIR", copy)
    with pytest.raises(CatalogError, match="changed after the catalog was signed"):
        build_runtime(Config())


def test_a_forged_signature_stops_the_start(tmp_path):
    copy = _copy(tmp_path)
    manifest = json.loads((copy / "catalog.json").read_text(encoding="utf-8"))
    day, _, short = manifest["catalog_version"].partition("-")
    for forged in (f"{day}-{'0' if short[0] != '0' else '1'}{short[1:]}", f"2026-{short}", short):
        manifest["catalog_version"] = forged
        (copy / "catalog.json").write_text(json.dumps(manifest), encoding="utf-8")
        with pytest.raises(CatalogError, match="do not match the manifest's version"):
            load_catalog(directory=copy)


def test_an_entry_off_its_schema_or_a_missing_file_stops_the_start(tmp_path):
    copy = _copy(tmp_path)
    directions = json.loads((copy / "family-directions.json").read_text(encoding="utf-8"))
    directions[0]["direction"] = "worse"
    (copy / "family-directions.json").write_text(json.dumps(directions), encoding="utf-8")
    with pytest.raises(CatalogError, match="FamilyDirection"):
        load_catalog(directory=copy)
    (copy / "aliases.json").unlink()
    with pytest.raises(CatalogError, match="missing"):
        load_catalog(directory=copy)


def test_the_shipped_catalog_passes_the_tools_checks_and_is_signed():
    build = _build_module()
    assert build.check(CATALOG_DIR) == []
    manifest = json.loads((CATALOG_DIR / "catalog.json").read_text(encoding="utf-8"))
    assert manifest["sources"] == []
    for older in ("intent-cleanroom", "intent_cleanroom", "inputs/catalog"):
        assert older not in (CATALOG_DIR / "catalog.json").read_text(encoding="utf-8")
        assert older not in BUILD_SCRIPT.read_text(encoding="utf-8"), f"build_catalog.py names {older}"


def _add_word(directory: Path, phrase: str, **fields) -> None:
    path = directory / "scope-words.json"
    rows = json.loads(path.read_text(encoding="utf-8"))
    rows.append({"phrase": phrase, "class": "lan", "subsystem": "sdwanmember", "platform": "fortigate",
                 "source": "a test decision", **fields})
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def test_an_edited_catalog_is_read_once_the_tool_has_signed_it(tmp_path):
    build = _build_module()
    copy = _copy(tmp_path)
    _add_word(copy, "wide area link")
    with pytest.raises(CatalogError):
        load_catalog(directory=copy)
    done = build.sign(copy, day="20260928")
    assert done["written"] and done["manifest"]["catalog_version"].startswith("20260928-")
    edited = load_catalog(directory=copy)
    assert edited.catalog_version() == done["manifest"]["catalog_version"]
    assert edited.kinds_by_word("Wide Area Link") == [("fortigate", "sdwanmember")]
    assert build.check(copy) == []


def test_signing_twice_is_stable(tmp_path):
    build = _build_module()
    copy = _copy(tmp_path)
    _add_word(copy, "wide area link")
    first = build.sign(copy, day="20260928")
    signed = (copy / "catalog.json").read_bytes()
    again = build.sign(copy, day="20260930")
    assert first["written"] and not again["written"]
    assert (copy / "catalog.json").read_bytes() == signed
    assert again["manifest"]["catalog_version"] == first["manifest"]["catalog_version"]


def _families(tmp_path: Path, families: list[str]) -> Path:
    path = tmp_path / "metric-families.json"
    path.write_text(json.dumps({"version": 1, "families": families, "grains": {}}), encoding="utf-8")
    return path


def _off_schema(directory: Path) -> None:
    _add_word(directory, "nowhere", subsystem=None, platform=None)


def _repeated(directory: Path) -> None:
    _add_word(directory, "sd-wan")
    _add_word(directory, "SD-WAN ")


def _drifted_direction(directory: Path) -> None:
    rows = json.loads((directory / "family-directions.json").read_text(encoding="utf-8"))
    rows[0]["aliases"].append("a word aliases.json never gives")
    (directory / "family-directions.json").write_text(json.dumps(rows), encoding="utf-8")


def _bad_direction(directory: Path) -> None:
    rows = json.loads((directory / "family-directions.json").read_text(encoding="utf-8"))
    rows[0]["direction"] = "worse"
    (directory / "family-directions.json").write_text(json.dumps(rows), encoding="utf-8")


def _unlisted(directory: Path) -> None:
    (directory / "conventions.json").write_text("[]", encoding="utf-8")


def _not_json(directory: Path) -> None:
    (directory / "aliases.json").write_text("[{", encoding="utf-8")


@pytest.mark.parametrize("spoil, says", [
    (_off_schema, "is not a ScopeWord"),
    (_repeated, "repeats entry"),
    (_bad_direction, "is not a FamilyDirection"),
    (_drifted_direction, "lists the words"),
    (_unlisted, "conventions.json"),
    (_not_json, "is not JSON"),
])
def test_the_tool_refuses_to_sign_an_invalid_catalog(tmp_path, spoil, says):
    build = _build_module()
    copy = _copy(tmp_path)
    signed = (copy / "catalog.json").read_bytes()
    spoil(copy)
    with pytest.raises(build.SignError, match=says):
        build.sign(copy, day="20260928")
    assert (copy / "catalog.json").read_bytes() == signed
    assert build.main(["--catalog", str(copy), "--day", "20260928"]) == 2
    assert (copy / "catalog.json").read_bytes() == signed


def test_the_tool_checks_family_names_against_ngs_own_list(tmp_path):
    build = _build_module()
    copy = _copy(tmp_path)
    families = sorted(build.ng_families())
    assert "memory" in families
    without_memory = _families(tmp_path, [one for one in families if one != "memory"])
    with pytest.raises(build.SignError, match="'memory', which NG does not list"):
        build.sign(copy, families_path=without_memory)
    with pytest.raises(build.SignError, match="cannot be read"):
        build.sign(copy, families_path=tmp_path / "missing.json")
    assert build.sign(copy, families_path=_families(tmp_path, families))["written"] is False
