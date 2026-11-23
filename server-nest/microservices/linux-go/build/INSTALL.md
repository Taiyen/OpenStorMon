# XorMon Agent – Installation Guide

## Requirements

- Linux with systemd — architecture `amd64`, `arm64`, or `ppc64le`
  (see **Option A–D**), **or** AIX 7.2+ on `ppc64` (see **Option E**)
- Root privileges for installation

---

## Option A – Install via .deb package (amd64, Debian/Ubuntu)

The `.deb` package handles everything automatically: configures the agent,
detects the machine UUID, and starts the service.

Behaviour can be controlled via environment variables set before the `dpkg` call:

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_IP` | `localhost` | XorMon server(s): one host, or a comma-separated list. Each entry may add an optional `:port` (default `8162`). |
| `RUN_AS_USER` | `xormon` | User the agent service runs as |

### Basic install

```bash
dpkg -i xormon-agent-<version>-amd64.deb
```

Creates a `xormon` system user automatically and starts the service.

### Install with custom server IP

```bash
TARGET_IP=192.168.1.100 dpkg -i xormon-agent-<version>-amd64.deb
```

### Install reporting to multiple servers

Pass a comma-separated list. Each entry may add an optional `:port`
(defaults to `8162`). This writes one entry per server into `agent.yaml`, and
the agent reports to all of them.

```bash
TARGET_IP="192.168.1.100,192.168.1.101:9000" dpkg -i xormon-agent-<version>-amd64.deb
```

produces:

```yaml
servers:
  - host: "192.168.1.100"
    port: 8162
    tls: false
  - host: "192.168.1.101"
    port: 9000
    tls: false
```

### Install under an existing user (skip xormon user creation)

```bash
RUN_AS_USER=myuser dpkg -i xormon-agent-<version>-amd64.deb
```

The service will run as `myuser`. No new system user is created.
Both variables can be combined:

```bash
TARGET_IP=192.168.1.100 RUN_AS_USER=myuser dpkg -i xormon-agent-<version>-amd64.deb
```

You can change the server address at any time by editing
`/opt/xormon-agent/agent.yaml` and restarting the service.

---

## Option B – Install via .rpm package (amd64 / arm64 / ppc64le, RHEL / SUSE)

The `.rpm` package works the same way as the `.deb` — it handles user creation,
UUID detection, and service startup automatically.

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_IP` | `localhost` | XorMon server(s): one host, or a comma-separated list. Each entry may add an optional `:port` (default `8162`). |
| `RUN_AS_USER` | `xormon` | User the agent service runs as |

```bash
# Basic install
rpm -i xormon-agent-<version>-x86_64.rpm

# With custom server IP
TARGET_IP=192.168.1.100 rpm -i xormon-agent-<version>-x86_64.rpm

# Under an existing user
RUN_AS_USER=myuser rpm -i xormon-agent-<version>-x86_64.rpm
```

Available packages: `x86_64` (amd64), `aarch64` (arm64), `ppc64le`.

---

## Option C – Manual install from tar (any distro / architecture)

Use this method on RPM-based distributions (RHEL, SUSE, …) or non-amd64 architectures.

### 1. Extract files

```bash
mkdir -p /opt/xormon-agent
tar xzf xormon-agent-<version>-<arch>.tar.gz -C /opt/xormon-agent
chmod 755 /opt/xormon-agent/agent /opt/xormon-agent/getsysuuid.sh
chmod 644 /opt/xormon-agent/agent.yaml
```

### 2. Configure the agent

Open `/opt/xormon-agent/agent.yaml` and set the XorMon server address:

```yaml
servers:
  - host: "192.168.1.100"   # ← your XorMon server IP or hostname
    port: 8162
    tls: false
```

### 3. Create system user

```bash
useradd --system --no-create-home --shell /sbin/nologin xormon
chown -R xormon:xormon /opt/xormon-agent
```

### 4. Detect machine UUID

The UUID uniquely identifies this host in XorMon. Run as root:

```bash
/opt/xormon-agent/getsysuuid.sh
```

The script reads the UUID from `/sys/class/dmi/id/product_uuid`, `dmidecode`,
or `/etc/machine-id` (fallback) and writes it into `agent.yaml` automatically.

### 5. Create systemd service

Create `/etc/systemd/system/xormon-agent.service`:

```ini
[Unit]
Description=Xormon Agent
After=network.target

[Service]
Type=simple
ExecStart=/opt/xormon-agent/agent
StandardOutput=file:/var/log/xormon-agent.log
StandardError=file:/var/log/xormon-agent.err
WorkingDirectory=/opt/xormon-agent
User=xormon
Group=xormon
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=/opt/xormon-agent

[Install]
WantedBy=multi-user.target
```

### 6. Enable and start

```bash
systemctl daemon-reload
systemctl enable xormon-agent.service
systemctl start xormon-agent.service
```

---

## Option D – NVIDIA GPU agent (amd64)

Use this to monitor **NVIDIA GPUs**. The `nvidia-xormon-agent` package installs
the same agent into the same location (`/opt/xormon-agent`) and uses the same
service as the plain agent, but with NVML support compiled in. It **replaces**
the plain `xormon-agent` — don't run both on one host.

Three formats are published, all **amd64 only**:

| Format | File | When to use |
|--------|------|-------------|
| `.deb` | `nvidia-xormon-agent-<version>-amd64.deb` | Debian/Ubuntu, recent glibc |
| `.rpm` | `nvidia-xormon-agent-<version>-x86_64.rpm` | RHEL/SUSE, recent glibc |
| source bundle | `nvidia-xormon-agent-<version>-src-amd64.tar.gz` | any distro; guaranteed compatibility |

The prebuilt `.deb`/`.rpm` are the quickest. But because NVML support is
dynamically linked (see the explanation under D-3), they require a glibc **at
least as new** as the build host's. If a prebuilt package fails to start with a
glibc error — or you want a binary guaranteed to match the host — use the
**source bundle** (D-3), which compiles on the target machine.

`TARGET_IP` and `RUN_AS_USER` behave exactly as in Option A/B (applied on a
fresh install only).

### D-1 — Prebuilt .deb (Debian / Ubuntu)

The `.deb` is converted from the `.rpm` and does **not** carry the "replaces
xormon-agent" metadata, so if the plain agent is already installed, remove it
first to avoid a file conflict:

```bash
dpkg -r xormon-agent 2>/dev/null || true
TARGET_IP=192.168.1.100 dpkg -i nvidia-xormon-agent-<version>-amd64.deb
```

### D-2 — Prebuilt .rpm (RHEL / SUSE)

The `.rpm` declares `Obsoletes`/`Conflicts` on `xormon-agent`, so an existing
plain agent is replaced automatically:

```bash
# fresh install
TARGET_IP=192.168.1.100 rpm -i nvidia-xormon-agent-<version>-x86_64.rpm

# replacing an existing plain or older nvidia agent
rpm -U --nodeps nvidia-xormon-agent-<version>-x86_64.rpm
```

### D-3 — Compile-on-host source installer (offline-friendly)

The download is a self-contained bundle,
`nvidia-xormon-agent-<version>-src-amd64.tar.gz`, that compiles the agent
**on the target machine**.

#### Why does this one compile on the host instead of shipping a binary?

NVIDIA monitoring uses the [go-nvml](https://github.com/NVIDIA/go-nvml)
bindings, which call `libnvidia-ml.so` through **cgo**. That has two
consequences the plain agent doesn't have:

- **It needs a C compiler, and the resulting binary is dynamically linked to
  glibc.** The plain agent is built fully static (`CGO_ENABLED=0`) and runs on
  any Linux. A cgo binary instead requires a glibc **at least as new as the one
  it was built against** — so a single prebuilt binary would fail to start on
  any host with an older glibc (a very common situation across the mix of RHEL,
  Ubuntu, SUSE, etc. versions customers run). Compiling on the target host links
  against **that host's own glibc**, so it always matches. This is why we build
  on the machine "most of the time" rather than shipping one binary.
- **The NVIDIA driver is *not* required to build.** `libnvidia-ml.so` is loaded
  at runtime via `dlopen`, not linked at build time. The bundle vendors an
  NVML header that is intentionally older than current drivers — NVML is
  backward-compatible, so a binary built against an older NVML keeps working on
  newer drivers (the reverse is not guaranteed). If no driver is present the
  agent still runs and simply reports no GPUs.

To keep this possible offline, the bundle already contains the **Go toolchain**,
all **Go dependencies** (vendored), and the **generated gRPC code** — so the
build needs no internet and no extra tooling. The only requirement on the host
is a C compiler.

#### Requirements (this option)

- amd64 / x86_64, systemd, root
- A C compiler (`gcc`) with libc headers. On an online host the installer
  installs gcc automatically (apt/dnf/yum/zypper/apk). On an **air-gapped** host
  install it first, e.g. `dnf install gcc` or `apt-get install gcc`.

#### 1. Copy and extract the bundle

```bash
tar xzf nvidia-xormon-agent-<version>-src-amd64.tar.gz
cd nvidia-xormon-agent-<version>-src-amd64
```

#### 2. Run the installer as root

```bash
# Basic install (service user "xormon", server address taken from agent.yaml)
sudo ./install.sh

# With custom server IP and/or an existing user (env vars BEFORE the command)
sudo TARGET_IP=192.168.1.100 RUN_AS_USER=myuser ./install.sh
```

The installer extracts the bundled Go, compiles the NVML agent against this
host's libc, installs to `/opt/xormon-agent`, creates the user, and starts the
`xormon-agent` service. The same `TARGET_IP` / `RUN_AS_USER` variables as the
package installers apply (fresh install only).

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_IP` | from `agent.yaml` | XorMon server(s): one host or a comma-separated list, each with an optional `:port` (default `8162`). Fresh install only. |
| `RUN_AS_USER` | `xormon` | User the agent service runs as |
| `GO_VERSION` | bundled | Only used as a fallback if the bundled toolchain is missing |

#### 3. Verify GPU monitoring

```bash
systemctl status xormon-agent
ldconfig -p | grep libnvidia-ml      # confirms the NVIDIA driver/NVML is present
tail -f /var/log/xormon-agent.log
```

Upgrades work exactly like the package installers (Option A/B): re-run
`install.sh` from a newer bundle — your `agent.yaml` is preserved and merged,
the service user is kept, and the service is restarted.

---

## Option E – AIX (ppc64) install via rpm + SRC service

AIX ships as an **rpm** (`xormon-agent-<version>-aix-ppc64.rpm`, for the AIX
`rpm` command). It registers the agent as a **System Resource Controller (SRC)
subsystem** — the native AIX equivalent of a systemd service:

| systemd | AIX / SRC equivalent |
|---------|----------------------|
| `Restart=always` | `mkssys -R` (respawn on abnormal exit) |
| `systemctl start xormon-agent` | `startsrc -s xormon-agent` |
| `systemctl stop xormon-agent` | `stopsrc -s xormon-agent` |
| `systemctl status xormon-agent` | `lssrc -s xormon-agent` |
| boot start (`WantedBy=multi-user.target`) | `/etc/inittab` entry running `startsrc` |
| `StandardOutput`/`StandardError` | `mkssys -o`/`-e` log files |

> **No UUID step on AIX.** Unlike x86 (`getsysuuid.sh`), the AIX agent derives
> its identity from the system serial/partition and is mapped to its HMC LPAR by
> the XorMon server — there is no local UUID to detect.

### Requirements

- AIX 7.2+ on POWER (`ppc64`), root privileges
- POWER8 or newer processor mode (the Go runtime needs POWER8 instructions);
  the rpm refuses to install on older AIX or POWER7 mode
- Standard SRC tooling (`mkssys`, `startsrc`, `lssrc`) — present on every AIX

### Install from rpm

```sh
TARGET_IP=192.168.1.100 rpm -ivh xormon-agent-<version>-aix-ppc64.rpm   # install
rpm -Uvh xormon-agent-<new-version>-aix-ppc64.rpm                        # upgrade
rpm -e xormon-agent                                                      # uninstall
```

The rpm copies the agent to `/opt/xormon-agent`, creates the `xormon` system
user (unless `RUN_AS_USER` is given), defines the `xormon-agent` SRC subsystem
(respawn enabled), adds an `/etc/inittab` entry so it starts on boot, and starts
it immediately. On upgrade `agent.yaml` and the service user are kept and the
`version` in `agent.yaml` is updated. An agent installed from the tarball of an
earlier release is taken over by installing the rpm; its `agent.yaml` and user
are kept.

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_IP` | `localhost` | XorMon server(s): one host or a comma-separated list, each with an optional `:port` (default `8162`). Fresh install only. |
| `RUN_AS_USER` | `xormon` | User the agent runs as |

### Service management

```sh
lssrc  -s xormon-agent     # status
startsrc -s xormon-agent   # start
stopsrc  -s xormon-agent   # stop
```

Logs are written to `/var/log/xormon-agent.log` and `/var/log/xormon-agent.err`.

### Uninstall

`rpm -e xormon-agent` (above) stops the agent and removes the SRC subsystem and
the inittab entry. For a tarball installation from an earlier release that was
never migrated to the rpm:

```sh
stopsrc -s xormon-agent
rmssys  -s xormon-agent
rmitab  xmagt
rm -rf /opt/xormon-agent
rm -f /var/log/xormon-agent.log /var/log/xormon-agent.err
# optional: rmuser xormon
```

---

## Agent user

The packages and installers create the system user `xormon` with the next free
UID and the distribution's default group. If that doesn't match your
conventions for application accounts (reserved UID ranges, naming, the same UID
on all hosts), either:

- **create the user yourself before the installation** and pass it in
  `RUN_AS_USER`; nothing is created then:

  ```bash
  useradd --system -u 1234 -g mygroup --no-create-home --shell /sbin/nologin myuser
  TARGET_IP=192.168.1.100 RUN_AS_USER=myuser rpm -i xormon-agent-<version>-x86_64.rpm
  ```

- **or change the created user afterwards.**

  Change UID / GID — the service refers to the user by name, so only the file
  ownership needs fixing. Run `groupmod` only if `id -gn xormon` shows a
  `xormon` group created for the agent, not a shared one like `users`:

  ```bash
  systemctl stop xormon-agent
  usermod -u 1234 xormon
  groupmod -g 1234 xormon
  chown -R xormon:xormon /opt/xormon-agent
  systemctl start xormon-agent
  ```

  Rename the user / group — the name is stored as `User=` / `Group=` in the
  service unit, so update it there too (edit the unit file itself, not a
  `systemctl edit` drop-in: upgrades read the user from the unit file):

  ```bash
  systemctl stop xormon-agent
  usermod -l myuser xormon
  groupmod -n mygroup xormon
  for f in /usr/lib/systemd/system/xormon-agent.service /etc/systemd/system/xormon-agent.service; do
    [ -f "$f" ] && [ ! -L "$f" ] && sed -i 's/^User=.*/User=myuser/; s/^Group=.*/Group=mygroup/' "$f"
  done
  systemctl daemon-reload
  systemctl start xormon-agent
  ```

Upgrades keep whichever user the service runs as. For AIX see
[INSTALL-AIX.md](INSTALL-AIX.md#agent-user).

---

## Testing the connection (debug mode)

To verify a fresh install can reach the XorMon server before relying on the
background service, run the agent once with `-d` (or `--debug`). This mirrors the
old `lpar2rrd` agent's `-d` option: it **tests the connection** to each server in
`agent.yaml`, then collects **one minute** of metric samples and **sends them
immediately**, printing the result — instead of running continuously.

```bash
cd /opt/xormon-agent
./agent -d
```

What it does, in order:

1. Connects to every server listed in `agent.yaml`. If **none** are reachable it
   prints the failure and exits with a non-zero status — nothing is collected.
2. On success, collects one minute of samples (the CPU collector samples over a
   full minute, so this step takes ~60 seconds).
3. Sends the collected metrics, architecture, and configuration to the server(s)
   right away and exits.

Example output:

```
[DEBUG] Debug mode enabled - will test connection and send data immediately
Testing connection to server(s)...
  - 192.168.1.100:8162: connected
Connection OK. Collecting one minute of metric samples...
Collected 12 metric entities and 3 architectures. Sending to server(s)...
Debug run complete.
```

The agent runs in the foreground and the service does not need to be stopped —
the debug run is a separate one-shot process. Debug mode also forces verbose
logging to stdout so any send errors are shown.

---

## Service management

```bash
systemctl status xormon-agent     # current status
systemctl stop xormon-agent       # stop
systemctl restart xormon-agent    # restart after config change
```

## Logs

`/var/log/xormon-agent.log` Standard output
`/var/log/xormon-agent.err` Errors

```bash
tail -f /var/log/xormon-agent.log
journalctl -u xormon-agent -f
```

Logs rotate daily, keeping 7 days (configured via `/etc/logrotate.d/xormon-agent`).

---

## Upgrade

### Package upgrade (.deb / .rpm)

Upgrades are handled automatically — just install the newer package over the
existing one. Your `agent.yaml` is preserved: the previous configuration is
backed up and merged on top of the new version's defaults (so config keys added
in the new release are picked up automatically), the service user is retained,
and the service is restarted.

```bash
# RPM (RHEL / SUSE)
rpm -U --nodeps xormon-agent-<new-version>-x86_64.rpm

# DEB (Debian / Ubuntu)
dpkg -i xormon-agent-<new-version>-amd64.deb
```

`TARGET_IP` and `RUN_AS_USER` are applied only on a fresh install — on upgrade
the existing server address and service user are kept.

### Manual upgrade (tar install)

The tarball ships a fresh `agent.yaml`, so a manual upgrade replaces **only the
binary and helper script** and leaves your existing configuration in place.

```bash
# 1. Stop the service
systemctl stop xormon-agent

# 2. Back up the current config (safety)
cp -p /opt/xormon-agent/agent.yaml /opt/xormon-agent/agent.yaml.bak

# 3. Extract the new release to a temporary directory
mkdir -p /tmp/xormon-agent-new
tar xzf xormon-agent-<new-version>-<arch>.tar.gz -C /tmp/xormon-agent-new

# 4. Replace the binary and helper script (your agent.yaml is left untouched)
install -m 755 /tmp/xormon-agent-new/xormon-agent  /opt/xormon-agent/xormon-agent
install -m 755 /tmp/xormon-agent-new/getsysuuid.sh /opt/xormon-agent/getsysuuid.sh

# 5. Bump the version field in your config to match the new release
NEW_VER=$(grep -E '^[[:space:]]*version:' /tmp/xormon-agent-new/agent.yaml | awk -F'"' '{print $2}')
sed -i "s/^\([[:space:]]*version:\).*/\1 \"$NEW_VER\"/" /opt/xormon-agent/agent.yaml

# 6. Restore ownership and restart
chown -R xormon:xormon /opt/xormon-agent
systemctl restart xormon-agent

# 7. Clean up
rm -rf /tmp/xormon-agent-new
```

> **New config options:** keys added in a new release won't appear in your
> existing `agent.yaml`; the agent falls back to built-in defaults for any
> missing key. To adopt new options, compare before cleaning up in step 7:
> ```bash
> diff /opt/xormon-agent/agent.yaml /tmp/xormon-agent-new/agent.yaml
> ```
> and copy over the sections you want.

Verify the upgrade:

```bash
systemctl status xormon-agent
tail -f /var/log/xormon-agent.log
```

### NVIDIA agent upgrade (Option D)

Upgrade with the **same format** you originally installed. In every case your
`agent.yaml` is preserved/merged, the service user is kept, and the service is
restarted — exactly like the plain agent.

```bash
# D-1  .deb (Debian / Ubuntu) — same package name, just install the newer one
dpkg -i nvidia-xormon-agent-<new-version>-amd64.deb

# D-2  .rpm (RHEL / SUSE)
rpm -U --nodeps nvidia-xormon-agent-<new-version>-x86_64.rpm

# D-3  source bundle — re-run the installer from the newer bundle
tar xzf nvidia-xormon-agent-<new-version>-src-amd64.tar.gz
cd nvidia-xormon-agent-<new-version>-src-amd64
sudo ./install.sh
```

> **Switching from the plain agent to NVIDIA:** this is a *replace*, not a
> parallel install (same files/paths/service). On `.rpm` the package replaces
> `xormon-agent` automatically (`Obsoletes`/`Conflicts`). On `.deb` remove the
> plain agent first (`dpkg -r xormon-agent`) to avoid a file conflict — see D-1.
> Your existing `agent.yaml` under `/opt/xormon-agent` is kept and merged.

---

## Uninstall

**DEB:**
```bash
dpkg -r xormon-agent          # or: dpkg -r nvidia-xormon-agent
```

**RPM:**
```bash
rpm -e xormon-agent           # or: rpm -e nvidia-xormon-agent
```

**Manual / source install:**
```bash
systemctl stop xormon-agent
systemctl disable xormon-agent
rm -f /etc/systemd/system/xormon-agent.service /usr/lib/systemd/system/xormon-agent.service
rm -f /etc/logrotate.d/xormon-agent
rm -rf /opt/xormon-agent
userdel xormon
systemctl daemon-reload
```
