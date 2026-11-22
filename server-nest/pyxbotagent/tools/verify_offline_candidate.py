"""Run the local candidate gate without building or restarting NG; retain logs and the measured code hash."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]
from tools.offline_pilot import contract_hash


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    version = contract_hash()
    commands = [
        ("python", ROOT, [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests", "--tb=short",
                           f"--junitxml={args.output / 'python.xml'}"]),
        ("ng", ROOT.parent, ["./node_modules/.bin/jest", "--runInBand", "--roots", "src", "--testPathPatterns",
            "MetadataRegistry.spec.ts|metadata-routes.public.spec.ts|pyxbot-mcp.service.spec.ts|pyxbot-mcp.public.controller.spec.ts|pyxbot-mcp-tools.controller.spec.ts"]),
        ("typescript", ROOT.parent, ["./node_modules/.bin/tsc", "--noEmit", "--incremental", "false"]),
    ]
    results = []
    for name, cwd, command in commands:
        started = time.monotonic()
        try:
            result = subprocess.run(command, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=360)
            code, output = result.returncode, result.stdout
        except subprocess.TimeoutExpired as exc:
            code, output = 124, (exc.stdout or b"") + b"\nCandidate check timed out\n"
        (args.output / f"{name}.log").write_bytes(output)
        entry = {"name": name, "exit_code": code, "command": command, "seconds": round(time.monotonic() - started, 2)}
        results.append(entry)
        print(json.dumps(entry), flush=True)
    final = contract_hash()
    report = {"contract_sha256": version, "final_contract_sha256": final, "checks": results,
              "passed": final == version and all(one["exit_code"] == 0 for one in results)}
    (args.output / "verification.json").write_text(json.dumps(report, indent=2) + "\n")
    return int(not report["passed"])


if __name__ == "__main__":
    raise SystemExit(main())
