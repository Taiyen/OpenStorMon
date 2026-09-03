#!/usr/bin/env python3
"""Fetch the pinned linux/amd64 TimescaleDB image and make a Docker-load archive."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request


REPOSITORY = "timescale/timescaledb"
DEFAULT_TAG = "2.29.2-pg16"
REGISTRY = "https://registry-1.docker.io"
AUTH = "https://auth.docker.io/token"
SOURCE_DATE_EPOCH = 1788307200


def digest_file(path: Path, algorithm: str = "sha256") -> str:
    digest = hashlib.new(algorithm)
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def json_bytes(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode() + b"\n"


class TokenManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._token = ""
        self._created = 0.0

    def get(self) -> str:
        with self._lock:
            if self._token and time.monotonic() - self._created < 180:
                return self._token
            query = urllib.parse.urlencode(
                {
                    "service": "registry.docker.io",
                    "scope": f"repository:{REPOSITORY}:pull",
                }
            )
            with urllib.request.urlopen(f"{AUTH}?{query}", timeout=60) as response:
                self._token = json.load(response)["token"]
            self._created = time.monotonic()
            return self._token

    def invalidate(self) -> None:
        with self._lock:
            self._token = ""
            self._created = 0.0


def registry_get(path: str, token: str, accept: str) -> tuple[bytes, str | None]:
    request = urllib.request.Request(f"{REGISTRY}{path}")
    request.add_header("Authorization", f"Bearer {token}")
    request.add_header("Accept", accept)
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read(), response.headers.get("Docker-Content-Digest")


def verify_digest(content: bytes, expected: str) -> None:
    algorithm, value = expected.split(":", 1)
    actual = hashlib.new(algorithm, content).hexdigest()
    if actual != value:
        raise RuntimeError(f"digest mismatch: expected {expected}, got {algorithm}:{actual}")


def curl_blob(digest: str, destination: Path, token_manager: TokenManager) -> None:
    for attempt in range(1, 4):
        token = token_manager.get()
        result = subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "4",
                "--retry-delay",
                "3",
                "-H",
                f"Authorization: Bearer {token}",
                "-o",
                str(destination),
                f"{REGISTRY}/v2/{REPOSITORY}/blobs/{digest}",
            ],
            check=False,
        )
        if result.returncode == 0:
            return
        token_manager.invalidate()
        if attempt == 3:
            raise RuntimeError(f"failed to download registry blob: {digest}")


def unpack_layer(
    descriptor: dict,
    diff_id: str,
    compressed_dir: Path,
    blob_dir: Path,
    token_manager: TokenManager,
) -> dict:
    compressed_digest = descriptor["digest"]
    compressed_path = compressed_dir / compressed_digest.split(":", 1)[1]
    curl_blob(compressed_digest, compressed_path, token_manager)

    if compressed_path.stat().st_size != descriptor["size"]:
        raise RuntimeError(f"compressed size mismatch: {compressed_digest}")
    if digest_file(compressed_path) != compressed_digest.split(":", 1)[1]:
        raise RuntimeError(f"compressed digest mismatch: {compressed_digest}")

    diff_algorithm, diff_value = diff_id.split(":", 1)
    if diff_algorithm != "sha256":
        raise RuntimeError(f"unsupported diff ID: {diff_id}")
    destination = blob_dir / diff_value
    with gzip.open(compressed_path, "rb") as source, destination.open("wb") as output:
        shutil.copyfileobj(source, output, length=1024 * 1024)
    compressed_path.unlink()

    if digest_file(destination) != diff_value:
        raise RuntimeError(f"uncompressed layer digest mismatch: {diff_id}")
    return {
        "mediaType": "application/vnd.oci.image.layer.v1.tar",
        "digest": diff_id,
        "size": destination.stat().st_size,
    }


def write_blob(blob_dir: Path, value: bytes) -> tuple[str, int]:
    digest = hashlib.sha256(value).hexdigest()
    (blob_dir / digest).write_bytes(value)
    return digest, len(value)


def create_archive(root: Path, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    partial = output.with_suffix(output.suffix + ".partial")
    tar_command = [
        "tar",
        "--sort=name",
        f"--mtime=@{SOURCE_DATE_EPOCH}",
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
    with partial.open("wb") as result:
        tar_process = subprocess.Popen(tar_command, stdout=subprocess.PIPE)
        assert tar_process.stdout is not None
        with gzip.GzipFile(fileobj=result, mode="wb", compresslevel=6, mtime=0) as gz:
            shutil.copyfileobj(tar_process.stdout, gz, length=1024 * 1024)
        status = tar_process.wait()
    if status != 0:
        partial.unlink(missing_ok=True)
        raise RuntimeError(f"tar failed with exit status {status}")
    partial.replace(output)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag", default=DEFAULT_TAG)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--workers", type=int, default=6)
    args = parser.parse_args()

    token_manager = TokenManager()
    token = token_manager.get()
    index_bytes, index_digest = registry_get(
        f"/v2/{REPOSITORY}/manifests/{args.tag}",
        token,
        "application/vnd.oci.image.index.v1+json",
    )
    if index_digest:
        verify_digest(index_bytes, index_digest)
    upstream_index = json.loads(index_bytes)
    candidates = [
        item
        for item in upstream_index["manifests"]
        if item.get("platform") == {"architecture": "amd64", "os": "linux"}
    ]
    if len(candidates) != 1:
        raise RuntimeError("unable to select exactly one linux/amd64 manifest")
    platform_descriptor = candidates[0]

    manifest_bytes, _ = registry_get(
        f"/v2/{REPOSITORY}/manifests/{platform_descriptor['digest']}",
        token_manager.get(),
        "application/vnd.oci.image.manifest.v1+json",
    )
    verify_digest(manifest_bytes, platform_descriptor["digest"])
    upstream_manifest = json.loads(manifest_bytes)

    config_descriptor = upstream_manifest["config"]
    config_bytes, _ = registry_get(
        f"/v2/{REPOSITORY}/blobs/{config_descriptor['digest']}",
        token_manager.get(),
        "application/octet-stream",
    )
    verify_digest(config_bytes, config_descriptor["digest"])
    config = json.loads(config_bytes)
    if config.get("architecture") != "amd64" or config.get("os") != "linux":
        raise RuntimeError("registry config is not linux/amd64")
    if "PG_MAJOR=16" not in config.get("config", {}).get("Env", []):
        raise RuntimeError("registry config is not PostgreSQL 16")

    layers = upstream_manifest["layers"]
    diff_ids = config["rootfs"]["diff_ids"]
    if len(layers) != len(diff_ids):
        raise RuntimeError("manifest layers and config diff IDs differ")

    with tempfile.TemporaryDirectory(prefix="timescaledb-image-") as temporary:
        root = Path(temporary) / "archive"
        blob_dir = root / "blobs" / "sha256"
        compressed_dir = Path(temporary) / "compressed"
        blob_dir.mkdir(parents=True)
        compressed_dir.mkdir()

        results: dict[int, dict] = {}
        with ThreadPoolExecutor(max_workers=args.workers) as executor:
            futures = {
                executor.submit(
                    unpack_layer,
                    descriptor,
                    diff_id,
                    compressed_dir,
                    blob_dir,
                    token_manager,
                ): index
                for index, (descriptor, diff_id) in enumerate(zip(layers, diff_ids))
            }
            for future in as_completed(futures):
                index = futures[future]
                results[index] = future.result()
                print(f"layer={index + 1}/{len(layers)} verified", flush=True)

        uncompressed_layers = [results[index] for index in range(len(layers))]
        config_digest = config_descriptor["digest"].split(":", 1)[1]
        (blob_dir / config_digest).write_bytes(config_bytes)

        oci_manifest = {
            "schemaVersion": 2,
            "mediaType": "application/vnd.oci.image.manifest.v1+json",
            "config": config_descriptor,
            "layers": uncompressed_layers,
        }
        oci_digest, oci_size = write_blob(blob_dir, json_bytes(oci_manifest))
        image_tag = f"{REPOSITORY}:{args.tag}"
        index = {
            "schemaVersion": 2,
            "mediaType": "application/vnd.oci.image.index.v1+json",
            "manifests": [
                {
                    "mediaType": "application/vnd.oci.image.manifest.v1+json",
                    "digest": f"sha256:{oci_digest}",
                    "size": oci_size,
                    "annotations": {
                        "io.containerd.image.name": f"docker.io/{image_tag}",
                        "org.opencontainers.image.ref.name": args.tag,
                    },
                }
            ],
        }
        (root / "index.json").write_bytes(json_bytes(index))
        (root / "oci-layout").write_bytes(
            json_bytes({"imageLayoutVersion": "1.0.0"})
        )

        layer_paths = [
            f"blobs/sha256/{descriptor['digest'].split(':', 1)[1]}"
            for descriptor in uncompressed_layers
        ]
        layer_sources = {
            descriptor["digest"]: descriptor for descriptor in uncompressed_layers
        }
        docker_manifest = [
            {
                "Config": f"blobs/sha256/{config_digest}",
                "RepoTags": [image_tag],
                "Layers": layer_paths,
                "LayerSources": layer_sources,
            }
        ]
        (root / "manifest.json").write_bytes(json_bytes(docker_manifest))
        (root / "repositories").write_bytes(
            json_bytes({REPOSITORY: {args.tag: diff_ids[-1].split(":", 1)[1]}})
        )

        create_archive(root, args.output)

    print(f"created={args.output}")
    print(f"size={args.output.stat().st_size}")
    print(f"sha256={digest_file(args.output)}")
    print(f"upstream_index_digest={index_digest}")
    print(f"upstream_amd64_manifest={platform_descriptor['digest']}")


if __name__ == "__main__":
    main()
