"""Refreshes the agent's manual (data/docs/ + data/docs-index.json) from the xormon.com website's source repository.
Run it by hand before a release; --check says whether the shipped manual is behind the site without writing.

    .venv/bin/python tools/refresh_docs.py --site /path/to/xormon.com [--pull] [--check]

Nothing is committed: the report ends with the git command for the changed files. Restart the agent afterwards, it
reads the index once per process."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from pyxbotagent.core import schemas  # noqa: E402
from pyxbotagent.docs.build import BuildError, build_index, dump_index  # noqa: E402
from pyxbotagent.docs.site_sync import SyncError, compare_docs, sync_site, write_docs  # noqa: E402

XBOT = Path(__file__).resolve().parents[1]
APP_REPO = XBOT.parents[1]
LIST_AT_MOST = 40


def _git(site: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(site), *args], capture_output=True, text=True, check=False)


def _index_text(docs: Path) -> str:
    index = build_index(docs, base=XBOT)
    problems = schemas.errors(index, "docs-index#/$defs/DocsIndex")
    if problems:
        raise BuildError("the built index does not match schema/docs-index.json: " + "; ".join(problems[:5]))
    return dump_index(index)


def _listed(title: str, items: list[str]) -> list[str]:
    if not items:
        return []
    lines = [f"{title} ({len(items)}):"] + [f"  - {item}" for item in items[:LIST_AT_MOST]]
    if len(items) > LIST_AT_MOST:
        lines.append(f"  … and {len(items) - LIST_AT_MOST} more")
    return lines


def _report(diff: dict[str, list[str]]) -> list[str]:
    def pages(kind: str) -> list[str]:
        return [path for path in diff[kind] if path.endswith(".md")]

    def pics(kind: str) -> int:
        return sum(1 for path in diff[kind] if path.startswith("pics/"))

    lines = _listed("pages added", pages("added")) + _listed("pages changed", pages("changed"))
    lines += _listed("pages removed", pages("removed"))
    lines.append(f"pictures: {pics('added')} added, {pics('changed')} changed, {pics('removed')} removed")
    return lines


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh the agent's manual from the xormon.com site repository.")
    parser.add_argument("--site", required=True, help="a checkout of git.xorux.com/webs/xormon.com")
    parser.add_argument("--pull", action="store_true", help="git pull the site checkout first")
    parser.add_argument("--check", action="store_true", help="write nothing; exit 1 when the manual is behind")
    parser.add_argument("--data", default=str(XBOT / "data"), help="where docs/ and docs-index.json live")
    parser.add_argument("--app-repo", default=str(APP_REPO), help="the nextgen checkout whose help links count")
    args = parser.parse_args(argv)

    site, data = Path(args.site), Path(args.data)
    docs, index_file = data / "docs", data / "docs-index.json"
    if args.pull:
        pulled = _git(site, "pull", "--ff-only")
        if pulled.returncode != 0:
            print(f"ERROR: git pull in {site} failed: {pulled.stderr.strip()}", file=sys.stderr)
            return 2
    head = _git(site, "log", "-1", "--format=%h %cs %s").stdout.strip()
    if _git(site, "status", "--porcelain").stdout.strip():
        print(f"WARNING: {site} has uncommitted changes; pages are dated by their last commit")

    try:
        previous = json.loads((docs / "MANIFEST.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        previous = None
    try:
        synced = sync_site(site, Path(args.app_repo), previous, docs / "pages-internal")
    except SyncError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    diff = compare_docs(synced, docs)
    changed = any(diff.values())

    print(f"site: {site} at {head}")
    print(f"manual: {synced.manifest['fetched']} pages from the site + {synced.manifest['internal']} in-house, "
          f"{synced.images['count']} pictures, newest change {synced.manifest['source_generated']}")
    print("\n".join(_report(diff)))
    print("\n".join(_listed("help links in the app that lead to no documentation page",
                            [f"{url} — {why}" for url, why in synced.skipped])))
    print("\n".join(_listed("in-house pages the site may cover now", synced.covered)))
    print("\n".join(_listed("notes", synced.notes)))

    if args.check:
        try:
            index_ok = (not changed and index_file.is_file()
                        and index_file.read_text(encoding="utf-8") == _index_text(docs))
        except BuildError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 2
        if changed or not index_ok:
            print("BEHIND: the manual differs from the site; run without --check to refresh it")
            return 1
        print("OK: the manual matches the site")
        return 0

    if changed:
        write_docs(synced, docs)
    try:
        text = _index_text(docs)
    except BuildError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    index_changed = not index_file.is_file() or index_file.read_text(encoding="utf-8") != text
    if index_changed:
        index_file.write_text(text, encoding="utf-8")
    if not changed and not index_changed:
        print("nothing to do: the manual already matches the site")
        return 0
    print(f"wrote {docs} and {index_file}")
    print("next: .venv/bin/python -m pytest tests/docs, then restart the agent; to commit (the local "
          "**/*.md exclude hides the pages from git status):")
    print(f"  git add -A -f {docs} {index_file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
