#!/usr/bin/env bash
#
# Builds the offline source-installer bundle for xormon-agent-nvidia (amd64):
#
#   xormon-agent-nvidia-<version>-src-amd64.tar.gz
#     install.sh                 <- the installer
#     go-toolchain-<ver>.tar.gz  <- bundled Go toolchain (for offline hosts)
#     agent.yaml getsysuuid.sh xormon-agent.service logrotate-xormon-agent
#     src/                       <- agent source, deps vendored, gRPC generated
#
# The result builds on a target host with NO internet and NO protoc — only a C
# compiler (gcc) is required there, because cgo cannot be bundled.
#
# Requires (on the build machine): go, internet (to vendor deps + fetch Go),
# and the gRPC code already generated in linux-grpc/ (CI's .build-go-services
# step does this; locally the *.pb.go files are present in the tree).
#
# Env:
#   GO          go binary to use            (default: go on PATH)
#   GO_VERSION  Go toolchain to bundle      (default: 1.26.8)
#   OUT         output directory            (default: current dir)
#
set -euo pipefail

GO="${GO:-go}"
GO_VERSION="${GO_VERSION:-1.26.8}"
OUT="${OUT:-$PWD}"

HERE="$(cd "$(dirname "$0")" && pwd)"   # .../linux-go/build/installer
LG="$(cd "$HERE/../.." && pwd)"         # .../linux-go

command -v "$GO" >/dev/null 2>&1 || { echo "ERROR: go not found (set GO=...)" >&2; exit 1; }

VERSION="$(grep '^\s*version:' "$LG/bin/agent.yaml" | awk -F'"' '{print $2}')"
[ -n "$VERSION" ] || { echo "ERROR: cannot read version from $LG/bin/agent.yaml" >&2; exit 1; }

for f in linux-grpc/linux.pb.go linux-grpc/linux_grpc.pb.go linux-grpc/metadata.pb.go; do
  [ -f "$LG/$f" ] || { echo "ERROR: missing $f — generate gRPC code first (protoc / .build-go-services)" >&2; exit 1; }
done

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
BUNDLE="xormon-agent-nvidia-$VERSION-src-amd64"
ROOT="$STAGE/$BUNDLE"
mkdir -p "$ROOT/src"

# --- stage the minimal build tree (matches the verified offline layout) ----
cp -a "$LG/go.mod" "$LG/go.sum" "$LG/linux-grpc" "$LG/agent" "$ROOT/src/"
# drop any stray build artifacts that might have been copied
rm -rf "$ROOT/src/agent/vendor"

# --- vendor every dependency (incl. go-nvml's cgo headers) ------------------
( cd "$ROOT/src/agent" && "$GO" mod vendor )

# --- bundle the Go toolchain for offline hosts ------------------------------
GO_TARBALL="go${GO_VERSION}.linux-amd64.tar.gz"
echo ">> Fetching Go ${GO_VERSION} toolchain to bundle ..."
if   command -v curl >/dev/null 2>&1; then curl -fSL "https://go.dev/dl/${GO_TARBALL}" -o "$ROOT/go-toolchain-${GO_VERSION}.tar.gz"
elif command -v wget >/dev/null 2>&1; then wget -O "$ROOT/go-toolchain-${GO_VERSION}.tar.gz" "https://go.dev/dl/${GO_TARBALL}"
else echo "ERROR: need curl or wget to fetch the Go toolchain" >&2; exit 1
fi

# --- install assets + the installer ----------------------------------------
cp "$LG/bin/agent.yaml"                                 "$ROOT/agent.yaml"
cp "$LG/agent/getsysuuid.sh"                            "$ROOT/getsysuuid.sh"
cp "$LG/build/lib/systemd/system/xormon-agent.service" "$ROOT/xormon-agent.service"
cp "$LG/build/etc/logrotate.d/xormon-agent"            "$ROOT/logrotate-xormon-agent"
cp "$HERE/install.sh"                                  "$ROOT/install.sh"
chmod 755 "$ROOT/install.sh" "$ROOT/getsysuuid.sh"

tar czf "$OUT/$BUNDLE.tar.gz" -C "$STAGE" "$BUNDLE"
echo "$OUT/$BUNDLE.tar.gz"
