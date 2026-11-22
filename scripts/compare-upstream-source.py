#!/usr/bin/env python3
"""Inventory and classify a verified upstream tree against pinned Git base/fork."""
import argparse
import collections
import hashlib
import json
import pathlib
import subprocess
import tarfile
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source-root", required=True, type=pathlib.Path)
parser.add_argument("--base", required=True)
parser.add_argument("--fork", required=True)
parser.add_argument("--output", required=True, type=pathlib.Path)
args = parser.parse_args()
source_root = args.source_root.resolve()
args.output.mkdir(parents=True, exist_ok=True)

def git_inventory(ref):
    process = subprocess.Popen(["git", "archive", "--format=tar", ref], stdout=subprocess.PIPE)
    entries = {}
    with tarfile.open(fileobj=process.stdout, mode="r|") as archive:
        for member in archive:
            if member.isfile():
                stream = archive.extractfile(member)
                digest = hashlib.sha256()
                while chunk := stream.read(1024 * 1024):
                    digest.update(chunk)
                entries[member.name] = {"sha256": digest.hexdigest(),
                    "executable": bool(member.mode & 0o111), "kind": "file"}
            elif member.issym():
                entries[member.name] = {"sha256": hashlib.sha256(member.linkname.encode()).hexdigest(),
                    "executable": False, "kind": "symlink"}
    if process.wait() != 0:
        raise RuntimeError("git archive failed for " + ref)
    return entries

def source_inventory(root):
    entries = {}
    for path in root.rglob("*"):
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            entries[name] = {"sha256": hashlib.sha256(path.readlink().as_posix().encode()).hexdigest(),
                            "executable": False, "kind": "symlink"}
        elif path.is_file():
            with path.open("rb") as stream:
                digest = hashlib.file_digest(stream, "sha256").hexdigest()
            entries[name] = {"sha256": digest, "executable": bool(path.stat().st_mode & 0o111), "kind": "file"}
    return entries

base = git_inventory(args.base)
fork = git_inventory(args.fork)
upstream = source_inventory(source_root)
rows, merges, conflicts = [], {}, {}
for name in sorted(set(base) | set(fork) | set(upstream)):
    b, f, u = base.get(name), fork.get(name), upstream.get(name)
    if b == f == u:
        category = "unchanged"
    elif f == b:
        category = "upstream_only"
    elif u == b:
        category = "fork_only"
    elif f == u:
        category = "both_identical"
    else:
        category = "both_changed"
    row = {"path": name, "category": category, "base": b, "fork": f, "upstream": u}
    if category == "both_changed":
        if b is None or f is None or u is None:
            row["merge_result"] = "MANUAL_ADD_DELETE_REVIEW"
        elif any(item["kind"] != "file" for item in (b, f, u)):
            row["merge_result"] = "MANUAL_SYMLINK_REVIEW"
        else:
            bdata = subprocess.check_output(["git", "show", args.base + ":" + name])
            fdata = subprocess.check_output(["git", "show", args.fork + ":" + name])
            udata = (source_root / name).read_bytes()
            if any(b"\0" in data or len(data) > 2 * 1024 * 1024 for data in (bdata, fdata, udata)):
                row["merge_result"] = "MANUAL_BINARY_REVIEW"
            else:
                with tempfile.TemporaryDirectory(prefix="openstormon-three-way-") as folder:
                    paths = [pathlib.Path(folder) / item for item in ("fork", "base", "upstream")]
                    for path, data in zip(paths, (fdata, bdata, udata)):
                        path.write_bytes(data)
                    result = subprocess.run(["git", "merge-file", "-p", "-L", "OpenStorMon",
                        "-L", "XorMon-2.3.21", "-L", "XorMon-2.4.30",
                        *map(str, paths)], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                if result.returncode == 0:
                    row["merge_result"] = "TEXT_MERGE_CLEAN_REVIEW_REQUIRED"
                    merges[name] = result.stdout.decode("utf-8", errors="replace")
                elif 1 <= result.returncode <= 127:
                    row["merge_result"] = "TEXT_CONFLICT"
                    conflicts[name] = result.stdout.decode("utf-8", errors="replace")
                else:
                    row["merge_result"] = "MERGE_TOOL_ERROR"
                    row["merge_error"] = result.stderr.decode("utf-8", errors="replace")
        if b and f and u and f["executable"] != b["executable"] and u["executable"] != b["executable"]:
            row["mode_review"] = "Both sides changed executable permission"
    rows.append(row)

counts = dict(collections.Counter(row["category"] for row in rows))
report = {"schema_version": 1, "base": args.base, "fork": args.fork,
          "upstream_version": "2.4.30", "source_sha256":
          "5c52ef0a2124eff5801eca8fffffb14989b272dbf44e3baebc9d3f00fa1dac90",
          "counts": counts, "files": rows,
          "limitations": [
              "Classification is content/mode comparison, not behavioral compatibility.",
              "Clean text merges still require source, licensing and runtime review.",
              "No Git branch, upstream ref, tag, application version or source tree was modified."
          ]}
(args.output / "three-way-inventory.json").write_text(json.dumps(report, indent=2))
(args.output / "three-way-clean-merges.json").write_text(json.dumps(merges, indent=2))
(args.output / "three-way-conflicts.json").write_text(json.dumps(conflicts, indent=2))
print("THREE_WAY_COUNTS " + json.dumps(counts))
print("FORK_CHANGE_DISPOSITIONS " + json.dumps([
    {"path": row["path"], "category": row["category"], "merge_result": row.get("merge_result")}
    for row in rows if row["base"] != row["fork"]
]))
