#!/usr/bin/env python3
"""Read-only archive audit. Does not extract or execute upstream files."""
import argparse
import hashlib
import json
import pathlib
import tarfile
import subprocess

ROOT = pathlib.Path("work/upstream-audit")
ROOT.mkdir(parents=True, exist_ok=True)
BASE = "https://sourceforge.net/projects/xormon/files/xormon-ng/2.40/"
PACKAGES = {
    "xormon-ng-2.4.30-source.tar.gz": "5c52ef0a2124eff5801eca8fffffb14989b272dbf44e3baebc9d3f00fa1dac90",
    "xormon-ng-2.4.30.tar.gz": None,
    "xormon-ng-docker-2.4.30.tar.gz": "8f4f1297d5bf3df61c7df8db4a0926f5de54318af1d096d16a75c7d57e3848ad",
}
# Pins transcribed from SourceForge View details on 2026-11-23 Asia/Taipei.
# No installer pin was obtained: its calculated hash is NOT a verified official hash.
report = {"schema_version": 1, "official_hash_observed_date": "2026-11-23",
          "packages": {}, "gate": "NOT_PASSED"}
def canonical(name):
    name = name.removeprefix("./").removeprefix("app/")
    for anchor in ("server-nest/", "ui-react/", "common/"):
        if anchor in name:
            return name[name.index(anchor):]
    return name

def inspect(archive, label):
    inventory, excerpts = {}, {}
    with tarfile.open(archive, "r:*") as tf:
        for member in tf:
            if member.name.startswith("/") or ".." in pathlib.PurePosixPath(member.name).parts:
                raise ValueError("unsafe archive member: " + member.name)
            if not member.isfile():
                continue
            key = canonical(member.name)
            record = {"size": member.size}
            stream = tf.extractfile(member)
            digest = hashlib.sha256()
            capture = member.size < 100000 and (
                member.name.endswith(("package.json", "COPYRIGHT", "LICENSE", "Dockerfile", "nest-cli.json"))
                or "entrypoint" in member.name.lower())
            chunks = []
            while chunk := stream.read(1024 * 1024):
                digest.update(chunk)
                if capture:
                    chunks.append(chunk)
            record["sha256"] = digest.hexdigest()
            inventory[key] = record
            if capture:
                excerpts[key] = b"".join(chunks).decode("utf-8", errors="replace")
    (ROOT / (label + "-inventory.json")).write_text(json.dumps(inventory, indent=2))
    (ROOT / (label + "-excerpts.json")).write_text(json.dumps(excerpts, indent=2))
    return inventory, excerpts

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--package", choices=list(PACKAGES), required=True)
parser.add_argument("--extract-source", action="store_true")
args = parser.parse_args()
source = {}
for name, expected in PACKAGES.items():
    if name != args.package:
        continue
    destination = ROOT / name
    url = BASE + name + "/download"
    # Official SourceForge download service; avoid the HTML landing page.
    download_url = "https://downloads.sourceforge.net/project/xormon/xormon-ng/2.40/" + name
    if expected and destination.is_file() and hashlib.file_digest(destination.open("rb"), "sha256").hexdigest() == expected:
        print("Reusing checksum-verified archive " + name, flush=True)
        final_url = download_url
    else:
        print("Downloading " + name, flush=True)
        try:
            final_url = subprocess.check_output([
            "curl", "--fail", "--location", "--retry", "2", "--retry-delay", "5",
            "--connect-timeout", "30", "--max-time", "300", "--retry-max-time", "660",
            "--output", str(destination), "--write-out", "%{url_effective}",
            download_url,
            ], text=True).strip()
        except subprocess.CalledProcessError as error:
            report["gate"] = "BLOCKED_ARTIFACT_DOWNLOAD"
            report["packages"][name] = {"url": url, "download_url": download_url,
                "status": "FAIL", "curl_exit_code": error.returncode}
            (ROOT / "report.json").write_text(json.dumps(report, indent=2))
            raise
    digest = hashlib.file_digest(destination.open("rb"), "sha256").hexdigest()
    verified = expected is not None and digest == expected
    report["packages"][name] = {"url": url, "final_url": final_url,
        "bytes": destination.stat().st_size, "sha256": digest,
        "official_sha256": expected, "verified": verified}
    print(json.dumps({name: report["packages"][name]}), flush=True)
    if expected is not None and not verified:
        (ROOT / "report.json").write_text(json.dumps(report, indent=2))
        raise SystemExit("Official SHA-256 mismatch")
    inventory, excerpts = inspect(destination, name)
    if "source" in name:
        source = inventory
        print("SOURCE PACKAGE EXCERPTS", flush=True)
        for path, content in excerpts.items():
            if path.endswith(("package.json", "COPYRIGHT", "nest-cli.json")):
                print(path + "\n" + content, flush=True)
        print("SOURCE MICROSERVICE FILE COUNT", len([p for p in source if "microservice" in p.lower()]), flush=True)
        if args.extract_source:
            target = pathlib.Path("work/upstream-source")
            if target.exists():
                raise ValueError("source extraction target already exists")
            with tarfile.open(destination, "r:*") as tf:
                tf.extractall(target, filter="data")
            candidates = [p.parent for p in target.rglob("package.json") if p.parent.name == "server-nest"]
            if len(candidates) != 1:
                raise ValueError("could not identify a unique backend source directory")
            backend = candidates[0]
            package = json.loads((backend / "package.json").read_text())
            if package.get("version") != "2.4.30":
                raise ValueError("internal backend version mismatch")
            if not (backend.parent / "ui-react/package.json").is_file():
                raise ValueError("matching frontend source absent")
            # Fixed package root is discovered from the verified archive, not assumed.
            (ROOT / "source-root.json").write_text(json.dumps({"root": str(backend.parent.resolve())}))
    elif "docker" not in name:
        installer = inventory
        print("INSTALLER INVENTORY COUNT", len(installer), flush=True)
        report["source_runtime_comparison"] = "NOT_RUN: independent package inventory"
    else:
        with tarfile.open(destination, "r:*") as outer:
            manifests = [m for m in outer if m.name.removeprefix("./") == "manifest.json"]
            if not manifests:
                raise SystemExit("Docker manifest.json absent; format needs review")
            manifest = json.load(outer.extractfile(manifests[0]))
            print("DOCKER MANIFEST", json.dumps(manifest), flush=True)
            image = manifest[0]
            config = json.load(outer.extractfile(image["Config"]))
            print("DOCKER CONFIG", json.dumps(config), flush=True)
            runtime = {}
            runtime_excerpts = {}
            for layer in image["Layers"]:
                with tarfile.open(fileobj=outer.extractfile(layer), mode="r|*") as inner:
                    for member in inner:
                        key = canonical(member.name)
                        if not key.startswith(("server-nest/", "common/")):
                            continue
                        if not member.isfile():
                            continue
                        record = {"size": member.size}
                        if member.size < 100000 and (
                            "entrypoint" in key.lower() or key.endswith("package.json")
                            or "microservices" in key and key.endswith((".py", ".sh"))):
                            runtime_excerpts[key] = inner.extractfile(member).read().decode("utf-8", errors="replace")
                        runtime[key] = record
            (ROOT / "docker-runtime-inventory.json").write_text(json.dumps(runtime, indent=2))
            (ROOT / "docker-runtime-excerpts.json").write_text(json.dumps(runtime_excerpts, indent=2))
            print("RUNTIME INVENTORY COUNT", len(runtime), flush=True)
            report["source_runtime_comparison"] = "NOT_RUN: compare the independent inventories before G1"
            for path, content in runtime_excerpts.items():
                if path.endswith("package.json") and "node_modules" not in path:
                    print(path + "\n" + content, flush=True)
report["gate"] = "ARCHIVES_INSPECTED_REVIEW_REQUIRED"
report["limitations"] = [
    "Installer calculated hash has not been matched to an independently observed official value.",
    "Inventory differences alone do not prove missing corresponding source.",
    "Layer inventory is diagnostic and is not a whiteout-aware reconstructed filesystem.",
    "No upstream code executed; build, licensing and runtime acceptance are not passed."
]
(ROOT / "report.json").write_text(json.dumps(report, indent=2))
print(json.dumps(report, indent=2), flush=True)
