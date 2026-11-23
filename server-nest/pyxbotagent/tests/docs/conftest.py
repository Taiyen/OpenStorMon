"""Fixtures for the docs tests: the real synced source/index, and a tiny made-up manual for the builder's rules."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pyxbotagent.docs import index as docs_index

XBOT = Path(__file__).resolve().parents[2]
BASE = XBOT
SOURCE = BASE / "data" / "docs"
PICS = SOURCE / "pics"


@pytest.fixture(scope="session")
def shipped():
    return docs_index.load_manual()


@pytest.fixture
def settings_file(tmp_path):
    def write(**changes: dict) -> Path:
        config = json.loads(docs_index.CONFIG_FILE.read_text(encoding="utf-8"))
        for section, values in changes.items():
            if isinstance(values, dict):
                config[section] = {**config[section], **values}
            else:
                config[section] = values
        path = tmp_path / "docs-config.json"
        path.write_text(json.dumps(config), encoding="utf-8")
        return path

    return write


PICTURE = "https://docs.example/pics/panel/setup-dialog.png"


@pytest.fixture
def tiny_source(tmp_path):
    # three pages: one published with a picture, one internal, one with a long table
    source = tmp_path / "manual"
    (source / "pages").mkdir(parents=True)
    (source / "pages-internal").mkdir()
    long_rows = "\n".join(f"| row {n} | " + " ".join(["value"] * 30) + " |" for n in range(20))
    pages = {
        "pages/widgets.md": (
            "---\ntitle: Widgets\nfetched: 2026-01-02\n---\n"
            "# Widgets\n\nA widget shows one chart on a dashboard page.\n\n"
            "## Configuration\n\nOpen the settings and choose a widget type from the list of types.\n\n"
            f"| [Widget setup dialog]({PICTURE}) |\n| --- |\n\n"
            "### Notes\n\n"
            "## Removal\n\nRemove a widget with the cross in its corner and confirm the removal.\n"),
        "pages-internal/panels.md": (
            "---\ntitle: Panels\nwritten: 2026-01-03\n---\n"
            "# Panels\n\nPanels group widgets that belong together on a dashboard page.\n"),
        "pages/tables.md": (
            "# Tables\n\nSome words before the big table so the section has a body.\n\n"
            "| key | text |\n| --- | --- |\n" + long_rows + "\n\nA closing paragraph after the table.\n"),
    }
    for name, text in pages.items():
        (source / name).write_text(text, encoding="utf-8")
    manifest = {
        "version": "docs-kb-manifest/1", "synced_at": "2026-01-05", "source_generated": "2026-01-04",
        "pages": [
            {"file": "pages/widgets.md", "title": "Widgets", "url": "https://docs.example/widgets", "internal": False,
             "category": "Features", "aliases": ["gadgets"]},
            {"file": "pages-internal/panels.md", "title": "Panels", "url": None, "internal": True,
             "category": "Features", "aliases": []},
            {"file": "pages/tables.md", "title": "Tables", "url": "https://docs.example/tables", "internal": False,
             "category": "Reference", "aliases": []},
        ],
    }
    (source / "MANIFEST.json").write_text(json.dumps(manifest), encoding="utf-8")
    images = {"version": "docs-images/1",
              "images": [{"url": PICTURE, "file": "panel/setup-dialog.png", "captions": ["Widget setup dialog"],
                          "pages": ["pages/widgets.md"]}]}
    (source / "IMAGES.json").write_text(json.dumps(images), encoding="utf-8")
    return source


@pytest.fixture
def example_manual():
    """Small independent pages run through the real indexer and search settings."""
    from pyxbotagent.docs.text import search_text, word_count

    def make(pages, **bands):
        config = json.loads(docs_index.CONFIG_FILE.read_text(encoding="utf-8"))
        config["bands"].update(bands)
        index = {"version": "agent.docs-index/1", "source_generated": "2026-01-01",
                 "source_sha256": "example-manual", "pages": [], "chunks": []}
        for number, (title, texts) in enumerate(pages):
            file = f"pages/feature-{number}.md"
            index["pages"].append({"file": file, "title": title, "url": f"https://docs.example/{number}",
                                   "internal": False, "category": "Features", "aliases": []})
            for position, text in enumerate(texts):
                heading = text.splitlines()[0].lstrip("# ")
                index["chunks"].append({"id": f"doc-{number}-{position}", "page": file, "heading": heading,
                                        "heading_path": f"{title} ▸ {heading}", "words": word_count(text),
                                        "text": text, "search_text": search_text(text), "images": []})
        return docs_index.Manual.from_documents(index, config)

    return make
