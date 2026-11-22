"""Builds pyxbotagent/data/docs-index.json from the manual's source directory (MANIFEST.json, pages, IMAGES.json).
Run after syncing new docs, then restart the agent."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from pyxbotagent.core import schemas  # noqa: E402
from pyxbotagent.docs.build import BuildError, build_index, dump_index  # noqa: E402

XBOT = Path(__file__).resolve().parents[1]
BASE = XBOT
DEFAULT_OUT = XBOT / "data" / "docs-index.json"
# A page with less body than this is thin content, worth a word to whoever keeps the manual.
THIN_PAGE_WORDS = 40


def _stats(index: dict) -> list[str]:
    sizes = sorted(chunk["words"] for chunk in index["chunks"])
    count = len(sizes)
    limits = index["limits"]
    lines = [f"chunks {count} over {index['page_count']} pages",
             f"  words: min {sizes[0]}  median {sizes[count // 2]}  max {sizes[-1]}",
             f"  under {limits['min_chunk_words']} words: {sum(1 for size in sizes if size < limits['min_chunk_words'])}"
             f"   over {limits['max_chunk_words']}: {sum(1 for size in sizes if size > limits['max_chunk_words'])}"]
    thin = [page["file"] for page in index["pages"] if page["words"] < THIN_PAGE_WORDS]
    if thin:
        lines.append(f"thin pages (under {THIN_PAGE_WORDS} words of body): {len(thin)}")
        lines += [f"  - {name}" for name in thin]
    internal = sum(1 for page in index["pages"] if page["internal"])
    pictures = len({image for chunk in index["chunks"] for image in chunk["images"]})
    lines.append(f"citations: {index['page_count'] - internal} with an address, {internal} written in-house; "
                 f"pictures linked: {pictures}")
    return lines


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build pyxbotagent/data/docs-index.json from the manual's source directory.")
    parser.add_argument("source_dir", help="the manual's source directory (MANIFEST.json, pages, IMAGES.json)")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="where to write the index")
    parser.add_argument("--check", action="store_true", help="write nothing; exit 1 when the index differs")
    parser.add_argument("--stats", action="store_true", help="print the chunk sizes and thin pages")
    args = parser.parse_args(argv)

    try:
        index = build_index(args.source_dir, base=BASE)
    except BuildError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    problems = schemas.errors(index, "docs-index#/$defs/DocsIndex")
    if problems:
        print("ERROR: the built index does not match schema/docs-index.json:", file=sys.stderr)
        for problem in problems[:10]:
            print(f"  - {problem}", file=sys.stderr)
        return 2
    text = dump_index(index)
    out = Path(args.out)

    if args.check:
        try:
            have = out.read_text(encoding="utf-8")
        except OSError:
            print(f"STALE: {out} does not exist")
            return 1
        if have != text:
            try:
                old = json.loads(have)
            except ValueError:
                old = {}
            print(f"STALE: {out} differs from a build of {args.source_dir}")
            for key in ("version", "source_generated", "source_sha256", "page_count", "chunk_count"):
                if old.get(key) != index[key]:
                    print(f"  - {key}: {old.get(key)!r} -> {index[key]!r}")
            return 1
        print(f"OK: {out} matches {args.source_dir} ({index['page_count']} pages, {index['chunk_count']} chunks)")
        return 0

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding="utf-8")
    print(f"wrote {out}: {index['page_count']} pages, {index['chunk_count']} chunks, "
          f"{len(text.encode('utf-8')) / 1e6:.2f} MB (source {index['source_generated'] or 'undated'}, "
          f"sha256 {index['source_sha256'][:12]})")
    if args.stats:
        print("\n".join(_stats(index)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
