#!/usr/bin/env python3
"""Validate release inputs and emit non-secret metadata; never edits deployment/.env."""
import argparse
import datetime
import json
import pathlib
import re
import subprocess
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]

def require(condition, message):
    if not condition:
        raise ValueError(message)

def read_metadata(root):
    upstream = yaml.safe_load((root / "UPSTREAM.yml").read_text())
    require(isinstance(upstream, dict), "UPSTREAM.yml must be a mapping")
    version = (root / "VERSION").read_text().strip()
    require(bool(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+-osm\.[0-9]+", version)), "invalid derivative version")
    original = str(upstream.get("upstream_version", ""))
    require(bool(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", original)), "invalid upstream version")
    require(version == upstream.get("derivative_version"), "VERSION and derivative_version differ")
    require(version.startswith(original + "-osm."), "upstream and derivative versions differ")
    for key in ("source_sha256", "runtime_sha256", "installer_sha256"):
        require(bool(re.fullmatch(r"[a-f0-9]{64}", str(upstream.get(key, "")))), key + " must be SHA-256")
    for key in ("timescaledb_index_digest", "timescaledb_amd64_manifest"):
        require(bool(re.fullmatch(r"sha256:[a-f0-9]{64}", str(upstream.get(key, "")))), key + " must be a SHA-256 digest")
    require(upstream.get("source_archive") == "xormon-ng-" + original + "-source.tar.gz", "source archive version mismatch")
    require(upstream.get("installer_archive") == "xormon-ng-" + original + ".tar.gz", "installer archive version mismatch")
    require(upstream.get("runtime_archive") == "xormon-ng-docker-" + original + ".tar.gz", "runtime archive version mismatch")
    require(bool(re.fullmatch(r"xorux/xormon-ng@sha256:[a-f0-9]{64}", upstream.get("runtime_base_image", ""))), "runtime image version mismatch")
    source_url = upstream.get("source_url", "")
    require(source_url.startswith("https://sourceforge.net/projects/xormon/files/xormon-ng/") and
            source_url.endswith("/" + upstream["source_archive"] + "/download"), "unexpected source URL")
    require(upstream.get("distribution") == "independent", "unexpected distribution")
    require(upstream.get("official_support") is False, "independent build cannot claim official support")
    pg = upstream.get("postgresql_major")
    db_image = upstream.get("timescaledb_image", "")
    db_match = re.fullmatch(r"timescale/timescaledb:([0-9]+\.[0-9]+\.[0-9]+)-pg([0-9]+)", db_image)
    require(db_match is not None and int(db_match[2]) == pg, "DB image and PostgreSQL major differ")
    for directory in ("server-nest", "ui-react"):
        package = json.loads((root / directory / "package.json").read_text())
        lock = json.loads((root / directory / "package-lock.json").read_text())
        require(package["version"] == version and lock["version"] == version and
                lock["packages"][""]["version"] == version, directory + " package/lock version mismatch")
        require(package["name"] == lock["name"] == lock["packages"][""]["name"], directory + " package/lock name mismatch")
    compose = yaml.safe_load((root / "deployment/compose.yml").read_text())
    require(compose["services"]["openstormon"]["image"] == "openstormon:" + version, "Compose application image mismatch")
    require(compose["services"]["timescaledb"]["image"] == db_image, "Compose DB image mismatch")
    for path in (".github/workflows/ci.yml", ".github/workflows/release.yml"):
        workflow = yaml.safe_load((root / path).read_text())
        require(str(workflow["env"]["OPENSTORMON_VERSION"]) == version, path + " version mismatch")
    return {
        "schema_version": 1, "derivative_version": version, "upstream_version": original,
        "platform": "linux/amd64", "app_image_tag": "openstormon:" + version,
        "runtime_base_image": upstream["runtime_base_image"],
        "source_archive": upstream["source_archive"], "source_url": source_url,
        "source_sha256": upstream["source_sha256"],
        "installer_archive": upstream["installer_archive"], "installer_sha256": upstream["installer_sha256"],
        "runtime_archive": upstream["runtime_archive"], "runtime_sha256": upstream["runtime_sha256"],
        "db_image": db_image, "db_digest": upstream["timescaledb_amd64_manifest"],
        "db_index_digest": upstream["timescaledb_index_digest"],
        "postgres_major": pg, "timescaledb_version": db_match[1],
    }

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--format", choices=("check", "json"), default="check")
    args = parser.parse_args()
    metadata = read_metadata(ROOT)
    if args.format == "json":
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        epoch = int(subprocess.check_output(["git", "show", "-s", "--format=%ct", "HEAD"], cwd=ROOT, text=True).strip())
        metadata.update(git_commit=commit, source_date_epoch=epoch,
                        commit_date_utc=datetime.datetime.fromtimestamp(epoch, datetime.timezone.utc).isoformat())
        print(json.dumps(metadata, indent=2))
    else:
        print("PASS: release input versions, lockfiles, hashes and DB pins are consistent")

if __name__ == "__main__":
    main()
