#!/usr/bin/env python3
"""Create a Docker-load/OCI archive by adding compiled OpenStorMon files.

This is intended for controlled build environments without a Docker daemon. The
input archive must first be verified against the SHA-512 value in UPSTREAM.yml.
For normal CI, Dockerfile.openstormon remains the preferred build path.
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile


OPENSTORMON_VERSION = "2.3.21-osm.1"
OPENSTORMON_TAG = f"openstormon:{OPENSTORMON_VERSION}"
CREATED_BY = f"OpenStorMon overlay {OPENSTORMON_VERSION}"
COMMENT = "Independent GPLv3-or-later derivative of XorMon; no official Xorux support"
RUNTIME_UID = 1001
RUNTIME_GID = 1001


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", required=True, type=Path)
    parser.add_argument("--backend", required=True, type=Path)
    parser.add_argument("--frontend", required=True, type=Path)
    parser.add_argument("--repository-root", type=Path, default=Path.cwd())
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument(
        "--source-date-epoch",
        type=int,
        default=int(os.environ.get("SOURCE_DATE_EPOCH", "1788307200")),
    )
    return parser.parse_args()


def json_bytes(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode() + b"\n"


def digest_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def digest_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def write_blob(root: Path, value: bytes) -> tuple[str, int]:
    digest = digest_bytes(value)
    destination = root / "blobs" / "sha256" / digest
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(value)
    return digest, len(value)


def normalized_tarinfo(info: tarfile.TarInfo, epoch: int) -> tarfile.TarInfo:
    info.uid = 0
    info.gid = 0
    info.uname = "root"
    info.gname = "root"
    info.mtime = epoch
    if info.isdir():
        info.mode = 0o755
    elif info.isfile():
        info.mode = 0o755 if info.mode & 0o111 else 0o644
    return info


def add_tree(
    archive: tarfile.TarFile,
    source: Path,
    destination: Path,
    epoch: int,
) -> None:
    for item in [source, *sorted(source.rglob("*"))]:
        relative = item.relative_to(source)
        target = destination / relative
        archive.add(
            item,
            arcname=target.as_posix(),
            recursive=False,
            filter=lambda info: normalized_tarinfo(info, epoch),
        )


def add_opaque_marker(archive: tarfile.TarFile, directory: Path, epoch: int) -> None:
    marker = tarfile.TarInfo((directory / ".wh..wh..opq").as_posix())
    marker.size = 0
    marker.mode = 0o644
    marker.uid = 0
    marker.gid = 0
    marker.uname = "root"
    marker.gname = "root"
    marker.mtime = epoch
    archive.addfile(marker)


def add_runtime_directory(
    archive: tarfile.TarFile,
    directory: Path,
    mode: int,
    epoch: int,
) -> None:
    info = tarfile.TarInfo(directory.as_posix().rstrip("/") + "/")
    info.type = tarfile.DIRTYPE
    info.size = 0
    info.mode = mode
    info.uid = RUNTIME_UID
    info.gid = RUNTIME_GID
    info.uname = ""
    info.gname = ""
    info.mtime = epoch
    archive.addfile(info)


def build_layer(args: argparse.Namespace, output: Path) -> None:
    required_files = [
        (args.repository_root / "LICENSE", Path("app/LICENSE")),
        (args.repository_root / "COPYRIGHT", Path("app/COPYRIGHT")),
        (args.repository_root / "NOTICE", Path("app/NOTICE")),
        (args.repository_root / "MODIFICATIONS.md", Path("app/MODIFICATIONS.md")),
        (args.repository_root / "PROVENANCE.md", Path("app/PROVENANCE.md")),
        (args.repository_root / "THIRD_PARTY_NOTICES.md", Path("app/THIRD_PARTY_NOTICES.md")),
    ]

    with tarfile.open(output, mode="w", format=tarfile.PAX_FORMAT) as archive:
        # The upstream SSH-key bind mount targets a home path not present in the
        # static image. Pre-create its parent and PM2 state directory with the
        # upstream-documented numeric runtime ownership.
        for directory, mode in (
            (Path("home/xormon"), 0o750),
            (Path("home/xormon/.pm2"), 0o700),
            (Path("home/xormon/.ssh"), 0o700),
        ):
            add_runtime_directory(
                archive, directory, mode, args.source_date_epoch
            )

        # Hide stale files from the official image before adding complete rebuilt trees.
        add_opaque_marker(archive, Path("app/server-nest/dist"), args.source_date_epoch)
        add_opaque_marker(archive, Path("app/server-nest/client"), args.source_date_epoch)
        add_tree(
            archive,
            args.backend,
            Path("app/server-nest/dist"),
            args.source_date_epoch,
        )
        add_tree(
            archive,
            args.frontend,
            Path("app/server-nest/client"),
            args.source_date_epoch,
        )
        for source, destination in required_files:
            archive.add(
                source,
                arcname=destination.as_posix(),
                recursive=False,
                filter=lambda info: normalized_tarinfo(info, args.source_date_epoch),
            )


def created_time(epoch: int) -> str:
    value = dt.datetime.fromtimestamp(epoch, tz=dt.timezone.utc)
    return value.isoformat(timespec="seconds").replace("+00:00", "Z")


def extract_verified_archive(source: Path, destination: Path) -> None:
    # The official Docker archive contains a GNU sparse layer. Python's
    # tarfile extractor truncates that member and breaks its content digest,
    # so extraction must preserve GNU sparse metadata.
    subprocess.run(
        ["tar", "--sparse", "-xzf", str(source), "-C", str(destination)],
        check=True,
    )


def update_metadata(root: Path, layer_digest: str, layer_size: int, epoch: int) -> None:
    manifest_path = root / "manifest.json"
    docker_manifest = json.loads(manifest_path.read_text())
    if len(docker_manifest) != 1:
        raise RuntimeError("expected exactly one image in the base archive")
    entry = docker_manifest[0]

    old_config_path = root / entry["Config"]
    config = json.loads(old_config_path.read_text())
    created = created_time(epoch)

    environment = [
        value
        for value in config.setdefault("config", {}).get("Env", [])
        if not value.startswith(("XORMON_DISTRIBUTION=", "OPENSTORMON_DISTRIBUTION="))
    ]
    environment.append("OPENSTORMON_DISTRIBUTION=independent")
    config["config"]["Env"] = environment
    config["config"]["Labels"] = {
        **(config["config"].get("Labels") or {}),
        "org.opencontainers.image.base.name": "xormon:2.3.21",
        "org.opencontainers.image.description": (
            "Independent GPLv3-or-later derivative of XorMon; no official "
            "Xorux support"
        ),
        "org.opencontainers.image.licenses": "GPL-3.0-or-later",
        "org.opencontainers.image.title": "OpenStorMon",
        "org.opencontainers.image.version": OPENSTORMON_VERSION,
        "org.opencontainers.image.source": "https://github.com/Taiyen/OpenStorMon",
        "org.opencontainers.image.authors": "Taiyen H",
    }
    config["created"] = created
    config.setdefault("rootfs", {}).setdefault("diff_ids", []).append(
        f"sha256:{layer_digest}"
    )
    config.setdefault("history", []).append(
        {
            "created": created,
            "created_by": CREATED_BY,
            "comment": COMMENT,
        }
    )

    config_digest, config_size = write_blob(root, json_bytes(config))
    layer_path = f"blobs/sha256/{layer_digest}"
    entry["Config"] = f"blobs/sha256/{config_digest}"
    entry["RepoTags"] = [OPENSTORMON_TAG]
    entry.setdefault("Layers", []).append(layer_path)
    entry.setdefault("LayerSources", {})[f"sha256:{layer_digest}"] = {
        "mediaType": "application/vnd.oci.image.layer.v1.tar",
        "size": layer_size,
        "digest": f"sha256:{layer_digest}",
    }
    manifest_path.write_bytes(json_bytes(docker_manifest))

    repositories = {"openstormon": {OPENSTORMON_VERSION: layer_digest}}
    (root / "repositories").write_bytes(json_bytes(repositories))

    index_path = root / "index.json"
    index = json.loads(index_path.read_text())
    if len(index.get("manifests", [])) != 1:
        raise RuntimeError("expected exactly one OCI manifest in the base archive")
    descriptor = index["manifests"][0]
    old_oci_manifest_digest = descriptor["digest"].split(":", 1)[1]
    oci_manifest_path = root / "blobs" / "sha256" / old_oci_manifest_digest
    oci_manifest = json.loads(oci_manifest_path.read_text())
    oci_manifest["config"] = {
        **oci_manifest["config"],
        "digest": f"sha256:{config_digest}",
        "size": config_size,
    }
    oci_manifest.setdefault("layers", []).append(
        {
            "mediaType": "application/vnd.oci.image.layer.v1.tar",
            "digest": f"sha256:{layer_digest}",
            "size": layer_size,
        }
    )
    oci_manifest_digest, oci_manifest_size = write_blob(
        root, json_bytes(oci_manifest)
    )
    descriptor["digest"] = f"sha256:{oci_manifest_digest}"
    descriptor["size"] = oci_manifest_size
    descriptor["annotations"] = {
        **(descriptor.get("annotations") or {}),
        "io.containerd.image.name": f"docker.io/library/{OPENSTORMON_TAG}",
        "org.opencontainers.image.ref.name": OPENSTORMON_VERSION,
    }
    index_path.write_bytes(json_bytes(index))


def create_compressed_archive(root: Path, output: Path, epoch: int) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary_output = output.with_suffix(output.suffix + ".partial")
    tar_command = [
        "tar",
        "--sparse",
        "--sort=name",
        f"--mtime=@{epoch}",
        "--owner=0",
        "--group=0",
        "--numeric-owner",
        "-C",
        str(root),
        "-cf",
        "-",
        "blobs",
        "index.json",
        "manifest.json",
        "oci-layout",
        "repositories",
    ]
    with temporary_output.open("wb") as result:
        tar_process = subprocess.Popen(tar_command, stdout=subprocess.PIPE)
        assert tar_process.stdout is not None
        with gzip.GzipFile(fileobj=result, mode="wb", compresslevel=6, mtime=0) as gz:
            shutil.copyfileobj(tar_process.stdout, gz, length=1024 * 1024)
        tar_status = tar_process.wait()
    if tar_status != 0:
        temporary_output.unlink(missing_ok=True)
        raise RuntimeError(f"tar failed with exit status {tar_status}")
    temporary_output.replace(output)


def main() -> None:
    args = parse_args()
    for directory in (args.backend, args.frontend):
        if not directory.is_dir():
            raise SystemExit(f"missing compiled directory: {directory}")

    with tempfile.TemporaryDirectory(prefix="openstormon-image-") as temporary:
        root = Path(temporary) / "archive"
        root.mkdir()
        extract_verified_archive(args.base, root)

        layer_file = Path(temporary) / "openstormon-layer.tar"
        build_layer(args, layer_file)
        layer_digest = digest_file(layer_file)
        layer_size = layer_file.stat().st_size
        layer_destination = root / "blobs" / "sha256" / layer_digest
        layer_destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(layer_file, layer_destination)

        update_metadata(root, layer_digest, layer_size, args.source_date_epoch)
        create_compressed_archive(root, args.output, args.source_date_epoch)

    checksum = digest_file(args.output)
    print(f"created={args.output}")
    print(f"size={args.output.stat().st_size}")
    print(f"sha256={checksum}")
    print(f"layer_sha256={layer_digest}")


if __name__ == "__main__":
    main()
