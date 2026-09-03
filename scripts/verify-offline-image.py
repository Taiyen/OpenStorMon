#!/usr/bin/env python3
"""Verify the Docker-load/OCI archive without extracting sparse base layers."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path
import tarfile


EXPECTED_TAG = "openstormon:2.3.21-osm.1"
EXPECTED_VERSION = "2.3.21-osm.1"
EXPECTED_RUNTIME_DIRECTORIES = {
    "home/xormon": (1001, 1001, 0o750),
    "home/xormon/.pm2": (1001, 1001, 0o700),
    "home/xormon/.ssh": (1001, 1001, 0o700),
}


def digest_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def digest_stream(stream) -> tuple[str, bytes | None]:
    digest = hashlib.sha256()
    capture = io.BytesIO()
    captured = True
    total = 0
    while chunk := stream.read(1024 * 1024):
        digest.update(chunk)
        total += len(chunk)
        if captured and total <= 2 * 1024 * 1024:
            capture.write(chunk)
        else:
            captured = False
    return digest.hexdigest(), capture.getvalue() if captured else None


def normalized(name: str) -> str:
    return name[2:] if name.startswith("./") else name


def verify_outer(archive_path: Path):
    blobs: dict[str, tuple[int, bytes | None]] = {}
    metadata: dict[str, bytes] = {}

    with tarfile.open(archive_path, mode="r|*") as archive:
        for member in archive:
            if not member.isfile():
                continue
            name = normalized(member.name)
            source = archive.extractfile(member)
            if source is None:
                raise RuntimeError(f"unable to read archive member: {name}")
            if name.startswith("blobs/sha256/"):
                expected = name.rsplit("/", 1)[1]
                actual, captured = digest_stream(source)
                if actual != expected:
                    raise RuntimeError(
                        f"blob digest mismatch: {name} expected {expected}, got {actual}"
                    )
                blobs[expected] = (member.size, captured)
            elif name in {"manifest.json", "index.json", "repositories", "oci-layout"}:
                metadata[name] = source.read()

    for required in ("manifest.json", "index.json", "repositories", "oci-layout"):
        if required not in metadata:
            raise RuntimeError(f"missing archive metadata: {required}")

    docker_manifest = json.loads(metadata["manifest.json"])
    if len(docker_manifest) != 1:
        raise RuntimeError("expected exactly one Docker image")
    entry = docker_manifest[0]
    if entry.get("RepoTags") != [EXPECTED_TAG]:
        raise RuntimeError(f"unexpected image tag: {entry.get('RepoTags')}")
    if len(entry.get("Layers", [])) != 30:
        raise RuntimeError("expected 30 Docker layers")

    config_digest = entry["Config"].rsplit("/", 1)[1]
    config_bytes = blobs[config_digest][1]
    if config_bytes is None:
        raise RuntimeError("image config was unexpectedly large")
    config = json.loads(config_bytes)
    if config.get("architecture") != "amd64" or config.get("os") != "linux":
        raise RuntimeError("expected a linux/amd64 image")
    if config.get("config", {}).get("Entrypoint") != ["/startup.sh"]:
        raise RuntimeError("upstream /startup.sh entrypoint was not preserved")
    if "OPENSTORMON_DISTRIBUTION=independent" not in config["config"].get("Env", []):
        raise RuntimeError("OpenStorMon distribution selector is missing")
    labels = config["config"].get("Labels") or {}
    if labels.get("org.opencontainers.image.version") != EXPECTED_VERSION:
        raise RuntimeError("OpenStorMon image version label is incorrect")
    if labels.get("org.opencontainers.image.base.name") != "xormon:2.3.21":
        raise RuntimeError("base image label is incorrect")
    if labels.get("org.opencontainers.image.title") != "OpenStorMon":
        raise RuntimeError("OpenStorMon title label is incorrect")
    if labels.get("org.opencontainers.image.licenses") != "GPL-3.0-or-later":
        raise RuntimeError("OpenStorMon license label is incorrect")
    if labels.get("org.opencontainers.image.source") != "https://github.com/Taiyen/OpenStorMon":
        raise RuntimeError("OpenStorMon source label is incorrect")
    if labels.get("org.opencontainers.image.authors") != "Taiyen H":
        raise RuntimeError("OpenStorMon author label is incorrect")
    if len(config.get("rootfs", {}).get("diff_ids", [])) != 30:
        raise RuntimeError("expected 30 config diff IDs")

    index = json.loads(metadata["index.json"])
    if len(index.get("manifests", [])) != 1:
        raise RuntimeError("expected one OCI manifest descriptor")
    oci_descriptor = index["manifests"][0]
    oci_digest = oci_descriptor["digest"].split(":", 1)[1]
    oci_size, oci_bytes = blobs[oci_digest]
    if oci_size != oci_descriptor["size"] or oci_bytes is None:
        raise RuntimeError("OCI manifest descriptor size is incorrect")
    oci_manifest = json.loads(oci_bytes)
    if len(oci_manifest.get("layers", [])) != 30:
        raise RuntimeError("expected 30 OCI layer descriptors")

    descriptors = [oci_manifest["config"], *oci_manifest["layers"]]
    for descriptor in descriptors:
        digest = descriptor["digest"].split(":", 1)[1]
        if digest not in blobs:
            raise RuntimeError(f"referenced OCI blob is missing: {digest}")
        if blobs[digest][0] != descriptor["size"]:
            raise RuntimeError(f"OCI descriptor size mismatch: {digest}")

    repositories = json.loads(metadata["repositories"])
    last_layer = entry["Layers"][-1].rsplit("/", 1)[1]
    if repositories != {"openstormon": {EXPECTED_VERSION: last_layer}}:
        raise RuntimeError("Docker repositories metadata is incorrect")

    return entry["Layers"][-1], len(blobs)


def verify_overlay(archive_path: Path, layer_name: str) -> None:
    required = {
        "app/server-nest/dist/config/entitlement/OpenStorMonPolicy.js": [
            b"OPENSTORMON_DISTRIBUTION",
            b"OpenStorMon",
        ],
        "app/server-nest/dist/config/License.js": [b"OpenStorMonPolicy"],
        "app/server-nest/dist/mail/templates/alerting-pure.hbs": [
            b"LPAR2RRD ALERT",
        ],
        "app/server-nest/dist/mail/templates/alerting.hbs": [
            b"OpenStorMon Alert",
        ],
        "app/server-nest/dist/service/oidc/loginSSO.html": [
            b"OpenStorMon SSO",
        ],
        "app/server-nest/dist/service/oidc/userRoles.hbs": [
            b"Parsed user roles",
        ],
        "app/server-nest/dist/app.service.js": [b"officialSupport"],
        "app/NOTICE": [b"independently maintained modified version"],
        "app/MODIFICATIONS.md": [b"OpenStorMonPolicy"],
        "app/PROVENANCE.md": [b"upstream-v2.3.21"],
        "app/THIRD_PARTY_NOTICES.md": [b"TimescaleDB companion image"],
        "app/server-nest/client/openstormon-color.svg": [b"OpenStorMon"],
    }
    found = set()
    opaque_markers = set()
    license_ui = False
    about_ui = False
    runtime_directories: dict[str, tuple[int, int, int]] = {}

    with tarfile.open(archive_path, mode="r:*") as archive:
        layer_member = archive.getmember(layer_name)
        layer_stream = archive.extractfile(layer_member)
        if layer_stream is None:
            raise RuntimeError("unable to read internal overlay layer")
        with tarfile.open(fileobj=layer_stream, mode="r|") as layer:
            for member in layer:
                name = normalized(member.name).rstrip("/")
                if member.isdir() and name in EXPECTED_RUNTIME_DIRECTORIES:
                    runtime_directories[name] = (
                        member.uid,
                        member.gid,
                        member.mode & 0o777,
                    )
                if member.name.endswith("/.wh..wh..opq"):
                    opaque_markers.add(name)
                if not member.isfile():
                    continue
                source = layer.extractfile(member)
                if source is None:
                    continue
                if name in required:
                    content = source.read()
                    if not all(token in content for token in required[name]):
                        raise RuntimeError(f"overlay assertion failed: {name}")
                    found.add(name)
                elif name.startswith("app/server-nest/client/assets/License-") and name.endswith(".js"):
                    content = source.read()
                    license_ui = (
                        b"OpenStorMon" in content
                        and b"Official Xorux support" in content
                    )
                elif name.startswith("app/server-nest/client/assets/About-") and name.endswith(".js"):
                    about_ui = EXPECTED_VERSION.encode() in source.read()

    missing = set(required) - found
    if missing:
        raise RuntimeError(f"overlay files are missing: {sorted(missing)}")
    if runtime_directories != EXPECTED_RUNTIME_DIRECTORIES:
        raise RuntimeError(
            f"runtime directory ownership is incorrect: {runtime_directories}"
        )
    expected_markers = {
        "app/server-nest/dist/.wh..wh..opq",
        "app/server-nest/client/.wh..wh..opq",
    }
    if opaque_markers != expected_markers:
        raise RuntimeError(f"opaque overlay markers are incorrect: {sorted(opaque_markers)}")
    if not license_ui or not about_ui:
        raise RuntimeError("compiled OpenStorMon UI assertions failed")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()

    layer_name, blob_count = verify_outer(args.archive)
    verify_overlay(args.archive, layer_name)
    checksum = digest_file(args.archive)
    print(f"sha256={checksum}")
    print(f"blobs={blob_count}")
    print("layers=30")
    print(f"tag={EXPECTED_TAG}")
    print("archive_verification=passed")


if __name__ == "__main__":
    main()
