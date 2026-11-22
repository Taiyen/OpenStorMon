# XorMon OS agent for AIX

The XorMon OS agent for AIX replaces the older LPAR2RRD (Perl) agent on AIX servers.
It collects the same data set but puts a much lower load on the monitored LPAR and is handled
far more efficiently on the XorMon server side, which matters in environments with thousands of agents.

It is written in Go and shipped as a single static binary for AIX on POWER (`ppc64`).
Unlike the LPAR2RRD agent it does not run from crontab: it runs continuously as an
**SRC subsystem** (System Resource Controller, the native AIX service manager) and collects data every minute.

It is installed from an `.rpm` package with the AIX `rpm` command.

---

## Requirements

- AIX 7.2+ or VIO server 3.1+ (based on AIX 7.2)
- POWER8 or newer processor mode: a POWER9/10 LPAR running in POWER7 compatibility mode is not supported
  (check with `prtconf | grep 'Processor Implementation Mode'`)
- Root privileges for installation

The rpm checks the AIX level and the processor mode and refuse to install on an unsupported
system. Use the LPAR2RRD agent there.
- Opened TCP communication from the LPAR to the XorMon server on port **8162** (connections are initiated from the LPAR side)
- Nothing else: no Perl, no extra packages. The SRC tools (`mkssys`, `startsrc`, `lssrc`) are part of every AIX.

No UUID detection is needed on AIX: the agent identifies itself by the system serial number and
partition, and the XorMon server maps it to the matching HMC LPAR.

---

## Download

| File | Description |
|------|-------------|
| `xormon-agent-<version>-aix-ppc64.rpm` | rpm package, installed with the AIX `rpm` command |

The package installs to `/opt/xormon-agent`:

| File | Description |
|------|-------------|
| `xormon-agent` | The agent binary |
| `agent.yaml` | Configuration file (XorMon server address, etc.) |
| `xormon-agent-run.sh` | Small launcher used by SRC (changes to the install directory and starts the binary) |

---

## Installation from .rpm

The `rpm` command is part of AIX (fileset `rpm.rte`, installed by default on AIX 7.2+).
The package installs the agent to `/opt/xormon-agent`, creates the `xormon` user, defines the `xormon-agent`
SRC subsystem, adds the `/etc/inittab` boot entry and starts the agent.

Behaviour can be controlled with environment variables set before the `rpm` call (applied on a fresh install only):

| Variable | Default | Description |
|----------|---------|-------------|
| `TARGET_IP` | `localhost` | XorMon server IP or hostname. Several servers can be passed as a comma-separated list, each with an optional `:port` (default `8162`). |
| `RUN_AS_USER` | `xormon` | Existing user the agent runs as. When not set, the `xormon` user is created. |

```sh
# Basic install
TARGET_IP=192.168.1.100 rpm -ivh xormon-agent-<version>-aix-ppc64.rpm

# Run under an existing user instead of creating "xormon"
TARGET_IP=192.168.1.100 RUN_AS_USER=myuser rpm -ivh xormon-agent-<version>-aix-ppc64.rpm

# Send data to more XorMon servers
TARGET_IP="192.168.1.100,192.168.1.101:9000" rpm -ivh xormon-agent-<version>-aix-ppc64.rpm
```

If the agent was installed from the tarball of an earlier release, install the rpm the same way: it takes over that
installation and keeps your `agent.yaml` and agent user.

You can change the server address at any time by editing `/opt/xormon-agent/agent.yaml` and restarting the agent
(see [Service management](#service-management)). To send data to more XorMon servers, add one entry per server:

```yaml
servers:
  - host: "192.168.1.100"
    port: 8162
    tls: false
  - host: "192.168.1.101"
    port: 9000
    tls: false
```

Check that the agent is running:

```sh
lssrc -s xormon-agent
```

Expected output:

```
Subsystem         Group            PID          Status
 xormon-agent                      12345678     active
```

---

## Agent user

The rpm creates the user `xormon` with the next free UID and the default primary group,
the same way the Linux packages do. If that doesn't match your conventions for application accounts
(reserved UID ranges, naming, the same UID on all hosts), either:

- **create the user yourself before the installation** and pass it in `RUN_AS_USER`; nothing is created then:

  ```sh
  useradd -u 1234 -g mygroup -c "XorMon Agent" myuser
  TARGET_IP=192.168.1.100 RUN_AS_USER=myuser rpm -ivh xormon-agent-<version>-aix-ppc64.rpm
  ```

- **or change the created user afterwards:**

  ```sh
  # rename the user (the UID stays the same, nothing else to change)
  usermod -l myuser xormon

  # change UID and/or primary group: also update file ownership and the SRC subsystem, which stores the UID
  stopsrc -s xormon-agent
  chuser id=1234 pgrp=mygroup xormon
  chown -R xormon:mygroup /opt/xormon-agent
  chssys -s xormon-agent -u 1234
  startsrc -s xormon-agent
  ```

Upgrades keep whichever user the agent runs as.

---

## VIO server notes

- Install the agent under root (`oem_setup_env`), not as `padmin`.
- If VIOS hardening is applied (`viosecure -level low -apply` and higher), assign the `ViewOnly` role to the agent user:

  ```sh
  chuser roles='ViewOnly' default_roles='ViewOnly' xormon
  ```

  Hardening prevents the `entstat` command from running, so LAN and SEA statistics won't be available.
  We are not aware of a workaround other than running the agent as root.

---

## Testing the connection (debug mode)

To verify a fresh install can reach the XorMon server, run the agent once with **`-d`** (or **`--debug`**).
This mirrors the LPAR2RRD agent's `-d` option: it tests the connection to each server in `agent.yaml`,
collects one minute of samples and sends them immediately, then exits, instead of running continuously.

```sh
cd /opt/xormon-agent
./xormon-agent -d
```

What it does, in order:

1. Connects to every server listed in `agent.yaml`. If none is reachable, it prints the failure and exits with a non-zero status; nothing is collected.
2. On success, collects one minute of samples (the CPU collector samples over a full minute, so this step takes about 60 seconds).
3. Sends the collected metrics, architecture and configuration to the server(s) right away and exits.

Example output:

```
[DEBUG] Debug mode enabled - will test connection and send data immediately
Testing connection to server(s)...
  - 192.168.1.100:8162: connected
Connection OK. Collecting one minute of metric samples...
Collected 12 metric entities and 3 architectures. Sending to server(s)...
Debug run complete.
```

The running agent doesn't need to be stopped: the debug run is a separate one-shot process.
Debug mode also forces verbose logging to the terminal, so any send errors are shown.

---

## Service management

| Action | Command |
|--------|---------|
| Status | `lssrc -s xormon-agent` |
| Start | `startsrc -s xormon-agent` |
| Stop | `stopsrc -s xormon-agent` |
| Restart (after a config change) | `stopsrc -s xormon-agent; startsrc -s xormon-agent` |

---

## Troubleshooting

- **Logs**

  ```sh
  /var/log/xormon-agent.log         # standard output
  /var/log/xormon-agent.err         # errors

  tail -f /var/log/xormon-agent.log
  ```

- **Network connection**

  Check that the LPAR can reach the XorMon server on port 8162:

  ```sh
  telnet <XorMon_SERVER> 8162
    Connected to 192.168.1.1.
    Escape character is '^]'.
  ```

  Then run the agent in [debug mode](#testing-the-connection-debug-mode).

- **The agent is not running after a reboot**

  Check that the inittab entry exists:

  ```sh
  lsitab xmagt
  ```

---

## Upgrade

```sh
rpm -Uvh xormon-agent-<new-version>-aix-ppc64.rpm
```

The agent is restarted with the new version. Your `agent.yaml` and the agent user are kept, and the version in
`agent.yaml` is updated. If the new release ships a different default configuration, it is saved next to yours as
`agent.yaml.rpmnew` for reference. `TARGET_IP` and `RUN_AS_USER` are ignored on upgrade.

**New config options:** keys added in a new release don't appear in your existing `agent.yaml`; the agent uses built-in
defaults for any missing key. To adopt new options, compare the files and copy over the sections you want:

```sh
diff /opt/xormon-agent/agent.yaml /opt/xormon-agent/agent.yaml.rpmnew
```

An agent installed from the tarball of an earlier release is upgraded by installing the rpm (`rpm -ivh`, see
[Installation from .rpm](#installation-from-rpm)); it keeps your `agent.yaml` and agent user.

Verify the upgrade:

```sh
lssrc -s xormon-agent
tail -f /var/log/xormon-agent.log
```

---

## Uninstall

```sh
rpm -e xormon-agent
rm -f /var/log/xormon-agent.log /var/log/xormon-agent.err
rmuser xormon      # optional, only if the user was created for the agent
```

`rpm -e` stops the agent and removes the SRC subsystem and the inittab entry.

### Tarball installation from an earlier release

If the agent was installed from a tarball and never migrated to the rpm:

```sh
stopsrc -s xormon-agent
rmssys -s xormon-agent
rmitab xmagt
rm -rf /opt/xormon-agent
rm -f /var/log/xormon-agent.log /var/log/xormon-agent.err
rmuser xormon      # optional, only if the user was created for the agent
```

---

## Migrating from the LPAR2RRD agent

Both agents can send data to the same XorMon server, but don't run both on one LPAR. After the XorMon agent is running
and its data appears in XorMon, remove the LPAR2RRD agent:

```sh
# remove the crontab line that runs lpar2rrd-agent.pl
su - xormon -c "crontab -e"      # or the user that runs the LPAR2RRD agent

# remove the package
rpm -e lpar2rrd-agent
```
