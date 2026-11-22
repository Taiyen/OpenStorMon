"""The index builder is deterministic: same source gives same bytes, digest follows the source, chunking rules hold."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.docs.build import BuildError, build_index, dump_index
from pyxbotagent.docs.index import INDEX_FILE

from .conftest import BASE, SOURCE, XBOT


def _cli():
    spec = importlib.util.spec_from_file_location("build_docs_index", XBOT / "tools" / "build_docs_index.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_the_shipped_index_is_exactly_a_build_of_the_synced_manual():
    fresh = dump_index(build_index(SOURCE, base=BASE))
    assert INDEX_FILE.read_text(encoding="utf-8") == fresh


def test_two_builds_of_the_same_source_are_the_same_bytes():
    assert dump_index(build_index(SOURCE, base=BASE)) == dump_index(build_index(SOURCE, base=BASE))


def test_the_shipped_index_matches_its_schema_and_names_its_source():
    index = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
    schemas.validate(index, "docs-index#/$defs/DocsIndex")
    manifest = json.loads((SOURCE / "MANIFEST.json").read_text(encoding="utf-8"))
    assert index["version"] == "agent.docs-index/1"
    assert index["source_dir"] == "data/docs"
    assert index["source_generated"] == manifest["source_generated"]
    assert index["generated"] == manifest["synced_at"]  # the source's date, never the day of the build
    assert index["page_count"] == len(manifest["pages"]) == len(index["pages"])
    assert index["chunk_count"] == len(index["chunks"])
    internal = [page for page in index["pages"] if page["internal"]]
    assert internal and all(page["url"] is None for page in internal)
    assert all(page["url"] for page in index["pages"] if not page["internal"])


def test_the_source_digest_is_the_pages_and_the_picture_list():
    manifest = json.loads((SOURCE / "MANIFEST.json").read_text(encoding="utf-8"))
    digest = hashlib.sha256()
    for entry in manifest["pages"]:
        digest.update(b"page\0" + entry["file"].encode("utf-8") + b"\0" + (SOURCE / entry["file"]).read_bytes()
                      + b"\0")
    digest.update(b"images\0" + (SOURCE / "IMAGES.json").read_bytes())
    assert build_index(SOURCE)["source_sha256"] == digest.hexdigest()


def test_the_command_line_check_passes_on_the_shipped_index(capsys):
    assert _cli().main([str(SOURCE), "--check"]) == 0
    assert capsys.readouterr().out.startswith("OK:")


def test_the_command_line_writes_where_it_is_told(tmp_path, tiny_source, capsys):
    out = tmp_path / "out" / "docs-index.json"
    assert _cli().main([str(tiny_source), "--out", str(out)]) == 0
    assert json.loads(out.read_text(encoding="utf-8"))["page_count"] == 3
    assert _cli().main([str(tiny_source), "--out", str(out), "--check"]) == 0
    (tiny_source / "pages" / "widgets.md").write_text("# Widgets\n\nA different page now, with new words.\n",
                                                        encoding="utf-8")
    assert _cli().main([str(tiny_source), "--out", str(out), "--check"]) == 1
    assert "source_sha256" in capsys.readouterr().out


def test_a_changed_page_changes_the_digest_and_nothing_else_of_the_header(tiny_source):
    before = build_index(tiny_source)
    page = tiny_source / "pages-internal" / "panels.md"
    page.write_text(page.read_text(encoding="utf-8") + "\nOne more sentence about panels.\n", encoding="utf-8")
    after = build_index(tiny_source)
    assert before["source_sha256"] != after["source_sha256"]
    assert (before["generated"], before["source_generated"]) == (after["generated"], after["source_generated"])
    assert before["generated"] == "2026-01-05"


def test_a_heading_with_nothing_under_it_merges_into_the_section_above(tiny_source):
    chunks = {chunk["id"]: chunk for chunk in build_index(tiny_source)["chunks"] if chunk["page"] == "pages/widgets.md"}
    assert set(chunks) == {"pages/widgets.md#widgets", "pages/widgets.md#configuration", "pages/widgets.md#removal"}
    configuration = chunks["pages/widgets.md#configuration"]
    assert "### Notes" in configuration["text"]
    assert configuration["heading_path"] == "Widgets ▸ Configuration"


def test_a_passage_lists_its_pictures_and_search_keeps_only_the_caption(tiny_source):
    chunks = {chunk["id"]: chunk for chunk in build_index(tiny_source)["chunks"]}
    configuration = chunks["pages/widgets.md#configuration"]
    assert configuration["images"] == ["panel/setup-dialog.png"]
    assert "Widget setup dialog" in configuration["search_text"]
    assert "docs.example" not in configuration["search_text"]
    assert "https://docs.example/pics/panel/setup-dialog.png" in configuration["text"]
    assert chunks["pages/widgets.md#removal"]["images"] == []


def test_a_long_section_is_split_but_never_inside_a_table(tiny_source):
    parts = [chunk for chunk in build_index(tiny_source)["chunks"] if chunk["page"] == "pages/tables.md"]
    assert len(parts) == 3
    assert [part["heading_path"] for part in parts] == ["Tables (1/3)", "Tables (2/3)", "Tables (3/3)"]
    with_rows = [part for part in parts if "| row 0 |" in part["text"]]
    assert len(with_rows) == 1
    assert "| key | text |" in with_rows[0]["text"] and "| row 19 |" in with_rows[0]["text"]
    assert [part["id"] for part in parts] == ["pages/tables.md#tables", "pages/tables.md#tables~2",
                                              "pages/tables.md#tables~3"]


def test_pages_carry_what_a_citation_needs_from_the_manifest(tiny_source):
    pages = {page["file"]: page for page in build_index(tiny_source)["pages"]}
    assert pages["pages/widgets.md"]["url"] == "https://docs.example/widgets"
    assert pages["pages/widgets.md"]["aliases"] == ["gadgets"]
    assert pages["pages/widgets.md"]["dated"] == "2026-01-02"
    assert pages["pages-internal/panels.md"] == {
        "file": "pages-internal/panels.md", "title": "Panels", "url": None, "internal": True, "category": "Features",
        "aliases": [], "dated": "2026-01-03", "headings": ["Panels"], "words": 12}


def test_a_source_without_the_pictures_list_builds_with_no_pictures(tiny_source):
    (tiny_source / "IMAGES.json").unlink()
    index = build_index(tiny_source)
    assert all(chunk["images"] == [] for chunk in index["chunks"])
    schemas.validate(index, "docs-index#/$defs/DocsIndex")


def test_a_page_the_manifest_names_but_the_source_lacks_stops_the_build(tiny_source):
    (tiny_source / "pages" / "tables.md").unlink()
    with pytest.raises(BuildError, match="pages/tables.md"):
        build_index(tiny_source)


def test_a_source_without_a_manifest_stops_the_build(tmp_path):
    shutil.copytree(SOURCE / "pages-internal", tmp_path / "pages-internal")
    with pytest.raises(BuildError, match="MANIFEST.json"):
        build_index(tmp_path)


def test_a_tab_heading_joins_its_first_section_and_a_tab_named_like_the_page_keeps_its_place():
    from pyxbotagent.docs.build import Limits, _page_chunks

    body = ("# Users\n\nWho may log in.\n\n## Users\n\n#### Groups\n\nGroups collect users that share rights.\n\n"
            "## SSO\n\n#### Setup\n\nSet the identity provider address and the client secret.\n")
    chunks = _page_chunks("pages/users.md", "Users", body, {}, Limits(), frozenset({"Users", "SSO"}))
    paths = [chunk["heading_path"] for chunk in chunks]
    assert paths == ["Users", "Users ▸ Users ▸ Groups", "Users ▸ SSO ▸ Setup"]
    # no section ends on the next tab's name: it opens the section it heads
    assert not any(chunk["text"].rstrip().endswith(("## Users", "## SSO")) for chunk in chunks)
    assert chunks[2]["text"].startswith("## SSO\n\n#### Setup")
