#!/usr/bin/env bash
#
# xormon-agent-nvidia source installer (amd64 / x86_64)
#
# Compiles the NVML-enabled agent against THIS host's libc (so the binary
# always matches the system it runs on), then installs/updates the systemd
# service. Mirrors the behaviour of the RPM.
#
# The NVIDIA driver is NOT required to build: go-nvml dlopens libnvidia-ml.so
# at runtime. On a host with no driver the agent simply reports no GPUs.
#
# OFFLINE-FRIENDLY: the Go toolchain, all Go dependencies (vendored) and the
# generated gRPC code are shipped inside this bundle. The build needs neither
# the internet nor protoc. The ONE external requirement is a C compiler (gcc)
# with libc headers, because cgo cannot be bundled — see the gcc note below.
#
# Optional environment overrides:
#   GO_VERSION   Go version to download IF no toolchain is bundled (fallback)
#   TARGET_IP    on a FRESH install, set the server host in agent.yaml
#   RUN_AS_USER  run the service as this existing user instead of "xormon"
#
set -euo pipefail

GO_VERSION="${GO_VERSION:-1.25.7}"
INSTALL_DIR=/opt/xormon-agent
SERVICE=xormon-agent.service
SERVICE_PATH="/usr/lib/systemd/system/$SERVICE"

HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/src"

die() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ]        || die "must run as root (try: sudo ./install.sh)"
[ "$(uname -s)" = Linux ] || die "Linux only"
case "$(uname -m)" in
  x86_64|amd64) ;;
  *) die "this installer is amd64/x86_64 only (detected $(uname -m))" ;;
esac
[ -d "$SRC/agent" ] || die "source tree not found at $SRC — is the bundle intact?"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

# --- ensure a C compiler (cgo needs one; it cannot be bundled) -------------
if ! command -v cc >/dev/null 2>&1 && ! command -v gcc >/dev/null 2>&1; then
  echo ">> C compiler not found; trying to install gcc via the system package manager..."
  if   command -v apt-get >/dev/null 2>&1; then apt-get update && apt-get install -y gcc
  elif command -v dnf     >/dev/null 2>&1; then dnf install -y gcc
  elif command -v yum     >/dev/null 2>&1; then yum install -y gcc
  elif command -v zypper  >/dev/null 2>&1; then zypper --non-interactive install gcc
  elif command -v apk     >/dev/null 2>&1; then apk add --no-cache gcc musl-dev
  else die "no C compiler and no supported package manager found.
       This host appears to be offline without gcc installed. cgo requires a
       C compiler that cannot be bundled. Install gcc (and its libc headers),
       then re-run this installer."
  fi
fi

# --- obtain the Go toolchain: prefer the bundled copy (offline) ------------
GOROOT=""
BUNDLED_GO="$(ls "$HERE"/go-toolchain*.tar.gz 2>/dev/null | head -1 || true)"
if [ -d "$HERE/go/bin" ]; then
  GOROOT="$HERE/go"                                   # pre-extracted toolchain
elif [ -n "$BUNDLED_GO" ]; then
  echo ">> Using bundled Go toolchain (offline)."
  tar -C "$WORK" -xzf "$BUNDLED_GO"
  GOROOT="$WORK/go"
else
  echo ">> No bundled Go toolchain; downloading Go ${GO_VERSION} ..."
  TARBALL="go${GO_VERSION}.linux-amd64.tar.gz"
  URL="https://go.dev/dl/${TARBALL}"
  if   command -v curl >/dev/null 2>&1; then curl -fSL "$URL" -o "$WORK/$TARBALL"
  elif command -v wget >/dev/null 2>&1; then wget -O "$WORK/$TARBALL" "$URL"
  else die "no bundled Go toolchain and no curl/wget to download one"
  fi
  tar -C "$WORK" -xzf "$WORK/$TARBALL"
  GOROOT="$WORK/go"
fi
GO="$GOROOT/bin/go"
[ -x "$GO" ] || die "Go toolchain not usable at $GO"
"$GO" version

# --- compile (fully offline: vendored deps, pre-generated gRPC) ------------
echo ">> Compiling the NVML-enabled agent (this may take a minute) ..."
mkdir -p "$INSTALL_DIR"
(
  cd "$SRC/agent"
  # -Wno-deprecated-declarations silences only go-nvml's deprecated-symbol
  # warnings; real warnings/errors are still shown. (-O2 -g are the cgo defaults.)
  GOFLAGS=-mod=vendor CGO_ENABLED=1 GOPROXY=off GOTOOLCHAIN=local \
  CGO_CFLAGS="-O2 -g -Wno-deprecated-declarations" \
  GOROOT="$GOROOT" GOCACHE="$WORK/gocache" \
    "$GO" build -tags nvml -o "$INSTALL_DIR/xormon-agent" .
)
chmod 755 "$INSTALL_DIR/xormon-agent"

# --- remember the previously configured service user (for upgrades) --------
PREV_USER=""
if [ -f "$SERVICE_PATH" ]; then
  PREV_USER="$(sed -n 's/^User=//p' "$SERVICE_PATH" | head -1)"
fi

# --- install static assets --------------------------------------------------
install -m 755 "$HERE/getsysuuid.sh"          "$INSTALL_DIR/getsysuuid.sh"
mkdir -p /usr/lib/systemd/system /etc/logrotate.d
install -m 644 "$HERE/xormon-agent.service"   "$SERVICE_PATH"
install -m 644 "$HERE/logrotate-xormon-agent" /etc/logrotate.d/xormon-agent

# --- config: preserve the customer's file on upgrade, merge new defaults ----
CONFIG="$INSTALL_DIR/agent.yaml"
if [ -f "$CONFIG" ]; then
  echo ">> Existing config found — merging new defaults, keeping your values."
  SAVE="$CONFIG.save"
  cp -p "$CONFIG" "$SAVE"
  install -m 644 "$HERE/agent.yaml" "$CONFIG"
  sed -i 's/self_monitoring: true/self_monitoring: false/' "$CONFIG"
  # ps collection is self-monitoring only for now; comment out the ps: section for production
  awk '/^ps:/{c=1} c&&/^[A-Za-z]/&&!/^ps:/{c=0} {print (c?"#":"")$0}' "$CONFIG" > "$CONFIG.tmp" && mv "$CONFIG.tmp" "$CONFIG"
  if python3 - "$CONFIG" "$SAVE" <<'PYEOF'
import sys, re

def read_sections(path):
    header, sections, order, current, buf = [], {}, [], None, []
    with open(path) as f:
        for line in f:
            m = re.match(r'^([a-zA-Z_]\w*):', line)
            if m:
                if current is None:
                    header = buf[:]
                else:
                    sections[current] = ''.join(buf)
                    order.append(current)
                current, buf = m.group(1), [line]
            else:
                buf.append(line)
    if current:
        sections[current] = ''.join(buf)
        order.append(current)
    return ''.join(header), order, sections

new_header, new_order, new_secs = read_sections(sys.argv[1])
_, _, old_secs = read_sections(sys.argv[2])

# customer section wins; sections added in this version keep their defaults
result = new_header + ''.join(old_secs.get(s, new_secs[s]) for s in new_order)

# always overwrite version with the new release value
ver = re.search(r'^  version:.*', new_secs.get('agent', ''), re.MULTILINE)
if ver:
    result = re.sub(r'^  version:.*', ver.group(), result, flags=re.MULTILINE)

with open(sys.argv[1], 'w') as f:
    f.write(result)
PYEOF
  then
    echo ">> Config merged successfully."
    rm -f "$SAVE"
  else
    echo ">> WARNING: config merge failed — restoring your previous config. Review $CONFIG against new defaults manually." >&2
    cp -p "$SAVE" "$CONFIG"
    rm -f "$SAVE"
  fi
else
  install -m 644 "$HERE/agent.yaml" "$CONFIG"
  sed -i 's/self_monitoring: true/self_monitoring: false/' "$CONFIG"
  # ps collection is self-monitoring only for now; comment out the ps: section for production
  awk '/^ps:/{c=1} c&&/^[A-Za-z]/&&!/^ps:/{c=0} {print (c?"#":"")$0}' "$CONFIG" > "$CONFIG.tmp" && mv "$CONFIG.tmp" "$CONFIG"
  # TARGET_IP accepts one host or a comma-separated list; each entry may carry
  # an optional :port (default 8162). The whole servers: block is regenerated.
  if [ -n "${TARGET_IP:-}" ]; then
    awk -v ips="$TARGET_IP" '
    function emit_servers(   n,i,arr,e,host,port,c) {
      print "servers:"
      n = split(ips, arr, ",")
      for (i = 1; i <= n; i++) {
        e = arr[i]; gsub(/[[:space:]]/, "", e)
        if (e == "") continue
        c = index(e, ":")
        if (c > 0) { host = substr(e, 1, c - 1); port = substr(e, c + 1) }
        else       { host = e; port = "8162" }
        if (port !~ /^[0-9]+$/) port = "8162"
        printf "  - host: \"%s\"\n    port: %s\n    tls: false\n", host, port
      }
    }
    /^servers:/ { emit_servers(); skip = 1; next }
    skip == 1 { if ($0 ~ /^[[:space:]]+[^[:space:]]/) next; else skip = 0 }
    { print }
    ' "$CONFIG" > "$CONFIG.tmp" && mv "$CONFIG.tmp" "$CONFIG"
  fi
fi
sed -i '/self_monitoring: true/d' "$CONFIG"

# --- service user -----------------------------------------------------------
if   [ -n "${RUN_AS_USER:-}" ];                          then AGENT_USER="$RUN_AS_USER"
elif [ -n "$PREV_USER" ] && [ "$PREV_USER" != xormon ];  then AGENT_USER="$PREV_USER"
else                                                          AGENT_USER="xormon"
fi

if [ "$AGENT_USER" != xormon ] && ! id "$AGENT_USER" >/dev/null 2>&1; then
  die "user '$AGENT_USER' does not exist — create it or set RUN_AS_USER to an existing user"
fi
if [ "$AGENT_USER" = xormon ] && ! id xormon >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /sbin/nologin xormon
fi

AGENT_GROUP="$(id -gn "$AGENT_USER" 2>/dev/null || echo "$AGENT_USER")"
chown -R "$AGENT_USER:$AGENT_GROUP" "$INSTALL_DIR"
sed -i "s/^User=.*/User=$AGENT_USER/"    "$SERVICE_PATH"
sed -i "s/^Group=.*/Group=$AGENT_GROUP/" "$SERVICE_PATH"

# --- system UUID + service start -------------------------------------------
if [ -x "$INSTALL_DIR/getsysuuid.sh" ]; then
  "$INSTALL_DIR/getsysuuid.sh" || echo ">> WARNING: getsysuuid.sh failed, UUID may not be set"
fi

systemctl daemon-reload || true
systemctl enable  "$SERVICE" || true
systemctl restart "$SERVICE" || true

echo
echo ">> xormon-agent-nvidia installed and started."
echo "   binary : $INSTALL_DIR/xormon-agent"
echo "   config : $CONFIG"
echo "   service: systemctl status $SERVICE"
