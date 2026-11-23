#!/usr/bin/env python3
"""Inventory an exported official container without running its application."""
import collections
import hashlib
import json
import pathlib
import tarfile

root = pathlib.Path("work/runtime-audit")
root.mkdir(parents=True, exist_ok=True)
inventory, excerpts = {}, {}
with tarfile.open(root / "rootfs.tar", "r|") as archive:
    for member in archive:
        name = member.name.removeprefix("./")
        if not member.isfile():
            continue
        capture = member.size < 100000 and (
            name in ("startup.sh", "app/server-nest/package.json", "app/COPYRIGHT", "app/LICENSE")
            or ("license" in name.lower() or "copyright" in name.lower()) and name.startswith("app/")
            or "entrypoint" in name.lower() and not "node_modules" in name)
        application = name.startswith(("app/server-nest/", "app/common/"))
        if not application and not capture:
            continue
        stream = archive.extractfile(member)
        digest = hashlib.sha256()
        chunks = []
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
            if capture:
                chunks.append(chunk)
        if application:
            inventory[name.removeprefix("app/")] = {
                "sha256": digest.hexdigest(), "size": member.size,
                "mode": oct(member.mode), "uid": member.uid, "gid": member.gid}
        if capture:
            excerpts[name] = b"".join(chunks).decode("utf-8", errors="replace")

(root / "runtime-inventory.json").write_text(json.dumps(inventory, indent=2))
(root / "runtime-license-entrypoint-excerpts.json").write_text(json.dumps(excerpts, indent=2))
package = json.loads(excerpts["app/server-nest/package.json"])
if package.get("version") != "2.4.30":
    raise RuntimeError("Official pinned runtime internal version is not 2.4.30")
print("RUNTIME_INTERNAL_VERSION", package["version"])
print("RUNTIME_INVENTORY_FILES", len(inventory))
print("RUNTIME_STARTUP\n" + excerpts.get("startup.sh", "NOT_FOUND"))
print("RUNTIME_SOURCE_REVIEW_PATHS", json.dumps([
    name for name in inventory if "microservices" in name and
    "node_modules" not in name and pathlib.PurePosixPath(name).suffix in ("", ".jsc", ".jar", ".so", ".node")
]))
print("RUNTIME_LICENSE_PATHS", json.dumps(list(excerpts)))
