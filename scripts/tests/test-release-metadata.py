#!/usr/bin/env python3
import importlib.util
import pathlib
import shutil
import tempfile
import unittest
import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("release_metadata", ROOT / "scripts/release-metadata.py")
metadata = importlib.util.module_from_spec(spec)
spec.loader.exec_module(metadata)

class MetadataTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name)
        for file in ("VERSION", "UPSTREAM.yml", "server-nest/package.json",
                     "server-nest/package-lock.json", "ui-react/package.json",
                     "ui-react/package-lock.json", "deployment/compose.yml",
                     ".github/workflows/ci.yml", ".github/workflows/release.yml"):
            dest = self.root / file
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / file, dest)

    def test_baseline_is_valid(self):
        result = metadata.read_metadata(self.root)
        self.assertEqual(result["app_image_tag"], "openstormon:" + result["derivative_version"])
        self.assertNotIn("APP_SECRET", result)

    def mutate(self, key, value):
        path = self.root / "UPSTREAM.yml"
        data = yaml.safe_load(path.read_text())
        data[key] = value
        path.write_text(yaml.safe_dump(data))

    def test_invalid_hash_is_rejected(self):
        self.mutate("source_sha512", "not-a-hash")
        with self.assertRaisesRegex(ValueError, "source_sha512"):
            metadata.read_metadata(self.root)

    def test_mismatched_source_runtime_is_rejected(self):
        self.mutate("runtime_archive", "xormon-ng-docker-99.0.0.tar.gz")
        with self.assertRaisesRegex(ValueError, "runtime archive"):
            metadata.read_metadata(self.root)

    def test_db_major_drift_is_rejected(self):
        self.mutate("postgresql_major", 17)
        with self.assertRaisesRegex(ValueError, "PostgreSQL major"):
            metadata.read_metadata(self.root)

    def test_version_drift_is_rejected(self):
        (self.root / "VERSION").write_text("9.9.9-osm.1")
        with self.assertRaisesRegex(ValueError, "derivative_version"):
            metadata.read_metadata(self.root)

    def test_false_official_support_is_rejected(self):
        self.mutate("official_support", True)
        with self.assertRaisesRegex(ValueError, "official support"):
            metadata.read_metadata(self.root)

if __name__ == "__main__":
    unittest.main()
