#!/usr/bin/env bash
# Local metadata gate. Runs the NG metadata audit over NG's build (server-nest/dist, read by
# tools/read-ng-definitions.js, no database) and fails when a change adds a new gap in the metric
# definitions: a stored column without a definition, a definition without label or known unit, and
# the other classes listed in GATE_ROLES of tools/audit_ng_metadata.py. An extraction error or a
# stage that could not be read is never a pass. Graph usage is checked only when the view
# extractor scripts are present; otherwise the gate says so and decides on the rest.
# No network, no model; a few seconds. It reads the build, so it runs after one.
#
#   tools/metadata_gate.sh                     # outputs into a fresh temporary folder
#   GATE_OUT=/some/dir tools/metadata_gate.sh  # outputs into a folder of your choice
#   tools/metadata_gate.sh --write-baseline    # by hand only, after reviewing gate.md
#
# Exit 0 = passed, 1 = failed, 3 = not run: nothing checked (the reader or NG's build is missing);
# gate.md in the output folder names every new finding and the NG source where it gets fixed. The baseline is
# tools/ng-metadata-baseline/findings.csv.
set -uo pipefail

agent="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="${GATE_OUT:-$(mktemp -d "${TMPDIR:-/tmp}/ng-metadata-gate.XXXXXX")}"

started=$(date +%s)
"$agent/.venv/bin/python" "$agent/tools/audit_ng_metadata.py" --gate \
    --baseline "$agent/tools/ng-metadata-baseline/findings.csv" \
    --out-dir "$out" "$@"
status=$?
echo "[metadata gate] exit $status after $(( $(date +%s) - started )) s; report: $out/gate.md"
exit $status
